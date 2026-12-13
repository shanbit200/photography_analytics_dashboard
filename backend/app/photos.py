from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from .db import get_db
from .deps import current_user
from .models import Photo, PhotoAI, PublishedPhoto, User

router = APIRouter(prefix="/api")


class PhotoFilters:
    """Query parameters shared by the gallery and the analytics endpoints."""

    def __init__(
        self,
        start: date | None = Query(None, description="Inclusive start date (YYYY-MM-DD)"),
        end: date | None = Query(None, description="Inclusive end date (YYYY-MM-DD)"),
        camera: str | None = Query(None, description="Camera model"),
        min_rating: int | None = Query(None, ge=1, le=5),
        published: bool | None = Query(None, description="Only photos on (true) / off (false) the public portfolio"),
        ai_min: float | None = Query(None, ge=0, le=10, description="AI score at least this"),
        ai_max: float | None = Query(None, ge=0, le=10, description="AI score below this"),
        analysed: bool | None = Query(None, description="Only photos with (true) / without (false) an AI analysis"),
    ):
        self.start, self.end, self.camera, self.min_rating = start, end, camera, min_rating
        self.published, self.ai_min, self.ai_max, self.analysed = published, ai_min, ai_max, analysed

    def apply(self, stmt: Select, user: User) -> Select:
        stmt = stmt.where(Photo.user_id == user.id)
        if self.start:
            stmt = stmt.where(Photo.taken_at >= datetime.combine(self.start, time.min, timezone.utc))
        if self.end:
            stmt = stmt.where(Photo.taken_at < datetime.combine(self.end + timedelta(days=1), time.min, timezone.utc))
        if self.camera:
            stmt = stmt.where(Photo.camera_model == self.camera)
        if self.min_rating:
            stmt = stmt.where(Photo.rating >= self.min_rating)
        if self.published is not None:
            on = Photo.id.in_(select(PublishedPhoto.photo_id))
            stmt = stmt.where(on if self.published else ~on)
        if self.ai_min is not None or self.ai_max is not None:
            scored = select(PhotoAI.photo_id)
            if self.ai_min is not None:
                scored = scored.where(PhotoAI.score >= self.ai_min)
            if self.ai_max is not None:
                scored = scored.where(PhotoAI.score < self.ai_max)
            stmt = stmt.where(Photo.id.in_(scored))
        if self.analysed is not None:
            has = Photo.id.in_(select(PhotoAI.photo_id))
            stmt = stmt.where(has if self.analysed else ~has)
        return stmt


def photo_dict(p: Photo, published: bool | None = None) -> dict:
    return {
        "published": published,
        "id": p.id,
        "filename": p.filename,
        "taken_at": p.taken_at.isoformat() if p.taken_at else None,
        "width": p.width,
        "height": p.height,
        "camera_make": p.camera_make,
        "camera_model": p.camera_model,
        "focal_length": p.focal_length,
        "aperture": p.aperture,
        "iso": p.iso,
        "exposure_time": p.exposure_time,
        "rating": p.rating,
        "image_url": f"/api/photos/{p.id}/image",
    }


@router.get("/photos")
def list_photos(
    filters: PhotoFilters = Depends(),
    page: int = Query(1, ge=1),
    page_size: int = Query(48, ge=1, le=200),
    sort: str = Query("newest", pattern="^(newest|oldest|rating|ai)$"),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    base = filters.apply(select(Photo), user)
    total = db.scalar(select(func.count()).select_from(base.subquery()))
    if sort == "ai":
        base = base.outerjoin(PhotoAI, PhotoAI.photo_id == Photo.id)
    order = {
        "ai": [PhotoAI.score.desc().nulls_last(), Photo.taken_at.desc()],
        "newest": [Photo.taken_at.desc(), Photo.id.desc()],
        "oldest": [Photo.taken_at.asc(), Photo.id.asc()],
        "rating": [Photo.rating.desc().nulls_last(), Photo.taken_at.desc()],
    }[sort]
    rows = db.scalars(base.order_by(*order).offset((page - 1) * page_size).limit(page_size)).all()
    ids = [p.id for p in rows]
    pub = set(db.scalars(select(PublishedPhoto.photo_id).where(PublishedPhoto.photo_id.in_(ids))))
    scores = dict(db.execute(select(PhotoAI.photo_id, PhotoAI.score).where(PhotoAI.photo_id.in_(ids))).all())
    return {"total": total, "page": page, "page_size": page_size,
            "items": [{**photo_dict(p, p.id in pub), "ai_score": scores.get(p.id)} for p in rows]}


@router.get("/photos/{photo_id}/image")
def photo_image(photo_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    row = db.execute(
        select(Photo.image_data, Photo.image_mime).where(Photo.id == photo_id, Photo.user_id == user.id)
    ).first()
    if row is None or row.image_data is None:
        raise HTTPException(404, "Image not available")
    return Response(
        content=row.image_data,
        media_type=row.image_mime or "image/jpeg",
        headers={"Cache-Control": "private, max-age=86400", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"},
    )


class PhotoUpdate(BaseModel):
    rating: int | None = Field(None, ge=0, le=5)


@router.patch("/photos/{photo_id}")
def update_photo(photo_id: int, body: PhotoUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    photo = db.get(Photo, photo_id)
    if photo is None or photo.user_id != user.id:
        raise HTTPException(404, "Photo not found")
    photo.rating = body.rating or None
    db.commit()
    return photo_dict(photo, db.get(PublishedPhoto, photo.id) is not None)


@router.delete("/photos/{photo_id}")
def delete_photo(photo_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    photo = db.get(Photo, photo_id)
    if photo is None or photo.user_id != user.id:
        raise HTTPException(404, "Photo not found")
    from .portfolio import delete_photo_links  # local import avoids a circular import

    delete_photo_links(db, photo.id)
    db.delete(photo)
    db.commit()
    return {"ok": True}


@router.get("/filters")
def filter_options(db: Session = Depends(get_db), user: User = Depends(current_user)):
    cameras = db.execute(
        select(Photo.camera_model, func.count())
        .where(Photo.user_id == user.id, Photo.camera_model.is_not(None))
        .group_by(Photo.camera_model)
        .order_by(func.count().desc())
    ).all()
    first, last = db.execute(
        select(func.min(Photo.taken_at), func.max(Photo.taken_at)).where(Photo.user_id == user.id)
    ).one()
    years = sorted({t.year for t in db.scalars(
        select(Photo.taken_at).where(Photo.user_id == user.id, Photo.taken_at.is_not(None)))}, reverse=True)
    return {
        "cameras": [{"model": m, "count": c} for m, c in cameras],
        "years": years,
        "first": first.date().isoformat() if first else None,
        "last": last.date().isoformat() if last else None,
    }
