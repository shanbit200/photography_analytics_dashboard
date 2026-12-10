from collections.abc import Iterator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

_is_sqlite = settings.database_url.startswith("sqlite")

engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    # Free Postgres tiers cap connections; keep the pool small.
    **({"connect_args": {"check_same_thread": False}} if _is_sqlite else {"pool_size": 5, "max_overflow": 2}),
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from . import models  # noqa: F401  (register tables)

    if _is_sqlite:
        Base.metadata.create_all(engine)
        return
    # Heroku runs several uvicorn workers (WEB_CONCURRENCY); serialize table creation
    # so they don't race and crash with a duplicate pg_class entry.
    with engine.begin() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(724461)"))
        Base.metadata.create_all(conn)
