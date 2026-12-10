"""Import photos chosen in Google Photos via the Picker API."""

import asyncio
import logging

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import google
from .config import settings
from .db import SessionLocal, get_db
from .demo import DEMO_SUB
from .deps import current_user
from .models import ImportJob, Photo, User

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/picker")


def _require_google(user: User) -> None:
    if user.google_sub == DEMO_SUB:
        raise HTTPException(400, "The demo account cannot import from Google Photos. Sign in with Google.")


async def _token(db: Session, user: User) -> str:
    try:
        return await google.valid_access_token(db, user)
    except google.GoogleAuthError as exc:
        raise HTTPException(401, str(exc)) from exc


@router.post("/sessions")
async def new_session(db: Session = Depends(get_db), user: User = Depends(current_user)):
    _require_google(user)
    token = await _token(db, user)
    data = await google.create_session(token)
    return {
        "id": data["id"],
        # /autoclose closes the Google Photos tab once the user taps "Done".
        "pickerUri": data["pickerUri"].rstrip("/") + "/autoclose",
        "pollInterval": data.get("pollingConfig", {}).get("pollInterval", "3s"),
    }


@router.get("/sessions/{session_id}")
async def poll_session(session_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    _require_google(user)
    token = await _token(db, user)
    try:
        data = await google.get_session(token, session_id)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(exc.response.status_code, "Picker session not found or expired") from exc
    return {"id": data["id"], "mediaItemsSet": bool(data.get("mediaItemsSet"))}


@router.post("/sessions/{session_id}/import")
async def start_import(session_id: str, background: BackgroundTasks,
                       db: Session = Depends(get_db), user: User = Depends(current_user)):
    _require_google(user)
    await _token(db, user)  # refresh now, so the background job starts with a valid token
    job = ImportJob(user_id=user.id, session_id=session_id, status="pending")
    db.add(job)
    db.commit()
    background.add_task(run_import, job.id)
    return _job_dict(job)


@router.get("/jobs/{job_id}")
def job_status(job_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    job = db.get(ImportJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(404, "Import job not found")
    return _job_dict(job)


def _job_dict(job: ImportJob) -> dict:
    return {"id": job.id, "status": job.status, "total": job.total, "done": job.done,
            "skipped": job.skipped, "error": job.error}


async def run_import(job_id: int) -> None:
    """Runs after the response is sent, so large imports don't hit Heroku's 30s router timeout."""
    db = SessionLocal()
    job = db.get(ImportJob, job_id)
    user = db.get(User, job.user_id)
    try:
        job.status = "running"
        db.commit()
        token = await google.valid_access_token(db, user)
        items = await google.list_media_items(token, job.session_id)
        photos = [i for i in items if i.get("type", "PHOTO") == "PHOTO"]
        job.total = len(photos)
        job.skipped = len(items) - len(photos)  # videos are not imported
        db.commit()

        sem = asyncio.Semaphore(6)

        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            async def fetch(item: dict):
                async with sem:
                    try:
                        data, mime = await google.download_image(
                            client, token, item["mediaFile"]["baseUrl"], settings.image_size)
                        return item, data, mime
                    except Exception as exc:  # keep going if one image fails
                        log.warning("Download failed for %s: %s", item.get("id"), exc)
                        return item, None, None

            for coro in asyncio.as_completed([fetch(i) for i in photos]):
                item, data, mime = await coro
                values = google.parse_media_item(item)
                photo = db.scalar(select(Photo).where(Photo.user_id == user.id,
                                                      Photo.google_id == values["google_id"]))
                if photo is None:
                    photo = Photo(user_id=user.id, **values)
                    db.add(photo)
                else:
                    for k, v in values.items():
                        setattr(photo, k, v)
                if data:
                    photo.image_data = data
                    photo.image_mime = mime
                job.done += 1
                db.commit()

        await google.delete_session(token, job.session_id)
        job.status = "done"
        db.commit()
    except Exception as exc:
        log.exception("Import %s failed", job_id)
        db.rollback()
        job.status = "error"
        job.error = str(exc)[:1000]
        db.commit()
    finally:
        db.close()
