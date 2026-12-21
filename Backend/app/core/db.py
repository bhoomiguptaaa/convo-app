from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from .config import get_settings

_ASYNCPG_UNSUPPORTED_PARAMS = frozenset({"sslmode", "channel_binding"})
_SSL_ENABLE_MODES = frozenset({"require", "verify-ca", "verify-full", "prefer"})


def prepare_async_database_url(raw_url: str) -> tuple[str, dict[str, Any]]:
    """
    Normalize a PostgreSQL URL for SQLAlchemy + asyncpg.

    - Converts postgres:// and postgresql:// schemes to postgresql+asyncpg://.
    - Strips psycopg2/libpq parameters unsupported by asyncpg (sslmode, channel_binding).
    - Translates SSL requirements (or *.neon.tech hosts without sslmode=disable)
      into asyncpg connect_args={"ssl": "require"}.
    """
    if not raw_url:
        return raw_url, {}

    parts = urlsplit(raw_url)
    scheme = parts.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+asyncpg"

    sslmode: str | None = None
    kept_params: list[tuple[str, str]] = []
    for key, value in parse_qsl(parts.query, keep_blank_values=True):
        lower_key = key.lower()
        if lower_key == "sslmode":
            sslmode = value.strip().lower()
            continue
        if lower_key in _ASYNCPG_UNSUPPORTED_PARAMS:
            continue
        kept_params.append((key, value))

    host = (parts.hostname or "").lower()
    is_neon_host = host == "neon.tech" or host.endswith(".neon.tech")

    connect_args: dict[str, Any] = {}
    if sslmode in _SSL_ENABLE_MODES or (sslmode is None and is_neon_host):
        connect_args["ssl"] = "require"

    normalized_url = urlunsplit(
        (scheme, parts.netloc, parts.path, urlencode(kept_params), parts.fragment)
    )
    return normalized_url, connect_args


settings = get_settings()
_database_url, _connect_args = prepare_async_database_url(settings.database_url)
engine = create_async_engine(
    _database_url,
    connect_args=_connect_args,
    echo=False,
    future=True,
    pool_pre_ping=True,  # Verify connections before using them
    pool_recycle=3600,  # Recycle connections after 1 hour
    pool_size=10,  # Maximum number of connections in the pool
    max_overflow=20,  # Maximum overflow connections
)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_session() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session
