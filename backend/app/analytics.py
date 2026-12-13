import copy
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from statistics import median
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import get_db
from .deps import current_user
from .models import ImportJob, Photo, User
from .photos import PhotoFilters

router = APIRouter(prefix="/api")

FOCAL_BUCKETS = [(0, 16, "≤16mm"), (16, 24, "17–24mm"), (24, 35, "25–35mm"), (35, 50, "36–50mm"),
                 (50, 85, "51–85mm"), (85, 135, "86–135mm"), (135, 200, "136–200mm"), (200, 10_000, "200mm+")]
APERTURE_STOPS = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22]
ISO_BUCKETS = [(0, 100, "≤100"), (100, 200, "200"), (200, 400, "400"), (400, 800, "800"),
               (800, 1600, "1600"), (1600, 3200, "3200"), (3200, 6400, "6400"), (6400, 10**9, "6400+")]
ISO_GROUPS = [(0, 100, "ISO 100"), (100, 400, "ISO 200–400"), (400, 1600, "ISO 800–1600"), (1600, 10**9, "ISO 3200+")]
SHUTTER_BUCKETS = [(0, 1 / 2000, "≤1/2000"), (1 / 2000, 1 / 500, "1/1000–1/500"), (1 / 500, 1 / 125, "1/250–1/125"),
                   (1 / 125, 1 / 30, "1/60–1/30"), (1 / 30, 1 / 4, "1/15–1/4"), (1 / 4, 1, "½–1s"), (1, 10**6, ">1s")]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
GOLDEN_HOURS = {6, 7, 17, 18}  # rough sunrise / sunset windows in local time


def _bucket(value, buckets):
    for lo, hi, label in buckets:
        if lo < value <= hi or (lo == 0 and value <= hi):
            return label
    return None


def _ordered(counter: Counter, labels: list[str]) -> list[dict]:
    return [{"label": label, "count": counter.get(label, 0)} for label in labels]


def _nearest_stop(f: float) -> str:
    return f"f/{min(APERTURE_STOPS, key=lambda s: abs(s - f)):g}"


def _shutter_label(sec: float) -> str:
    return f"{sec:g}s" if sec >= 1 else f"1/{round(1 / sec)}"


def camera_label(make: str | None, model: str | None) -> str:
    if not model:
        return "Unknown"
    if make and not model.lower().startswith(make.split()[0].lower()):
        return f"{make} {model}"
    return model


def _zone(tz: str | None):
    try:
        return ZoneInfo(tz) if tz else timezone.utc
    except (ZoneInfoNotFoundError, ValueError):
        return timezone.utc


def _local(dt: datetime, zone) -> datetime:
    if dt.tzinfo is None:  # SQLite returns naive UTC datetimes
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(zone)


def _month_range(first: str, last: str) -> list[str]:
    y, m = map(int, first.split("-"))
    out = []
    while f"{y:04d}-{m:02d}" <= last:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _previous_period(f: PhotoFilters) -> PhotoFilters | None:
    """Same-length window right before the selected one (a whole year maps to the previous year)."""
    if not (f.start and f.end):
        return None
    if (f.start.month, f.start.day, f.end.month, f.end.day) == (1, 1, 12, 31) and f.start.year == f.end.year:
        start, end = date(f.start.year - 1, 1, 1), date(f.start.year - 1, 12, 31)
    else:
        span = (f.end - f.start).days + 1
        start, end = f.start - timedelta(days=span), f.start - timedelta(days=1)
    prev = copy.copy(f)  # keeps every other filter (camera, rating, portfolio, AI score…)
    prev.start, prev.end = start, end
    return prev


def _pct_change(now: int, before: int) -> float | None:
    return round((now - before) / before * 100) if before else None


@router.get("/analytics")
def analytics(filters: PhotoFilters = Depends(), tz: str | None = Query(None, description="IANA time zone"),
              db: Session = Depends(get_db), user: User = Depends(current_user)):
    zone = _zone(tz)
    cols = [Photo.taken_at, Photo.camera_make, Photo.camera_model, Photo.focal_length, Photo.aperture,
            Photo.iso, Photo.exposure_time, Photo.width, Photo.height, Photo.rating]
    rows = db.execute(filters.apply(select(*cols), user)).all()

    months, cameras, focal, aperture, iso, iso_groups, shutter = (Counter() for _ in range(7))
    orientation, megapixels, ratings, exact_focal, exact_settings, aperture_exact = (Counter() for _ in range(6))
    heat = [[0] * 24 for _ in range(7)]
    heat_month = [[0] * 12 for _ in range(7)]
    days: set[date] = set()
    golden = 0

    for r in rows:
        if r.taken_at:
            t = _local(r.taken_at, zone)
            months[t.strftime("%Y-%m")] += 1
            heat[t.weekday()][t.hour] += 1
            heat_month[t.weekday()][t.month - 1] += 1
            days.add(t.date())
            golden += t.hour in GOLDEN_HOURS
        cameras[camera_label(r.camera_make, r.camera_model)] += 1
        if r.focal_length:
            focal[_bucket(r.focal_length, FOCAL_BUCKETS)] += 1
            exact_focal[round(r.focal_length)] += 1
        if r.aperture:
            aperture[_nearest_stop(r.aperture)] += 1
        if r.iso:
            iso[_bucket(r.iso, ISO_BUCKETS)] += 1
            iso_groups[_bucket(r.iso, ISO_GROUPS)] += 1
        if r.exposure_time:
            shutter[_bucket(r.exposure_time, SHUTTER_BUCKETS)] += 1
        if r.aperture and r.exposure_time and r.iso:
            exact_settings[f"f/{r.aperture:g} · {_shutter_label(r.exposure_time)} · ISO {r.iso}"] += 1
        if r.width and r.height:
            ratio = r.width / r.height
            orientation["Landscape" if ratio > 1.05 else "Portrait" if ratio < 0.95 else "Square"] += 1
            mp = r.width * r.height / 1e6
            megapixels["<12 MP" if mp < 12 else "12–24 MP" if mp < 24 else "24–36 MP" if mp < 36 else "36+ MP"] += 1
        ratings[str(r.rating) if r.rating else "Unrated"] += 1

    # Continuous monthly timeline: the selected window if there is one, otherwise the data's span.
    timeline = []
    if months or (filters.start and filters.end):
        first = filters.start.strftime("%Y-%m") if filters.start else min(months)
        last = filters.end.strftime("%Y-%m") if filters.end else max(months)
        timeline = [{"label": k, "count": months.get(k, 0)} for k in _month_range(first, last)]

    top = cameras.most_common(5)
    other = sum(cameras.values()) - sum(c for _, c in top)
    camera_list = [{"label": k, "count": v} for k, v in top] + ([{"label": "Other", "count": other}] if other else [])

    # Comparison with the previous period (only when a date window is selected).
    prev = None
    pf = _previous_period(filters)
    if pf:
        prev_rows = db.execute(pf.apply(select(Photo.taken_at), user)).scalars().all()
        prev_days = {_local(t, zone).date() for t in prev_rows if t}
        prev = {"photos": len(prev_rows), "days": len(prev_days), "label": str(pf.start.year)
                if pf.start.year == pf.end.year else f"{pf.start} – {pf.end}"}

    n = len(rows)
    dates = sorted(days)
    isos = [r.iso for r in rows if r.iso]
    rated = [r.rating for r in rows if r.rating]
    top_camera = next(((k, v) for k, v in cameras.most_common() if k != "Unknown"), None)
    top_aperture = aperture.most_common(1)[0] if aperture else None
    last_import = db.scalar(select(func.max(Photo.imported_at)).where(Photo.user_id == user.id))

    return {
        "kpis": {
            "photos": n,
            "days": len(days),
            "photos_change": _pct_change(n, prev["photos"]) if prev else None,
            "days_change": _pct_change(len(days), prev["days"]) if prev else None,
            "compare_label": prev["label"] if prev else None,
            "cameras": len([c for c in cameras if c != "Unknown"]),
            "top_camera": top_camera[0] if top_camera else None,
            "top_camera_share": round(top_camera[1] / n * 100) if top_camera and n else None,
            "top_aperture": top_aperture[0] if top_aperture else None,
            "top_aperture_share": round(top_aperture[1] / n * 100) if top_aperture and n else None,
            "first": dates[0].isoformat() if dates else None,
            "last": dates[-1].isoformat() if dates else None,
            "median_iso": median(isos) if isos else None,
            "top_focal": exact_focal.most_common(1)[0][0] if exact_focal else None,
            "avg_rating": round(sum(rated) / len(rated), 2) if rated else None,
            "rated": len(rated),
            "golden_share": round(golden / len(rows) * 100) if rows else None,
            "last_import": last_import.isoformat() if last_import else None,
        },
        "timeline": timeline,
        "cameras": camera_list,
        "focal": _ordered(focal, [b[2] for b in FOCAL_BUCKETS]),
        "aperture": _ordered(aperture, [f"f/{s:g}" for s in APERTURE_STOPS]),
        "iso": _ordered(iso, [b[2] for b in ISO_BUCKETS]),
        "iso_groups": _ordered(iso_groups, [b[2] for b in ISO_GROUPS]),
        "shutter": _ordered(shutter, [b[2] for b in SHUTTER_BUCKETS]),
        "orientation": _ordered(orientation, ["Landscape", "Portrait", "Square"]),
        "megapixels": _ordered(megapixels, ["<12 MP", "12–24 MP", "24–36 MP", "36+ MP"]),
        "ratings": _ordered(ratings, ["Unrated", "1", "2", "3", "4", "5"]),
        "weekdays": [{"label": d, "count": sum(heat[i])} for i, d in enumerate(WEEKDAYS)],
        "hours": [{"label": f"{h:02d}", "count": sum(heat[d][h] for d in range(7))} for h in range(24)],
        "heatmap": {"days": WEEKDAYS, "values": heat},
        "heatmap_month": {"days": WEEKDAYS, "values": heat_month},
        "top_settings": [{"label": k, "count": v} for k, v in exact_settings.most_common(8)],
        "timezone": str(zone),
    }


@router.get("/imports")
def recent_imports(db: Session = Depends(get_db), user: User = Depends(current_user)):
    jobs = db.scalars(
        select(ImportJob).where(ImportJob.user_id == user.id, ImportJob.status == "done")
        .order_by(ImportJob.created_at.desc()).limit(5)
    ).all()
    if jobs:
        return [{"date": j.created_at.isoformat(), "count": j.done} for j in jobs]
    # No picker jobs (e.g. demo data): group photos by the day they were added.
    day = func.date(Photo.imported_at)
    rows = db.execute(
        select(day, func.count()).where(Photo.user_id == user.id).group_by(day).order_by(day.desc()).limit(5)
    ).all()
    return [{"date": str(d), "count": c} for d, c in rows]
