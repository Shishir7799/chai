"""
Telegram and scheduled-work helpers.

- `run_tick()` is called by the external scheduler: it alerts about missed
  hourly photos (at most once/hour/worker) and sends the 21:00 IST summary
  (at most once/day). Dedupe lives in the `settings` table and is written only
  after Telegram confirms delivery, so a failed send is retried on the next
  tick instead of being silently skipped.
- The legacy 3-second command poller is opt-in (`CHAI_TELEGRAM_POLLING=1`) and
  disabled whenever a webhook secret is configured.
"""
import logging
import threading
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

_POLL_INTERVAL = 3       # seconds between Telegram getUpdates calls
_SUMMARY_HOUR_IST = 21   # 9 PM IST = hour 21 in IST
_MISSED_PHOTO_MINUTES = 70
_MISSED_ALERT_COOLDOWN = timedelta(minutes=60)


def _claim(db, key: str, value: str) -> bool:
    """Record a delivery marker. False means a concurrent insert won the race."""
    from sqlalchemy.exc import IntegrityError
    from models import Setting

    try:
        row = db.get(Setting, key)
        if row:
            row.value = value
        else:
            db.add(Setting(key=key, value=value))
        db.commit()
        return True
    except IntegrityError:
        db.rollback()
        return False


def _missed_photo_check(db, now: datetime) -> int:
    """Alert for any active worker on shift with no photo in >=70 minutes."""
    from sqlalchemy import select
    from models import User, Shift, Photo, Setting
    from util import is_stale
    import telegram_bot as tb

    alerts = 0
    workers = db.scalars(select(User).where(User.role == "worker", User.active)).all()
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
            (now - (last.taken_at if last else shift.clock_in)).total_seconds() // 60
        )
        if mins < _MISSED_PHOTO_MINUTES:
            continue
        key = f"missalert:{w.id}"
        row = db.get(Setting, key)
        if row:
            try:
                previous = datetime.fromisoformat(row.value)
            except ValueError:
                previous = None
            if previous and now - previous < _MISSED_ALERT_COOLDOWN:
                continue
        try:
            delivered = tb.alert_missed_photo(w.name, mins)
        except Exception:
            logger.warning("Missed-photo alert failed")
            delivered = False
        if not delivered:
            continue
        # Persist only after delivery; an undelivered alert retries next tick.
        _claim(db, key, now.isoformat(timespec="seconds"))
        alerts += 1
    return alerts


def _daily_summary(db, now: datetime) -> bool:
    """Send the end-of-day summary once per IST date, after 21:00."""
    from models import Setting
    import telegram_bot as tb

    today = now.date().isoformat()
    row = db.get(Setting, "last_summary_date")
    if row and row.value == today:
        return False
    try:
        delivered = tb.send_daily_summary(db)
    except Exception:
        logger.warning("Daily summary failed")
        delivered = False
    if not delivered:
        return False
    _claim(db, "last_summary_date", today)
    return True


def run_tick(now: datetime | None = None) -> dict:
    """Scheduled work; at-least-once delivery, idempotent markers in `settings`."""
    from database import SessionLocal

    now = now or datetime.now()
    with SessionLocal() as db:
        alerts = _missed_photo_check(db, now)
        summary = _daily_summary(db, now) if now.hour >= _SUMMARY_HOUR_IST else False
        try:
            import owner_reminders
            owner_reminders.run(db, now)
        except Exception:
            db.rollback()
            logger.warning("Owner reminder check failed")
    return {"missed_alerts": alerts, "summary_sent": summary}


def _run(stop_event: threading.Event) -> None:
    import telegram_bot as tb

    offset: int | None = None

    logger.info("Bot command poller started")

    while not stop_event.is_set():
        # Scheduled alerts/summary are driven by /internal/tick, not this thread.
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

        stop_event.wait(_POLL_INTERVAL)

    logger.info("Bot command poller stopped")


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
    if os.getenv("CHAI_TELEGRAM_POLLING") != "1":
        return
    if os.getenv("CHAI_BOT_ENABLED") == "0" or not os.getenv("TELEGRAM_BOT_TOKEN", "").strip():
        logger.info("TELEGRAM_BOT_TOKEN not set — bot runner disabled")
        return
    if os.getenv("TELEGRAM_WEBHOOK_SECRET", "").strip():
        logger.info("Webhook configured — polling runner disabled")
        return
    _stop_event = threading.Event()
    _thread = threading.Thread(target=_run, args=(_stop_event,), daemon=True, name="bot-runner")
    _thread.start()


def stop() -> None:
    if _stop_event:
        _stop_event.set()
