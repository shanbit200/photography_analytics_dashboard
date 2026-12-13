import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from . import ai, analytics, auth, export, photos, picker, portfolio
from .config import ROOT_DIR, settings
from .db import init_db

logging.basicConfig(level=logging.INFO)

FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Photography Analytics Dashboard", lifespan=lifespan)
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.secret_key,
    session_cookie="pad_session",
    same_site="lax",
    https_only=settings.secure_cookies,
    max_age=60 * 60 * 24 * 14,
)

app.include_router(auth.router)
app.include_router(export.router)
app.include_router(photos.router)
app.include_router(analytics.router)
app.include_router(picker.router)
app.include_router(portfolio.router)
app.include_router(ai.router)


@app.get("/api/health")
def health():
    return {"ok": True}


# Serve the built React app (production / Heroku). In development Vite serves it.
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith(("api/", "auth/")):
            raise HTTPException(404)
        target = FRONTEND_DIST / path
        if path and target.is_file() and FRONTEND_DIST in target.resolve().parents:
            return FileResponse(target)
        return FileResponse(FRONTEND_DIST / "index.html")
