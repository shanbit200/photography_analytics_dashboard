import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import google
from .config import settings
from .db import get_db
from .demo import DEMO_SUB, seed_demo_user
from .deps import current_user
from .models import User

router = APIRouter()


def _after_login_url() -> str:
    return settings.frontend_url or "/"


@router.get("/auth/login")
def login(request: Request):
    if not settings.google_configured:
        raise HTTPException(503, "Google OAuth is not configured (set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).")
    state = secrets.token_urlsafe(24)
    request.session["oauth_state"] = state
    return RedirectResponse(google.authorization_url(state))


@router.get("/auth/callback")
async def callback(request: Request, code: str | None = None, state: str | None = None,
                   error: str | None = None, db: Session = Depends(get_db)):
    if error:
        return RedirectResponse(f"{_after_login_url()}?error={error}")
    if not code or not state or state != request.session.pop("oauth_state", None):
        raise HTTPException(400, "Invalid OAuth state")
    tokens = await google.exchange_code(code)
    info = await google.fetch_userinfo(tokens["access_token"])

    user = db.scalar(select(User).where(User.google_sub == info["sub"]))
    if user is None:
        user = User(google_sub=info["sub"])
        db.add(user)
    user.email = info.get("email")
    user.name = info.get("name")
    user.picture = info.get("picture")
    google.store_tokens(user, tokens)
    db.commit()

    request.session["uid"] = user.id
    return RedirectResponse(_after_login_url())


@router.post("/auth/demo")
def demo_login(request: Request, db: Session = Depends(get_db)):
    if not settings.demo_mode:
        raise HTTPException(403, "Demo mode is disabled")
    user = db.scalar(select(User).where(User.google_sub == DEMO_SUB))
    if user is None:
        user = seed_demo_user(db)
    request.session["uid"] = user.id
    return {"ok": True}


@router.post("/auth/logout")
def logout(request: Request):
    request.session.clear()
    return {"ok": True}


@router.get("/api/config")
def public_config():
    return {"google": settings.google_configured, "demo": settings.demo_mode}


@router.get("/api/me")
def me(user: User = Depends(current_user)):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "picture": user.picture,
        "demo": user.google_sub == DEMO_SUB,
    }
