"""Download photos as a ZIP (images + an Excel sheet of camera metadata and AI analysis), or the sheet alone.

The ZIP is streamed photo by photo so big downloads start at once (Heroku's router drops requests that
send nothing for 30 seconds) and memory stays low."""

import io
import json
import re
import zipfile
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session

from .ai import CHECKS
from .analytics import _local, _shutter_label, _zone
from .db import SessionLocal, get_db
from .deps import current_user
from .models import Photo, PhotoAI, PublishedPhoto, User
from .photos import PhotoFilters

router = APIRouter(prefix="/api")
MAX_EXPORT = 2000
EXT = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
       "image/heic": ".heic", "image/svg+xml": ".svg"}


def _safe_name(name: str | None, mime: str | None, pid: int, used: set[str]) -> str:
    ext = EXT.get(mime or "", ".jpg")
    stem = re.sub(r"[^\w.\- ]+", "_", (name or f"photo-{pid}")).strip(" .") or f"photo-{pid}"
    stem = re.sub(r"\.(jpe?g|png|webp|gif|heic|heif|svg|tiff?|dng|raw)$", "", stem, flags=re.I)[:120]
    candidate, n = f"{stem}{ext}", 2
    while candidate.lower() in used:
        candidate, n = f"{stem} ({n}){ext}", n + 1
    used.add(candidate.lower())
    return candidate


def _select(db: Session, user: User, f: PhotoFilters, ids: str | None, sort: str):
    stmt = f.apply(select(Photo, PhotoAI).outerjoin(PhotoAI, PhotoAI.photo_id == Photo.id), user)
    if ids:
        try:
            wanted = [int(x) for x in ids.split(",") if x.strip()]
        except ValueError:
            raise HTTPException(400, "Bad photo id list")
        stmt = stmt.where(Photo.id.in_(wanted))
    order = {
        "newest": [Photo.taken_at.desc(), Photo.id.desc()],
        "oldest": [Photo.taken_at.asc(), Photo.id.asc()],
        "rating": [Photo.rating.desc().nulls_last(), Photo.taken_at.desc()],
        "ai": [PhotoAI.score.desc().nulls_last(), Photo.taken_at.desc()],
    }.get(sort, [Photo.taken_at.desc()])
    rows = db.execute(stmt.order_by(*order).limit(MAX_EXPORT + 1)).all()
    if len(rows) > MAX_EXPORT:
        raise HTTPException(400, f"That's more than {MAX_EXPORT} photos. Narrow the filters and download in parts.")
    if not rows:
        raise HTTPException(404, "No photos match these filters.")
    return rows


HEADERS = [
    ("File name", 30), ("Image", 10), ("Original file name", 28), ("Photo ID", 9), ("Date taken", 18),
    ("Camera make", 13), ("Camera model", 18), ("Focal length (mm)", 11), ("Aperture (f/)", 10), ("Shutter (s)", 10),
    ("ISO", 8), ("Width (px)", 10), ("Height (px)", 10), ("Megapixels", 10), ("Star rating", 9),
    ("On client portfolio", 11), ("AI score (1-10)", 10), ("AI title", 26), ("AI caption", 50), ("AI genre", 13),
    ("AI mood", 11), ("AI subjects", 24), ("Colour 1", 9), ("Colour 2", 9), ("Colour 3", 9),
    *[(f"AI: {label}", 12) for _, label in CHECKS], ("AI model", 14), ("AI analysed at", 18),
]


def build_workbook(rows, names: dict[int, str], published: set[int], zone, linked: bool) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Photos"
    ws.append([h for h, _ in HEADERS])
    head_fill = PatternFill("solid", fgColor="0B6E64")
    for i, (_, width) in enumerate(HEADERS, start=1):
        c = ws.cell(row=1, column=i)
        c.font, c.fill = Font(bold=True, color="FFFFFF"), head_fill
        c.alignment = Alignment(wrap_text=True, vertical="center")
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.row_dimensions[1].height = 32
    col_colour = [h for h, _ in HEADERS].index("Colour 1") + 1

    for r, (p, a) in enumerate(rows, start=2):
        taken = _local(p.taken_at, zone).replace(tzinfo=None) if p.taken_at else None
        analysed = _local(a.analyzed_at, zone).replace(tzinfo=None) if a and a.analyzed_at else None
        checks = json.loads(a.checks or "{}") if a else {}
        palette = (json.loads(a.palette or "[]") if a else []) + [None, None, None]
        mp = round(p.width * p.height / 1e6, 1) if p.width and p.height else None
        ws.append([
            names[p.id], "Open" if linked else None, p.filename, p.id, taken,
            p.camera_make, p.camera_model, p.focal_length, p.aperture,
            _shutter_label(p.exposure_time) if p.exposure_time else None, p.iso, p.width, p.height, mp,
            p.rating, "Yes" if p.id in published else "No",
            a.score if a else None, a.title if a else None, a.caption if a else None,
            a.genre if a else None, a.mood if a else None,
            ", ".join(json.loads(a.subjects or "[]")) if a else None,
            *palette[:3],
            *[("Yes" if checks.get(k) else "No") if a else None for k, _ in CHECKS],
            a.model if a else None, analysed,
        ])
        if linked:
            cell = ws.cell(row=r, column=2)
            cell.hyperlink = f"images/{names[p.id]}"
            cell.font = Font(color="0B6E64", underline="single")
        for j, hexstr in enumerate(palette[:3]):
            if hexstr:
                ws.cell(row=r, column=col_colour + j).fill = PatternFill("solid", fgColor=hexstr.lstrip("#").upper())
        ws.cell(row=r, column=19).alignment = Alignment(wrap_text=True, vertical="top")
        for col in (5, len(HEADERS)):
            ws.cell(row=r, column=col).number_format = "yyyy-mm-dd hh:mm"

    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions

    about = wb.create_sheet("About")
    about.append(["Exported", datetime.now(timezone.utc).astimezone(zone).replace(tzinfo=None)])
    about.append(["Photos", len(rows)])
    about.append(["Analysed by AI", sum(1 for _, a in rows if a)])
    about.append(["Times shown in", str(zone)])
    about.append(["Note", "Images are the copies cached by the dashboard (resized). Originals stay in Google Photos."])
    about.column_dimensions["A"].width, about.column_dimensions["B"].width = 18, 90
    about["B1"].number_format = "yyyy-mm-dd hh:mm"

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


class _Sink:
    """Write-only buffer handed to ZipFile; the generator drains it after each file."""

    def __init__(self):
        self.parts: list[bytes] = []

    def write(self, b) -> int:
        self.parts.append(bytes(b))
        return len(b)

    def flush(self):
        pass

    def drain(self) -> bytes:
        out, self.parts = b"".join(self.parts), []
        return out


def _stream_zip(ids: list[int], names: dict[int, str], sheet: bytes):
    sink = _Sink()
    now = datetime.now().timetuple()[:6]
    db = SessionLocal()  # own session: the request's session may close before streaming ends
    try:
        with zipfile.ZipFile(sink, "w") as z:
            info = zipfile.ZipInfo("photos.xlsx", now)
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, sheet)
            yield sink.drain()
            for pid in ids:
                data = db.scalar(select(Photo.image_data).where(Photo.id == pid))
                if not data:
                    continue
                info = zipfile.ZipInfo(f"images/{names[pid]}", now)
                info.compress_type = zipfile.ZIP_STORED  # JPEGs are already compressed
                z.writestr(info, data)
                yield sink.drain()
        yield sink.drain()
    finally:
        db.close()


@router.get("/photos/export")
def export_photos(
    filters: PhotoFilters = Depends(),
    format: str = Query("zip", pattern="^(zip|xlsx)$"),
    ids: str | None = Query(None, max_length=20000, description="Comma-separated photo ids (a selection)"),
    sort: str = Query("newest", pattern="^(newest|oldest|rating|ai)$"),
    tz: str | None = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    zone = _zone(tz)
    rows = _select(db, user, filters, ids, sort)
    used: set[str] = set()
    names = {p.id: _safe_name(p.filename, p.image_mime, p.id, used) for p, _ in rows}
    published = set(db.scalars(select(PublishedPhoto.photo_id).where(PublishedPhoto.user_id == user.id)))
    stamp = datetime.now(zone).strftime("%Y-%m-%d")
    if format == "xlsx":
        sheet = build_workbook(rows, names, published, zone, linked=False)
        return Response(sheet, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": f'attachment; filename="photos-{stamp}.xlsx"'})
    sheet = build_workbook(rows, names, published, zone, linked=True)
    return StreamingResponse(_stream_zip([p.id for p, _ in rows], names, sheet), media_type="application/zip",
                             headers={"Content-Disposition": f'attachment; filename="photos-{stamp}.zip"'})
