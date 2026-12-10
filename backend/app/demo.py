"""Synthetic demo library so the dashboard can be explored without Google credentials."""

import random
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from .models import Photo, User

DEMO_SUB = "demo-user"

CAMERAS = [
    # make, model, weight, lens profile: list of (focal, apertures)
    ("Sony", "ILCE-7M4", 0.38, [(24, [1.4, 2.8, 4]), (35, [1.8, 2.8]), (85, [1.8, 2.8]), (70, [2.8, 4]), (200, [2.8, 4])]),
    ("Fujifilm", "X-T5", 0.24, [(23, [1.4, 2, 5.6]), (16, [2.8, 8]), (56, [1.2, 2]), (33, [1.4, 4])]),
    ("Apple", "iPhone 15 Pro", 0.30, [(6.86, [1.78]), (2.22, [2.2]), (15.66, [2.8])]),
    ("Canon", "EOS R6", 0.08, [(50, [1.8, 4]), (100, [2.8, 5.6]), (400, [5.6, 8])]),
]
SIZES = {"ILCE-7M4": (7008, 4672), "X-T5": (7728, 5152), "iPhone 15 Pro": (5712, 4284), "EOS R6": (5472, 3648)}
PALETTES = [
    ("#f6d365", "#fda085"), ("#a1c4fd", "#c2e9fb"), ("#84fab0", "#8fd3f4"), ("#30cfd0", "#330867"),
    ("#ff9a9e", "#fecfef"), ("#667eea", "#764ba2"), ("#43e97b", "#38f9d7"), ("#fa709a", "#fee140"),
    ("#0f2027", "#2c5364"), ("#e0c3fc", "#8ec5fc"),
]


def _svg(rng: random.Random, w: int, h: int, night: bool) -> bytes:
    a, b = ("#0b1026", "#2b3a67") if night else rng.choice(PALETTES)
    hill = "#1a2238" if night else rng.choice(["#2d6a4f", "#40513b", "#5c4033", "#344e41", "#3d405b"])
    sun_x, sun_y = rng.randint(15, 85), rng.randint(15, 45)
    pts = " ".join(f"{x},{rng.randint(55, 80)}" for x in range(0, 101, 10))
    stars = "".join(
        f'<circle cx="{rng.randint(0,100)}" cy="{rng.randint(0,50)}" r="0.4" fill="#fff"/>' for _ in range(25)
    ) if night else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 {round(100*h/w)}" preserveAspectRatio="xMidYMid slice"'
        f' width="{w//10}" height="{h//10}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient></defs>'
        f'<rect width="100" height="200" fill="url(#g)"/>{stars}'
        f'<circle cx="{sun_x}" cy="{sun_y}" r="{7 if not night else 4}" fill="#fff" opacity="0.75"/>'
        f'<polygon points="0,200 {pts} 100,200" fill="{hill}" opacity="0.9"/></svg>'
    ).encode()


def seed_demo_user(db: Session, n: int = 420) -> User:
    rng = random.Random(42)
    user = User(google_sub=DEMO_SUB, name="Demo Photographer", email=None)
    db.add(user)
    db.flush()

    now = datetime.now(timezone.utc)
    weights = [c[2] for c in CAMERAS]
    for i in range(n):
        make, model, _, lenses = rng.choices(CAMERAS, weights)[0]
        focal, apertures = rng.choice(lenses)
        days_ago = int(rng.triangular(0, 730, 60))
        # Shoot more on weekends and in golden hours.
        day = now - timedelta(days=days_ago)
        if rng.random() < 0.45:
            day += timedelta(days=(5 - day.weekday()) % 7)
            day = min(day, now)
        hour = int(rng.choice([rng.gauss(7, 1.5), rng.gauss(18, 1.8), rng.gauss(13, 3), rng.gauss(21, 1.5)])) % 24
        taken = day.replace(hour=hour, minute=rng.randint(0, 59), second=rng.randint(0, 59), microsecond=0)
        night = hour >= 20 or hour <= 5
        iso = rng.choice([1600, 3200, 6400, 12800]) if night else rng.choice([100, 100, 160, 200, 400, 800])
        shutter = rng.choice([1/30, 1/15, 1/8, 1, 4, 15]) if night else rng.choice([1/4000, 1/2000, 1/1000, 1/500, 1/250, 1/125, 1/60])
        w, h = SIZES[model]
        if rng.random() < 0.28:
            w, h = h, w
        db.add(Photo(
            user_id=user.id,
            google_id=f"demo-{i}",
            filename=f"{'IMG' if make == 'Apple' else 'DSC'}_{1000 + i}.jpg",
            mime_type="image/jpeg",
            taken_at=taken,
            width=w, height=h,
            camera_make=make, camera_model=model,
            focal_length=float(focal),
            aperture=float(rng.choice(apertures)),
            iso=iso, exposure_time=shutter,
            rating=rng.choice([None, None, None, 3, 4, 4, 5]),
            image_mime="image/svg+xml",
            image_data=_svg(rng, w, h, night),
        ))
    db.commit()
    return user
