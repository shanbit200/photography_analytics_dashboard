"""Google OAuth 2.0 and Google Photos Picker API helpers.

Since March 2025 the Google Photos Library API can no longer read a user's whole
library. Third-party apps must use the Picker API: the app creates a picking
session, the user selects photos inside Google Photos, and the app then lists
the picked items (with EXIF-style metadata and a short-lived baseUrl).
"""

from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from sqlalchemy.orm import Session

from .config import settings
from .models import User

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
PICKER_API = "https://photospicker.googleapis.com/v1"

SCOPES = [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/photospicker.mediaitems.readonly",
]


class GoogleAuthError(Exception):
    pass


def authorization_url(state: str) -> str:
    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.redirect_uri,
        "response_type": "code",
        "scope": " ".join(SCOPES),
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "state": state,
    }
    return f"{AUTH_URL}?{urlencode(params)}"


async def exchange_code(code: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": settings.redirect_uri,
                "grant_type": "authorization_code",
            },
        )
    if resp.status_code != 200:
        raise GoogleAuthError(f"Token exchange failed: {resp.text}")
    return resp.json()


async def fetch_userinfo(access_token: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"})
    resp.raise_for_status()
    return resp.json()


def store_tokens(user: User, tokens: dict) -> None:
    user.access_token = tokens["access_token"]
    if tokens.get("refresh_token"):
        user.refresh_token = tokens["refresh_token"]
    user.token_expiry = datetime.now(timezone.utc) + timedelta(seconds=int(tokens.get("expires_in", 3600)))


async def valid_access_token(db: Session, user: User) -> str:
    """Return a non-expired access token, refreshing it if needed."""
    expiry = user.token_expiry
    if expiry is not None and expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    if user.access_token and expiry and expiry - timedelta(minutes=2) > datetime.now(timezone.utc):
        return user.access_token
    if not user.refresh_token:
        raise GoogleAuthError("Google session expired; please sign in again.")
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            TOKEN_URL,
            data={
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "refresh_token": user.refresh_token,
                "grant_type": "refresh_token",
            },
        )
    if resp.status_code != 200:
        raise GoogleAuthError("Could not refresh Google token; please sign in again.")
    store_tokens(user, resp.json())
    db.commit()
    return user.access_token  # type: ignore[return-value]


# ---- Picker API -----------------------------------------------------------

async def create_session(token: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(f"{PICKER_API}/sessions", headers={"Authorization": f"Bearer {token}"}, json={})
    resp.raise_for_status()
    return resp.json()


async def get_session(token: str, session_id: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(f"{PICKER_API}/sessions/{session_id}", headers={"Authorization": f"Bearer {token}"})
    resp.raise_for_status()
    return resp.json()


async def delete_session(token: str, session_id: str) -> None:
    async with httpx.AsyncClient(timeout=20) as client:
        await client.delete(f"{PICKER_API}/sessions/{session_id}", headers={"Authorization": f"Bearer {token}"})


async def list_media_items(token: str, session_id: str) -> list[dict]:
    items: list[dict] = []
    page_token: str | None = None
    async with httpx.AsyncClient(timeout=30) as client:
        while True:
            params = {"sessionId": session_id, "pageSize": 100}
            if page_token:
                params["pageToken"] = page_token
            resp = await client.get(
                f"{PICKER_API}/mediaItems", params=params, headers={"Authorization": f"Bearer {token}"}
            )
            resp.raise_for_status()
            data = resp.json()
            items.extend(data.get("mediaItems", []))
            page_token = data.get("nextPageToken")
            if not page_token:
                return items


def parse_media_item(item: dict) -> dict:
    """Flatten a PickedMediaItem into Photo column values."""
    media = item.get("mediaFile", {}) or {}
    meta = media.get("mediaFileMetadata", {}) or {}
    photo_meta = meta.get("photoMetadata", {}) or {}

    def num(v, cast=float):
        try:
            return cast(v) if v is not None else None
        except (TypeError, ValueError):
            return None

    exposure = photo_meta.get("exposureTime")  # Duration string, e.g. "0.008s"
    if isinstance(exposure, str) and exposure.endswith("s"):
        exposure = exposure[:-1]

    taken = item.get("createTime")
    taken_at = None
    if taken:
        try:
            taken_at = datetime.fromisoformat(taken.replace("Z", "+00:00"))
        except ValueError:
            pass

    return {
        "google_id": item["id"],
        "filename": media.get("filename"),
        "mime_type": media.get("mimeType"),
        "taken_at": taken_at,
        "width": num(meta.get("width"), int),
        "height": num(meta.get("height"), int),
        "camera_make": (meta.get("cameraMake") or "").strip() or None,
        "camera_model": (meta.get("cameraModel") or "").strip() or None,
        "focal_length": num(photo_meta.get("focalLength")),
        "aperture": num(photo_meta.get("apertureFNumber")),
        "iso": num(photo_meta.get("isoEquivalent"), int),
        "exposure_time": num(exposure),
    }


async def download_image(client: httpx.AsyncClient, token: str, base_url: str, size: int) -> tuple[bytes, str]:
    resp = await client.get(f"{base_url}=w{size}-h{size}", headers={"Authorization": f"Bearer {token}"})
    resp.raise_for_status()
    return resp.content, resp.headers.get("content-type", "image/jpeg")
