"""Read-only live configuration checks. Never emits credentials, tokens or PII."""
import os
import sys
import time


def main():
    failures = []

    def report(check, passed, detail=""):
        print(f"{'PASS' if passed else 'FAIL'} | {check}" + (f" | {detail}" if detail else ""))
        if not passed:
            failures.append(check)

    try:
        from database import engine, db_label
        from sqlalchemy import text, select
        from sqlalchemy.orm import Session
        from models import User, Setting
        from auth import verify_password

        with engine.connect().execution_options(isolation_level="READ COMMITTED") as connection:
            with connection.begin():
                # Applies to every query below, including the ORM session.
                connection.execute(text("SET TRANSACTION READ ONLY"))
                connection.execute(text("SET LOCAL statement_timeout = '10000ms'"))
                connection.execute(text("SELECT 1"))
                report("Existing Supabase Postgres connection", True, db_label())
                with Session(bind=connection) as db:
                    owner = db.scalar(select(User).where(User.username == "owner"))
                    password_ok = bool(owner and owner.active and owner.role == "owner"
                                       and verify_password(os.getenv("CHAI_OWNER_PASSWORD", ""), owner.password_hash))
                    report("Existing owner password", password_ok)
                    report("Existing shop tables", all(connection.execute(
                        text("SELECT to_regclass(:name)"), {"name": name}).scalar() is not None
                        for name in ("users", "shifts", "sales", "photos", "menu_items", "settings")))
                    paired = db.get(Setting, "owner_chat_id")
                    print("INFO | Telegram pairing | " + ("already paired" if paired else "not paired"))
                # No commit, DDL, menu/worker creation, test sales or Telegram setup.
                connection.rollback()
        engine.dispose()
    except Exception as error:
        # Exception messages can contain provider URLs and credentials.
        message = str(getattr(error, "orig", error)).lower()
        reason = type(error).__name__
        for fragment, label in (
            ("password authentication failed", "Database password authentication failed"),
            ("tenant or user not found", "Supabase pooler tenant or username not found"),
            ("could not translate host name", "Database hostname could not be resolved"),
            ("name or service not known", "Database hostname could not be resolved"),
            ("network is unreachable", "Database host is unreachable"),
            ("connection refused", "Database port refused the connection"),
            ("timeout", "Database connection timed out"),
            ("ssl", "Database SSL connection failed"),
        ):
            if fragment in message:
                reason = label
                break
        try:
            import socket
            from database import DB_URL
            addresses = socket.getaddrinfo(DB_URL.host, DB_URL.port or 5432, type=socket.SOCK_STREAM)
            if not any(address[0] == socket.AF_INET for address in addresses):
                reason = "Direct database is IPv6-only; configure the Supabase IPv4 session-pooler connection"
        except OSError:
            pass
        report("Existing Supabase Postgres connection/owner checks", False, reason)

    try:
        from photo_storage import check_storage
        check_storage()
        report("Private Supabase photo bucket", True)
    except Exception as error:
        from photo_storage import StorageError
        report("Private Supabase photo bucket", False,
               str(error) if isinstance(error, StorageError) else type(error).__name__)

    try:
        import httpx
        token = os.getenv("TELEGRAM_BOT_TOKEN", "")
        if not token:
            raise RuntimeError("Missing token")
        response = httpx.get(f"https://api.telegram.org/bot{token}/getMe", timeout=10)
        report("Telegram token (getMe only; no polling)", response.status_code == 200
               and response.json().get("ok") is True)
    except Exception as error:
        report("Telegram token (getMe only; no polling)", False, type(error).__name__)

    try:
        # Sets TZ using packaged tzdata, but does not run FastAPI's lifespan.
        import main as shop
        report("India local time", time.localtime().tm_gmtoff == 19800)
        from auth import SECRET_KEY, DEFAULT_SECRET
        report("Existing non-default signing key", bool(SECRET_KEY) and SECRET_KEY != DEFAULT_SECRET)
    except Exception as error:
        report("Timezone and signing configuration", False, type(error).__name__)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
