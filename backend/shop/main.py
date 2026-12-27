import hmac
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from fastapi import BackgroundTasks, FastAPI, Depends, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

import models
import bot_runner
from auth import hash_password, verify_password, create_token, current_user, owner_only, SECRET_KEY, DEFAULT_SECRET
from analytics import router as analytics_router
from database import Base, engine, SessionLocal, get_db, migrate, db_label
from photos import router as photos_router, shop_configured, has_recent_verified_clockin
from util import MAX_SHIFT_HOURS, is_stale, shift_hours
from models import User, Shift, Setting
from sales import router as sales_router

# Keep every "today" and every timestamp on Indian time, even when the server runs in a UTC cloud region.
import time as _time
_zone = os.getenv("CHAI_TZ", "Asia/Kolkata")
# Validate the IANA name and use the bundled tzdata on hosts without system data.
from zoneinfo import ZoneInfo
import tzdata
ZoneInfo(_zone)
if hasattr(_time, "tzset"):
    # Only POSIX hosts can apply TZ; Windows ignores it and can reset localtime.
    os.environ["TZ"] = str(Path(tzdata.__file__).parent / "zoneinfo" / _zone)
    _time.tzset()
BASE = Path(__file__).parent


@asynccontextmanager
async def lifespan(app: FastAPI):
    if os.getenv("CHAI_REQUIRE_DB") == "1":
        if not SECRET_KEY or SECRET_KEY == DEFAULT_SECRET:
            raise RuntimeError("Set CHAI_SECRET_KEY to the existing non-default shop signing secret.")
        if not os.getenv("CHAI_OWNER_PASSWORD"):
            raise RuntimeError("CHAI_OWNER_PASSWORD is required; refusing default owner credentials.")
    from photo_storage import check_storage
    check_storage()
    print(f"Database: {db_label()}")
    if SECRET_KEY == DEFAULT_SECRET:
        print("WARNING: CHAI_SECRET_KEY is not set in .env. Anyone who knows the default can forge logins.")
    if os.getenv("CHAI_READ_ONLY") != "1":
        # Schema changes and seeding are opt-in: a normal deployment must not
        # touch an existing shop database on startup.
        if os.getenv("CHAI_INIT_DB") == "1":
            Base.metadata.create_all(engine)
            migrate()
            with SessionLocal() as db:
                if not db.scalar(select(User).limit(1)):
                    pw = os.getenv("CHAI_OWNER_PASSWORD", "owner123")
                    db.add(User(name="Owner", username="owner", password_hash=hash_password(pw), role="owner"))
                    db.commit()
                    print("First run: owner account created -> username 'owner'. Change the password!")
                # Seed default daily target if not set
                if not db.get(Setting, "daily_target"):
                    db.add(Setting(key="daily_target", value="5000"))
                    db.commit()
        # Legacy polling is opt-in and never used when a webhook secret exists.
        if os.getenv("CHAI_TELEGRAM_POLLING") == "1":
            bot_runner.start()
    else:
        # Preview may inspect the live shop, but must never seed/migrate or poll its bot.
        from sqlalchemy import text
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    yield
    bot_runner.stop()


app = FastAPI(title="Chai Shop Manager", lifespan=lifespan)


@app.middleware("http")
async def read_only_preview(request, call_next):
    if os.getenv("CHAI_READ_ONLY") == "1" and request.method not in ("GET", "HEAD", "OPTIONS"):
        if request.url.path.rstrip("/") != f"{request.scope.get('root_path', '')}/login":
            return JSONResponse(status_code=503, content={
                "detail": "Shop preview is read-only. Changes are disabled to protect live shop data."
            })
    response = await call_next(request)
    if os.getenv("CHAI_READ_ONLY") == "1":
        response.headers["X-Shop-Read-Only"] = "1"
    return response

# Native clients do not need CORS. Browser preview origins must be opted in.
_origins = [s.strip() for s in os.getenv("CHAI_CORS_ORIGINS", "").split(",") if s.strip()]
if os.getenv("CHAI_READ_ONLY") == "1":
    # Expo's browser preview has a different origin from the shared API proxy.
    # Permit only this workspace's exact preview origins, never a wildcard.
    for _domain in (os.getenv("REPLIT_EXPO_DEV_DOMAIN"), os.getenv("REPLIT_DEV_DOMAIN")):
        if _domain:
            _origins.append(f"https://{_domain}")
if _origins:
    app.add_middleware(CORSMiddleware, allow_origins=_origins,
                       allow_methods=["GET", "POST", "PUT", "PATCH"],
                       allow_headers=["Authorization", "Content-Type"])
app.include_router(sales_router)
app.include_router(photos_router)
app.include_router(analytics_router)


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(BASE / "index.html", headers={"Cache-Control": "no-cache"})


# ---- installable app (PWA) files ----
@app.get("/manifest.webmanifest", include_in_schema=False)
def manifest():
    return FileResponse(BASE / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/sw.js", include_in_schema=False)
def service_worker():
    return FileResponse(BASE / "sw.js", media_type="application/javascript",
                        headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"})


(BASE / "icons").mkdir(exist_ok=True)
app.mount("/icons", StaticFiles(directory=BASE / "icons"), name="icons")
app.mount("/.well-known", StaticFiles(directory=BASE / ".well-known"), name="well-known")


class WorkerIn(BaseModel):
    name: str
    username: str
    password: str
    hourly_rate: float = Field(default=0, ge=0)
    telegram_id: str | None = None


class WorkerUpdate(BaseModel):
    name: str | None = None
    username: str | None = None
    hourly_rate: float | None = Field(default=None, ge=0)
    active: bool | None = None
    telegram_id: str | None = None
    new_password: str | None = Field(default=None, min_length=4)


class PasswordChange(BaseModel):
    old_password: str
    new_password: str


def user_out(u: User):
    return {"id": u.id, "name": u.name, "username": u.username, "role": u.role,
            "hourly_rate": u.hourly_rate, "active": u.active, "telegram_id": u.telegram_id}


@app.post("/login")
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.username == form.username))
    if not user or not user.active or not verify_password(form.password, user.password_hash):
        raise HTTPException(401, "Wrong username or password")
    return {"access_token": create_token(user), "token_type": "bearer", "role": user.role, "name": user.name}


@app.get("/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


@app.post("/me/password")
def change_password(body: PasswordChange, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.old_password, user.password_hash):
        raise HTTPException(400, "Old password is wrong")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


# ---------- Owner: manage workers ----------
@app.post("/workers", dependencies=[Depends(owner_only)])
def add_worker(body: WorkerIn, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.username == body.username)):
        raise HTTPException(400, "Username already taken")
    w = User(name=body.name, username=body.username, password_hash=hash_password(body.password),
             role="worker", hourly_rate=body.hourly_rate, telegram_id=body.telegram_id)
    db.add(w)
    db.commit()
    return user_out(w)


@app.get("/workers", dependencies=[Depends(owner_only)])
def list_workers(db: Session = Depends(get_db)):
    return [user_out(u) for u in db.scalars(select(User).where(User.role == "worker"))]


@app.patch("/workers/{worker_id}", dependencies=[Depends(owner_only)])
def update_worker(worker_id: int, body: WorkerUpdate, db: Session = Depends(get_db)):
    w = db.get(User, worker_id)
    if not w or w.role != "worker":
        raise HTTPException(404, "Worker not found")
    updates = body.model_dump(exclude_unset=True)
    if "name" in updates:
        updates["name"] = (updates["name"] or "").strip()
        if len(updates["name"]) < 2:
            raise HTTPException(400, "Worker name must be at least 2 characters")
    if "username" in updates:
        updates["username"] = (updates["username"] or "").strip()
        if not updates["username"]:
            raise HTTPException(400, "Username cannot be empty")
        existing = db.scalar(select(User).where(
            User.username == updates["username"], User.id != worker_id))
        if existing:
            raise HTTPException(400, "Username already taken")
    new_password = updates.pop("new_password", None)
    if new_password is not None:
        w.password_hash = hash_password(new_password)
    for field, value in updates.items():
        setattr(w, field, value)
    db.commit()
    return user_out(w)


# ---------- Clock in / out + salary ----------
def open_shift(db: Session, user_id: int):
    return db.scalar(select(Shift).where(Shift.user_id == user_id, Shift.clock_out.is_(None)))


def is_on_shift(db: Session, user_id: int) -> bool:
    s = open_shift(db, user_id)
    return bool(s) and not is_stale(s)


@app.post("/clock-in")
def clock_in(background: BackgroundTasks, user: User = Depends(current_user), db: Session = Depends(get_db)):
    old = open_shift(db, user.id)
    if old and is_stale(old):  # forgotten shift: close it at the cap and start a fresh one
        old.clock_out = old.clock_in + timedelta(hours=MAX_SHIFT_HOURS)
        db.commit()
    elif old:
        raise HTTPException(400, "Already clocked in")
    if user.role == "worker" and shop_configured(db) and not has_recent_verified_clockin(db, user.id):
        raise HTTPException(400, "Take a clock-in photo at the shop first")
    s = Shift(user_id=user.id)
    db.add(s)
    db.commit()
    background.add_task(_notify_clockin, user.name, datetime.now().strftime("%I:%M %p").lstrip("0"))  # after the reply
    return {"shift_id": s.id, "clock_in": s.clock_in}


def _notify_clockin(name: str, when: str) -> None:
    try:
        import telegram_bot as tb
        tb.alert_clockin(name, when)
    except Exception:
        pass


@app.get("/health", include_in_schema=False)
def health():
    return {"ok": True}


# ---------- Telegram webhook + external scheduler ----------

def _secure_eq(supplied: str | None, expected: str | None) -> bool:
    """Constant-time compare; fails closed when either side is empty."""
    if not supplied or not expected:
        return False
    try:
        return hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8"))
    except (UnicodeError, TypeError):
        return False


@app.post("/telegram/webhook/{secret}", include_in_schema=False)
async def telegram_webhook(secret: str, request: Request):
    expected = os.getenv("TELEGRAM_WEBHOOK_SECRET", "").strip()
    if not _secure_eq(secret, expected):
        raise HTTPException(404, "Not found")
    if not _secure_eq(request.headers.get("X-Telegram-Bot-Api-Secret-Token"), expected):
        raise HTTPException(403, "Forbidden")
    if os.getenv("CHAI_READ_ONLY") == "1":
        return {"ok": True}
    try:
        update = await request.json()
    except Exception:
        return {"ok": True}  # never make Telegram retry malformed updates
    if isinstance(update, dict):
        message = update.get("message") or {}
        text = message.get("text") or ""
        chat_id = str((message.get("chat") or {}).get("id", ""))
        if text and chat_id:
            # Telegram's send is sync; keep the event loop free for shop traffic.
            await run_in_threadpool(bot_runner._handle_message, text, chat_id)
    return {"ok": True}


@app.get("/internal/tick", include_in_schema=False)
def internal_tick(request: Request, key: str | None = None):
    """Driven by an external free scheduler; safe to call concurrently."""
    expected = os.getenv("TICK_KEY", "").strip()
    supplied = request.headers.get("X-Tick-Key") or key or ""
    if not _secure_eq(supplied, expected):
        raise HTTPException(404, "Not found")
    if os.getenv("CHAI_READ_ONLY") == "1":
        return {"ok": True, "skipped": "read-only"}
    try:
        return {"ok": True, **bot_runner.run_tick()}
    except Exception:
        # Opaque: tick errors may contain connection details.
        return JSONResponse(status_code=500, content={"ok": False})


# ---------- Daily target setting ----------
class TargetIn(BaseModel):
    amount: float


@app.get("/settings/target", dependencies=[Depends(owner_only)])
def get_target(db: Session = Depends(get_db)):
    s = db.get(Setting, "daily_target")
    return {"daily_target": float(s.value) if s else 5000}


@app.put("/settings/target", dependencies=[Depends(owner_only)])
def set_target(body: TargetIn, db: Session = Depends(get_db)):
    s = db.get(Setting, "daily_target")
    if s:
        s.value = str(body.amount)
    else:
        db.add(Setting(key="daily_target", value=str(body.amount)))
    db.commit()
    return {"daily_target": body.amount}


@app.post("/clock-out")
def clock_out(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = open_shift(db, user.id)
    if not s:
        raise HTTPException(400, "Not clocked in")
    s.clock_out = min(datetime.now(), s.clock_in + timedelta(hours=MAX_SHIFT_HOURS))
    db.commit()
    hours = (s.clock_out - s.clock_in).total_seconds() / 3600
    return {"hours": round(hours, 2), "earned": round(hours * user.hourly_rate, 2)}


@app.get("/me/salary/today")
def my_salary_today(user: User = Depends(current_user), db: Session = Depends(get_db)):
    start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    shifts = db.scalars(select(Shift).where(Shift.user_id == user.id, Shift.clock_in >= start)).all()
    hours = sum(shift_hours(s) for s in shifts)
    return {"hours": round(hours, 2), "rate": user.hourly_rate, "earned": round(hours * user.hourly_rate, 2),
            "on_shift": is_on_shift(db, user.id)}


@app.get("/salary/today", dependencies=[Depends(owner_only)])
def salary_today_all(db: Session = Depends(get_db)):
    start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    rows, total = [], 0.0
    for w in db.scalars(select(User).where(User.role == "worker", User.active)):
        shifts = db.scalars(select(Shift).where(Shift.user_id == w.id, Shift.clock_in >= start)).all()
        hours = sum(shift_hours(s) for s in shifts)
        earned = hours * w.hourly_rate
        total += earned
        rows.append({"worker": w.name, "hours": round(hours, 2), "rate": w.hourly_rate,
                     "earned": round(earned, 2), "on_shift": is_on_shift(db, w.id)})
    return {"workers": rows, "total_payout": round(total, 2)}
