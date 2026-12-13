"""Client portfolio: photos the owner publishes, shown on a public page where visitors can
favourite them and leave private notes for the photographer."""

import re
import secrets
import time
from collections import Counter, defaultdict, deque
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .analytics import APERTURE_STOPS, FOCAL_BUCKETS, ISO_GROUPS, _bucket, _nearest_stop, _ordered, camera_label
from .db import get_db
from .deps import current_user
from .models import Photo, PhotoAI, PhotoComment, PhotoFavorite, Portfolio, PublishedPhoto, User

router = APIRouter()
VISITOR_RE = re.compile(r"^[A-Za-z0-9-]{16,64}$")
SLUG_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$")


# ---- helpers ---------------------------------------------------------------

def _slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:32] or "portfolio"
    return f"{s}-{secrets.token_hex(3)}"


def get_or_create_portfolio(db: Session, user: User) -> Portfolio:
    p = db.get(Portfolio, user.id)
    if p is None:
        name = user.name or "My"
        p = Portfolio(user_id=user.id, slug=_slugify(name), title=f"{name.split()[0]}'s Portfolio",
                      intro="A selection of my favourite photographs.", enabled=False)
        db.add(p)
        db.commit()
    return p


def delete_photo_links(db: Session, photo_id: int) -> None:
    """SQLite does not enforce ON DELETE CASCADE, so remove dependent rows explicitly."""
    for model in (PublishedPhoto, PhotoFavorite, PhotoComment, PhotoAI):
        db.execute(delete(model).where(model.photo_id == photo_id))


def _portfolio_dict(p: Portfolio) -> dict:
    return {"slug": p.slug, "title": p.title, "intro": p.intro, "enabled": p.enabled, "url": f"/p/{p.slug}"}


def _owned_photo(db: Session, user: User, photo_id: int) -> Photo:
    photo = db.get(Photo, photo_id)
    if photo is None or photo.user_id != user.id:
        raise HTTPException(404, "Photo not found")
    return photo


# Tiny in-memory rate limiter for the public write endpoints (per worker process).
_hits: dict[str, deque] = defaultdict(deque)


def _rate_limit(request: Request, key: str, limit: int, window: int = 60) -> None:
    ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "?").split(",")[0].strip()
    q, now = _hits[f"{key}:{ip}"], time.monotonic()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many requests, please slow down.")
    q.append(now)


# ---- owner endpoints -------------------------------------------------------

class PortfolioUpdate(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=120)
    intro: str | None = Field(None, max_length=1000)
    enabled: bool | None = None
    slug: str | None = Field(None, max_length=48)


@router.get("/api/portfolio")
def portfolio_settings(db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_or_create_portfolio(db, user)
    count = db.scalar(select(func.count()).select_from(PublishedPhoto).where(PublishedPhoto.user_id == user.id))
    return {**_portfolio_dict(p), "published_count": count}


@router.put("/api/portfolio")
def update_portfolio(body: PortfolioUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_or_create_portfolio(db, user)
    if body.slug is not None and body.slug != p.slug:
        slug = body.slug.strip().lower()
        if not SLUG_RE.match(slug):
            raise HTTPException(422, "Link name: 3–48 lowercase letters, numbers or dashes.")
        if db.scalar(select(Portfolio).where(Portfolio.slug == slug)):
            raise HTTPException(409, "That link name is already taken.")
        p.slug = slug
    if body.title is not None:
        p.title = body.title.strip()
    if body.intro is not None:
        p.intro = body.intro.strip() or None
    if body.enabled is not None:
        p.enabled = body.enabled
    db.commit()
    return portfolio_settings(db, user)


class PublishBody(BaseModel):
    photo_ids: list[int] = Field(..., min_length=1, max_length=500)
    published: bool


@router.post("/api/portfolio/photos")
def set_published(body: PublishBody, db: Session = Depends(get_db), user: User = Depends(current_user)):
    owned = set(db.scalars(select(Photo.id).where(Photo.user_id == user.id, Photo.id.in_(body.photo_ids))))
    current = set(db.scalars(select(PublishedPhoto.photo_id).where(PublishedPhoto.photo_id.in_(owned))))
    if body.published:
        for pid in owned - current:
            db.add(PublishedPhoto(photo_id=pid, user_id=user.id))
    else:
        db.execute(delete(PublishedPhoto).where(PublishedPhoto.photo_id.in_(owned)))
    db.commit()
    return {"updated": len(owned)}


@router.get("/api/portfolio/activity")
def client_activity(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Favourites per published photo and every client note, newest first."""
    favs = dict(db.execute(
        select(PhotoFavorite.photo_id, func.count()).join(Photo, Photo.id == PhotoFavorite.photo_id)
        .where(Photo.user_id == user.id).group_by(PhotoFavorite.photo_id)
    ).all())
    published = db.execute(
        select(Photo, PublishedPhoto.published_at).join(PublishedPhoto, PublishedPhoto.photo_id == Photo.id)
        .where(Photo.user_id == user.id).order_by(PublishedPhoto.published_at.desc())
    ).all()
    comments = db.execute(
        select(PhotoComment, Photo.filename).join(Photo, Photo.id == PhotoComment.photo_id)
        .where(Photo.user_id == user.id).order_by(PhotoComment.created_at.desc()).limit(200)
    ).all()
    note_counts = Counter(c.photo_id for c, _ in comments)
    return {
        "photos": sorted(
            [{"id": p.id, "filename": p.filename, "image_url": f"/api/photos/{p.id}/image",
              "camera": camera_label(p.camera_make, p.camera_model), "favorites": favs.get(p.id, 0),
              "comments": note_counts.get(p.id, 0), "published_at": at.isoformat()} for p, at in published],
            key=lambda d: (-d["favorites"], -d["comments"])),
        "comments": [{"id": c.id, "photo_id": c.photo_id, "filename": fn, "image_url": f"/api/photos/{c.photo_id}/image",
                      "name": c.name, "body": c.body, "read": c.read, "created_at": c.created_at.isoformat()}
                     for c, fn in comments],
        "totals": {"published": len(published), "favorites": sum(favs.values()), "comments": len(comments),
                   "unread": sum(1 for c, _ in comments if not c.read), "visitors": db.scalar(
                       select(func.count(func.distinct(PhotoFavorite.visitor_id))).join(Photo, Photo.id == PhotoFavorite.photo_id)
                       .where(Photo.user_id == user.id)) or 0},
    }


@router.post("/api/portfolio/comments/read")
def mark_comments_read(db: Session = Depends(get_db), user: User = Depends(current_user)):
    ids = select(Photo.id).where(Photo.user_id == user.id)
    for c in db.scalars(select(PhotoComment).where(PhotoComment.photo_id.in_(ids), PhotoComment.read.is_(False))):
        c.read = True
    db.commit()
    return {"ok": True}


@router.delete("/api/portfolio/comments/{comment_id}")
def delete_comment(comment_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    c = db.get(PhotoComment, comment_id)
    if c is None or _owned_photo(db, user, c.photo_id) is None:
        raise HTTPException(404, "Note not found")
    db.delete(c)
    db.commit()
    return {"ok": True}


# ---- public endpoints (no sign-in) -----------------------------------------

def _public_portfolio(db: Session, slug: str) -> Portfolio:
    p = db.scalar(select(Portfolio).where(Portfolio.slug == slug))
    if p is None or not p.enabled:
        raise HTTPException(404, "Portfolio not found")
    return p


def _public_photo(db: Session, p: Portfolio, photo_id: int) -> Photo:
    photo = db.scalar(select(Photo).join(PublishedPhoto, PublishedPhoto.photo_id == Photo.id)
                      .where(Photo.id == photo_id, Photo.user_id == p.user_id))
    if photo is None:
        raise HTTPException(404, "Photo not found")
    return photo


def _visitor(visitor_id: str) -> str:
    if not VISITOR_RE.match(visitor_id or ""):
        raise HTTPException(422, "Invalid visitor id")
    return visitor_id


@router.get("/api/public/{slug}")
def public_portfolio(slug: str, visitor: str | None = None, db: Session = Depends(get_db)):
    p = _public_portfolio(db, slug)
    owner = db.get(User, p.user_id)
    photos = db.scalars(
        select(Photo).join(PublishedPhoto, PublishedPhoto.photo_id == Photo.id)
        .where(Photo.user_id == p.user_id).order_by(Photo.taken_at.desc().nulls_last(), Photo.id.desc())
    ).all()
    ids = [ph.id for ph in photos]
    fav_counts = dict(db.execute(select(PhotoFavorite.photo_id, func.count())
                                 .where(PhotoFavorite.photo_id.in_(ids)).group_by(PhotoFavorite.photo_id)).all())
    mine = set()
    if visitor and VISITOR_RE.match(visitor):
        mine = set(db.scalars(select(PhotoFavorite.photo_id).where(PhotoFavorite.photo_id.in_(ids),
                                                                    PhotoFavorite.visitor_id == visitor)))

    cameras, focal, aperture, iso = Counter(), Counter(), Counter(), Counter()
    dates = []
    for ph in photos:
        cameras[camera_label(ph.camera_make, ph.camera_model)] += 1
        if ph.focal_length:
            focal[_bucket(ph.focal_length, FOCAL_BUCKETS)] += 1
        if ph.aperture:
            aperture[_nearest_stop(ph.aperture)] += 1
        if ph.iso:
            iso[_bucket(ph.iso, ISO_GROUPS)] += 1
        if ph.taken_at:
            dates.append(ph.taken_at)

    return {
        "title": p.title,
        "intro": p.intro,
        "photographer": (owner.name if owner else None) or "Photographer",
        "photos": [{
            "id": ph.id,
            "image_url": f"/api/public/{p.slug}/photos/{ph.id}/image",
            "taken_at": ph.taken_at.isoformat() if ph.taken_at else None,
            "width": ph.width, "height": ph.height,
            "camera": camera_label(ph.camera_make, ph.camera_model) if ph.camera_model else None,
            "focal_length": ph.focal_length, "aperture": ph.aperture, "iso": ph.iso,
            "exposure_time": ph.exposure_time,
            "favorites": fav_counts.get(ph.id, 0), "favorited": ph.id in mine,
        } for ph in photos],
        "stats": {
            "photos": len(photos),
            "cameras": [{"label": k, "count": v} for k, v in cameras.most_common(5)],
            "focal": _ordered(focal, [b[2] for b in FOCAL_BUCKETS]),
            "aperture": _ordered(aperture, [f"f/{s:g}" for s in APERTURE_STOPS]),
            "iso_groups": _ordered(iso, [b[2] for b in ISO_GROUPS]),
            "first": min(dates).date().isoformat() if dates else None,
            "last": max(dates).date().isoformat() if dates else None,
            "favorites": sum(fav_counts.values()),
        },
    }


@router.get("/api/public/{slug}/photos/{photo_id}/image")
def public_image(slug: str, photo_id: int, db: Session = Depends(get_db)):
    p = _public_portfolio(db, slug)
    photo = _public_photo(db, p, photo_id)
    data = db.scalar(select(Photo.image_data).where(Photo.id == photo.id))
    if not data:
        raise HTTPException(404, "Image not available")
    return Response(content=data, media_type=photo.image_mime or "image/jpeg",
                    headers={"Cache-Control": "public, max-age=3600",
                             "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})


class FavoriteBody(BaseModel):
    visitor_id: str
    favorite: bool


@router.post("/api/public/{slug}/photos/{photo_id}/favorite")
def public_favorite(slug: str, photo_id: int, body: FavoriteBody, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "fav", 120)
    p = _public_portfolio(db, slug)
    photo = _public_photo(db, p, photo_id)
    visitor = _visitor(body.visitor_id)
    existing = db.scalar(select(PhotoFavorite).where(PhotoFavorite.photo_id == photo.id,
                                                     PhotoFavorite.visitor_id == visitor))
    if body.favorite and existing is None:
        db.add(PhotoFavorite(photo_id=photo.id, visitor_id=visitor))
    elif not body.favorite and existing is not None:
        db.delete(existing)
    db.commit()
    count = db.scalar(select(func.count()).select_from(PhotoFavorite).where(PhotoFavorite.photo_id == photo.id))
    return {"favorited": body.favorite, "favorites": count}


class CommentBody(BaseModel):
    visitor_id: str
    name: str = Field(..., min_length=1, max_length=80)
    body: str = Field(..., min_length=1, max_length=1000)


@router.post("/api/public/{slug}/photos/{photo_id}/comments")
def public_comment(slug: str, photo_id: int, body: CommentBody, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "comment", 10)
    p = _public_portfolio(db, slug)
    photo = _public_photo(db, p, photo_id)
    c = PhotoComment(photo_id=photo.id, visitor_id=_visitor(body.visitor_id),
                     name=body.name.strip(), body=body.body.strip())
    db.add(c)
    db.commit()
    return {"ok": True, "created_at": c.created_at.isoformat() if isinstance(c.created_at, datetime) else None}


@router.get("/api/public/{slug}/photos/{photo_id}/comments")
def my_comments(slug: str, photo_id: int, visitor: str, db: Session = Depends(get_db)):
    """A visitor sees only the notes they wrote themselves; notes are private to the photographer."""
    p = _public_portfolio(db, slug)
    photo = _public_photo(db, p, photo_id)
    rows = db.scalars(select(PhotoComment).where(PhotoComment.photo_id == photo.id,
                                                 PhotoComment.visitor_id == _visitor(visitor))
                      .order_by(PhotoComment.created_at)).all()
    return [{"name": c.name, "body": c.body, "created_at": c.created_at.isoformat()} for c in rows]
