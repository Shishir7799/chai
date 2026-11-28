"""
Background thread that runs alongside the FastAPI app.
- Polls Telegram every 3 s for /today /workers /cash commands
- Checks every 5 min for workers with missed hourly photos
- Sends a daily summary at 21:00 IST (15:30 UTC)
"""
import logging
import threading
import time as time_mod
from datetime import date, datetime

logger = logging.getLogger(__name__)

_POLL_INTERVAL = 3       # seconds between Telegram getUpdates calls
_CHECK_INTERVAL = 300    # seconds between missed-photo checks (5 min)
_SUMMARY_HOUR_IST = 21   # 9 PM IST = hour 21 in IST


def _ist_now() -> datetime:
    """Return current time as naive IST datetime (UTC+5:30)."""
    from datetime import timezone, timedelta
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).replace(tzinfo=None)


def _missed_photo_check() -> None:
    """Alert owner for any worker on shift with no photo in >70 minutes."""
    from database import SessionLocal
    from sqlalchemy import select
    from models import User, Shift, Photo
    from util import shift_hours, is_stale
    import telegram_bot as tb

    try:
        with SessionLocal() as db:
            workers = db.scalars(
                select(User).where(User.role == "worker", User.active)
            ).all()
            for w in workers:
                shift = db.scalar(
                    select(Shift).where(Shift.user_id == w.id, Shift.clock_out.is_(None))
                )
                if not shift or is_stale(shift):
                    continue
                last = db.scalar(
                    select(Photo)
                    .where(
                        Photo.user_id == w.id,
                        Photo.kind.in_(("clockin", "hourly")),
                        Photo.verified.is_not(False),
                        Photo.taken_at >= shift.clock_in,
                    )
                    .order_by(Photo.taken_at.desc())
                    .limit(1)
                )
                mins = int(
                    (datetime.now() - (last.taken_at if last else shift.clock_in)).total_seconds() // 60
                )
                if mins >= 70:
                    tb.alert_missed_photo(w.name, mins)
    except Exception as e:
        logger.warning("Missed-photo check error: %s", e)


def _run(stop_event: threading.Event) -> None:
    import telegram_bot as tb

    offset: int | None = None
    last_check = time_mod.monotonic()
    last_summary_date: date | None = None

    logger.info("Bot runner started")

    while not stop_event.is_set():
        # ---- Telegram command polling ----
        try:
            updates = tb.get_updates(offset)
            for upd in updates:
                offset = upd["update_id"] + 1
                msg = upd.get("message", {})
                text = msg.get("text", "")
                chat_id = str(msg.get("chat", {}).get("id", ""))
                _handle_message(text, chat_id)
        except Exception:
            logger.warning("Telegram poll failed")

        # ---- Missed photo check every 5 min ----
        now_mono = time_mod.monotonic()
        if now_mono - last_check >= _CHECK_INTERVAL:
            _missed_photo_check()
            last_check = now_mono

        # ---- Daily summary at 21:00 IST ----
        try:
            ist = _ist_now()
            today = ist.date()
            if ist.hour == _SUMMARY_HOUR_IST and last_summary_date != today:
                last_summary_date = today
                from database import SessionLocal
                import telegram_bot as tb2
                with SessionLocal() as db:
                    tb2.send_daily_summary(db)
        except Exception as e:
            logger.warning("Daily summary error: %s", e)

        stop_event.wait(_POLL_INTERVAL)

    logger.info("Bot runner stopped")


def _handle_message(text: str, chat_id: str) -> None:
    """Remain silent to strangers, including before pairing. Persist in Supabase."""
    import os
    import hmac
    import telegram_bot as tb
    from database import SessionLocal
    from models import Setting

    if not text.strip() or not chat_id:
        return
    owner = tb._owner_chat_id()
    if owner:
        if chat_id == owner and text.startswith("/"):
            tb.handle_command(text, chat_id)
        return
    parts = text.strip().split(maxsplit=1)
    code = os.getenv("TELEGRAM_SETUP_CODE", "").strip()
    if (not code or len(parts) != 2 or parts[0].lower().split("@", 1)[0] != "/start"
            or not hmac.compare_digest(parts[1].strip(), code)):
        return
    with SessionLocal() as db:
        if db.get(Setting, "owner_chat_id"):
            return
        db.add(Setting(key="owner_chat_id", value=chat_id))
        db.commit()
    tb.send_message("✅ Bot connected. Only this chat can use it.\n/today\n/workers\n/cash", chat_id)
    logger.info("Owner chat connected")


# Public API

_stop_event: threading.Event | None = None
_thread: threading.Thread | None = None


def start() -> None:
    global _stop_event, _thread
    import os
    if os.getenv("CHAI_BOT_ENABLED") == "0" or not os.getenv("TELEGRAM_BOT_TOKEN", "").strip():
        logger.info("TELEGRAM_BOT_TOKEN not set — bot runner disabled")
        return
    _stop_event = threading.Event()
    _thread = threading.Thread(target=_run, args=(_stop_event,), daemon=True, name="bot-runner")
    _thread.start()


def stop() -> None:
    if _stop_event:
        _stop_event.set()
