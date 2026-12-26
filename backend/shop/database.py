import os
from pathlib import Path
from urllib.parse import unquote

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import sessionmaker, DeclarativeBase

BASE_DIR = Path(__file__).parent
load_dotenv(BASE_DIR / ".env")


def build_url(raw: str | None = None) -> URL:
    """DATABASE_URL from .env -> SQLAlchemy URL. No DATABASE_URL = local SQLite file (old behaviour).
    The password may be URL-encoded (%24 for $, %25 for %) or plain; both work."""
    # CHAI_DATABASE_URL is an explicit override for workspaces whose DATABASE_URL
    # is reserved by Replit. Never use that workspace database for this shop.
    raw = (raw or os.getenv("CHAI_DATABASE_URL") or os.getenv("DATABASE_URL") or "").strip().strip('"').strip("'")
    required = os.getenv("CHAI_REQUIRE_DB") == "1"
    if not raw:
        if required:
            raise RuntimeError("CHAI_REQUIRE_DB=1: set the existing Supabase connection in CHAI_DATABASE_URL (or DATABASE_URL).")
        return URL.create("sqlite", database=str(BASE_DIR / "chai.db"))
    if raw.startswith("sqlite"):
        if required:
            raise RuntimeError("CHAI_REQUIRE_DB=1: SQLite is forbidden; configure Supabase Postgres.")
        return make_url(raw)
    scheme, _, rest = raw.partition("://")
    if scheme not in ("postgres", "postgresql", "postgresql+psycopg") or "@" not in rest:
        raise ValueError("DATABASE_URL looks wrong. It should look like "
                         "postgresql://USER:PASSWORD@HOST:5432/postgres")
    creds, _, hostpart = rest.rpartition("@")  # split on the LAST @ so an @ inside the password is OK
    user, _, password = creds.partition(":")
    hostport, _, dbname = hostpart.partition("/")
    host, _, port = hostport.partition(":")
    if not host.lower().endswith(".supabase.com") and not host.lower().endswith(".supabase.co"):
        raise RuntimeError("Shop database must be Supabase Postgres; refusing another database host.")
    return URL.create("postgresql+psycopg", username=unquote(user), password=unquote(password), host=host,
                      port=int(port or 5432), database=dbname.split("?")[0] or "postgres",
                      query={"sslmode": "require"})


def make_engine(url: URL):
    if url.get_backend_name() == "sqlite":
        return create_engine(url, connect_args={"check_same_thread": False})
    return create_engine(url, connect_args={"connect_timeout": 10},
                         pool_size=5, max_overflow=5,
                         pool_pre_ping=os.getenv("DB_PRE_PING", "1") != "0", pool_recycle=1800)


DB_URL = build_url()
engine = make_engine(DB_URL)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


def db_label() -> str:
    """Safe to print: never includes the password."""
    if DB_URL.get_backend_name() == "sqlite":
        return f"SQLite file ({DB_URL.database})"
    return f"Postgres at {DB_URL.host}"


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        if os.getenv("CHAI_READ_ONLY") == "1" and engine.dialect.name == "postgresql":
            from sqlalchemy import text
            db.execute(text("SET TRANSACTION READ ONLY"))
        yield db
    finally:
        db.close()


def migrate():
    """Add new columns to tables created by older versions (works on SQLite and Postgres)."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)

    # photos table
    if "photos" in insp.get_table_names():
        have = {c["name"] for c in insp.get_columns("photos")}
        wanted_photos = {"kind": "VARCHAR(12) DEFAULT 'hourly'", "lat": "FLOAT", "lng": "FLOAT",
                         "accuracy": "FLOAT", "distance_m": "FLOAT", "verified": "BOOLEAN",
                         "status": "VARCHAR(12)"}
        with engine.begin() as conn:
            for col, ddl in wanted_photos.items():
                if col not in have:
                    conn.execute(text(f"ALTER TABLE photos ADD COLUMN {col} {ddl}"))

    # sales table
    if "sales" in insp.get_table_names():
        have_s = {c["name"] for c in insp.get_columns("sales")}
        if "client_id" not in have_s:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE sales ADD COLUMN client_id VARCHAR(40)"))
                # Add unique index (ignore error if already exists)
                try:
                    conn.execute(text("CREATE UNIQUE INDEX ix_sales_client_id ON sales(client_id) WHERE client_id IS NOT NULL"))
                except Exception:
                    pass
