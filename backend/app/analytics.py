from collections import Counter
from statistics import median

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .deps import current_user
from .models import Photo, User
from .photos import PhotoFilters

router = APIRouter(prefix="/api")

FOCAL_BUCKETS = [(0, 16, "≤16mm"), (16, 24, "17–24"), (24, 35, "25–35"), (35, 50, "36–50"),
                 (50, 85, "51–85"), (85, 135, "86–135"), (135, 200, "136–200"), (200, 10_000, "200+")]
APERTURE_STOPS = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22]
ISO_BUCKETS = [(0, 100, "≤100"), (100, 200, "200"), (200, 400, "400"), (400, 800, "800"),
               (800, 1600, "1600"), (1600, 3200, "3200"), (3200, 6400, "6400"), (6400, 10**9, "6400+")]
SHUTTER_BUCKETS = [(0, 1 / 2000, "≤1/2000"), (1 / 2000, 1 / 500, "1/1000–1/500"), (1 / 500, 1 / 125, "1/250–1/125"),
                   (1 / 125, 1 / 30, "1/60–1/30"), (1 / 30, 1 / 4, "1/15–1/4"), (1 / 4, 1, "½–1s"), (1, 10**6, ">1s")]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _bucket(value, buckets):
    for lo, hi, label in buckets:
        if lo < value <= hi or (lo == 0 and value <= hi):
            return label
    return None


def _ordered(counter: Counter, labels: list[str]) -> list[dict]:
    return [{"label": label, "count": counter.get(label, 0)} for label in labels]


def _nearest_stop(f: float) -> str:
    stop = min(APERTURE_STOPS, key=lambda s: abs(s - f))
    return f"f/{stop:g}"


def _shutter_label(sec: float) -> str:
    return f"{sec:g}s" if sec >= 1 else f"1/{round(1 / sec)}"


@router.get("/analytics")
def analytics(filters: PhotoFilters = Depends(), db: Session = Depends(get_db), user: User = Depends(current_user)):
    cols = [Photo.taken_at, Photo.camera_make, Photo.camera_model, Photo.focal_length, Photo.aperture,
            Photo.iso, Photo.exposure_time, Photo.width, Photo.height, Photo.rating]
    rows = db.execute(filters.apply(select(*cols), user)).all()

    months, cameras, focal, aperture, iso, shutter = (Counter() for _ in range(6))
    orientation, megapixels, ratings = Counter(), Counter(), Counter()
    heat = [[0] * 24 for _ in range(7)]
    exact_focal, exact_settings = Counter(), Counter()

    for r in rows:
        if r.taken_at:
            months[r.taken_at.strftime("%Y-%m")] += 1
            heat[r.taken_at.weekday()][r.taken_at.hour] += 1
        cameras[r.camera_model or "Unknown"] += 1
        if r.focal_length:
            focal[_bucket(r.focal_length, FOCAL_BUCKETS)] += 1
            exact_focal[round(r.focal_length)] += 1
        if r.aperture:
            aperture[_nearest_stop(r.aperture)] += 1
        if r.iso:
            iso[_bucket(r.iso, ISO_BUCKETS)] += 1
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

    # Fill empty months so the timeline is continuous.
    timeline = []
    if months:
        y, m = map(int, min(months).split("-"))
        last = max(months)
        while f"{y:04d}-{m:02d}" <= last:
            key = f"{y:04d}-{m:02d}"
            timeline.append({"label": key, "count": months.get(key, 0)})
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)

    # Top cameras; fold the tail into "Other" so categorical colors stay fixed and few.
    top = cameras.most_common(5)
    other = sum(cameras.values()) - sum(c for _, c in top)
    camera_list = [{"label": k, "count": v} for k, v in top] + ([{"label": "Other", "count": other}] if other else [])

    dates = [r.taken_at for r in rows if r.taken_at]
    isos = [r.iso for r in rows if r.iso]
    rated = [r.rating for r in rows if r.rating]
    return {
        "kpis": {
            "photos": len(rows),
            "cameras": len([c for c in cameras if c != "Unknown"]),
            "first": min(dates).date().isoformat() if dates else None,
            "last": max(dates).date().isoformat() if dates else None,
            "median_iso": median(isos) if isos else None,
            "top_focal": exact_focal.most_common(1)[0][0] if exact_focal else None,
            "avg_rating": round(sum(rated) / len(rated), 2) if rated else None,
            "rated": len(rated),
        },
        "timeline": timeline,
        "cameras": camera_list,
        "focal": _ordered(focal, [b[2] for b in FOCAL_BUCKETS]),
        "aperture": _ordered(aperture, [f"f/{s:g}" for s in APERTURE_STOPS]),
        "iso": _ordered(iso, [b[2] for b in ISO_BUCKETS]),
        "shutter": _ordered(shutter, [b[2] for b in SHUTTER_BUCKETS]),
        "orientation": _ordered(orientation, ["Landscape", "Portrait", "Square"]),
        "megapixels": _ordered(megapixels, ["<12 MP", "12–24 MP", "24–36 MP", "36+ MP"]),
        "ratings": _ordered(ratings, ["Unrated", "1", "2", "3", "4", "5"]),
        "heatmap": {"days": WEEKDAYS, "values": heat},
        "top_settings": [{"label": k, "count": v} for k, v in exact_settings.most_common(8)],
    }
