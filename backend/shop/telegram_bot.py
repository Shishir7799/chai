"""
Telegram bot helpers for the Chai Shop app.
If TELEGRAM_BOT_TOKEN is not set, every function silently does nothing.
Sending helpers return False when nothing was delivered.
"""
import os
import logging

logger = logging.getLogger(__name__)

_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
_BASE = f"https://api.telegram.org/bot{_TOKEN}"


def _owner_chat_id() -> str | None:
    env = os.getenv("TELEGRAM_OWNER_CHAT_ID", "").strip()
    if env:
        return env
    try:  # saved by /start <setup code>
        from database import SessionLocal
        from models import Setting
        with SessionLocal() as db:
            s = db.get(Setting, "owner_chat_id")
            return s.value if s else None
    except Exception:
        return None


def _enabled() -> bool:
    return bool(_TOKEN)


# ---------- Low-level API calls (sync, uses httpx) ----------

def _post(method: str, **kwargs) -> dict | None:
    if not _enabled():
        return None
    try:
        import httpx
        r = httpx.post(f"{_BASE}/{method}", timeout=10, **kwargs)
        return r.json()
    except Exception:
        # HTTP exceptions may include the bot token in their request URL.
        logger.warning("Telegram %s request failed", method)
        return None


def send_message(text: str, chat_id: str | None = None) -> bool:
    cid = chat_id or _owner_chat_id()
    if not cid:
        return False
    result = _post("sendMessage", json={"chat_id": cid, "text": text, "parse_mode": "HTML"})
    return bool(result and result.get("ok"))


def send_photo(data: bytes, caption: str, chat_id: str | None = None) -> None:
    cid = chat_id or _owner_chat_id()
    if not cid:
        return
    try:
        import httpx
        png = data.startswith(b"\x89PNG\r\n\x1a\n")
        httpx.post(
            f"{_BASE}/sendPhoto",
            data={"chat_id": cid, "caption": caption, "parse_mode": "HTML"},
            files={"photo": ("photo.png" if png else "photo.jpg", data,
                             "image/png" if png else "image/jpeg")},
            timeout=20,
        )
    except Exception:
        logger.warning("Telegram sendPhoto request failed")


# ---------- Get updates (for command polling) ----------

def get_updates(offset: int | None = None) -> list[dict]:
    if not _enabled():
        return []
    params: dict = {"timeout": 2, "allowed_updates": ["message"]}
    if offset is not None:
        params["offset"] = offset
    result = _post("getUpdates", params=params)
    if result and result.get("ok"):
        return result.get("result", [])
    return []


# ---------- Command handler ----------

def handle_command(text: str, chat_id: str) -> None:
    """Respond to owner commands sent to the bot."""
    from database import SessionLocal
    from sqlalchemy import select, func
    from models import Sale, Shift, User, Expense, Setting
    from datetime import date, datetime, time, timedelta
    from util import shift_hours

    cmd = text.strip().split()[0].lower().lstrip("/")

    with SessionLocal() as db:
        today_start = datetime.combine(date.today(), time.min)

        if cmd.split("@")[0] in ("remind", "reminders", "goal"):
            if chat_id != _owner_chat_id():
                return
            import owner_reminders
            reply = owner_reminders.command(db, text)
            if reply:
                send_message(reply, chat_id)
            return
        if cmd == "today":
            rows = db.execute(
                select(func.sum(Sale.amount), func.count(Sale.id),
                       func.sum(Sale.amount).filter(Sale.payment_mode == "cash"),
                       func.sum(Sale.amount).filter(Sale.payment_mode == "upi"))
                .where(Sale.sold_at >= today_start)
            ).one()
            total = rows[0] or 0
            count = rows[1] or 0
            cash = rows[2] or 0
            upi = rows[3] or 0
            target_s = db.get(Setting, "daily_target")
            target = float(target_s.value) if target_s else 5000
            pct = int(total / target * 100) if target else 0
            bar = "█" * (pct // 10) + "░" * (10 - pct // 10)
            send_message(
                f"📊 <b>Today's Sales</b>\n"
                f"₹{total:,.0f} of ₹{target:,.0f} target ({pct}%)\n"
                f"{bar}\n"
                f"Cash: ₹{cash:,.0f} | UPI: ₹{upi:,.0f}\n"
                f"{count} items sold",
                chat_id,
            )

        elif cmd == "workers":
            workers = db.scalars(select(User).where(User.role == "worker", User.active)).all()
            on, off = [], []
            for w in workers:
                shift = db.scalar(
                    select(Shift).where(Shift.user_id == w.id, Shift.clock_out.is_(None))
                )
                if shift:
                    hrs = shift_hours(shift)
                    on.append(f"🟢 {w.name} ({hrs:.1f}h)")
                else:
                    off.append(f"⚫ {w.name}")
            lines = ["👥 <b>Workers</b>"]
            if on:
                lines += on
            if off:
                lines += off
            if not workers:
                lines.append("No workers added yet.")
            send_message("\n".join(lines), chat_id)

        elif cmd == "cash":
            cash_sales = db.scalar(
                select(func.sum(Sale.amount))
                .where(Sale.sold_at >= today_start, Sale.payment_mode == "cash")
            ) or 0
            cash_expenses = db.scalar(
                select(func.sum(Expense.amount))
                .where(Expense.created_at >= today_start)
            ) or 0
            drawer = cash_sales - cash_expenses
            send_message(
                f"💵 <b>Cash Drawer</b>\n"
                f"Cash sales: ₹{cash_sales:,.0f}\n"
                f"Cash expenses: ₹{cash_expenses:,.0f}\n"
                f"Expected in drawer: ₹{drawer:,.0f}",
                chat_id,
            )

        else:
            send_message(
                "Commands:\n/today — sales so far\n/workers — who's on shift\n/cash — expected cash in drawer\n/goal - sales target\n/reminders - daily schedule",
                chat_id,
            )


# ---------- Alerts ----------

def alert_photo_flagged(worker_name: str, kind: str, distance_m: float | None,
                        status: str, data: bytes | None) -> None:
    if not _owner_chat_id():
        return
    kind_label = "clock-in" if kind == "clockin" else "hourly"
    dist_str = f"{distance_m:.0f}m from shop" if distance_m is not None else "location unknown"
    emoji = "⚠️" if status == "unsure" else "🔴"
    caption = f"{emoji} <b>{worker_name}</b> — {kind_label} photo flagged\n{dist_str}"
    if data:
        send_photo(data, caption)
    else:
        send_message(caption)


def alert_clockin(worker_name: str, time_str: str) -> None:
    send_message(f"🟢 <b>{worker_name}</b> clocked in at {time_str}")


def alert_missed_photo(worker_name: str, minutes_since: int) -> bool:
    return send_message(f"🔴 <b>{worker_name}</b>: no shop photo for {minutes_since} min")


def send_daily_summary(db) -> bool:
    from sqlalchemy import select, func
    from models import Sale, Shift, User, Expense, Setting
    from datetime import date, datetime, time
    from util import shift_hours

    today_start = datetime.combine(date.today(), time.min)
    rows = db.execute(
        select(func.sum(Sale.amount), func.count(Sale.id),
               func.sum(Sale.amount).filter(Sale.payment_mode == "cash"),
               func.sum(Sale.amount).filter(Sale.payment_mode == "upi"))
        .where(Sale.sold_at >= today_start)
    ).one()
    total = rows[0] or 0
    count = rows[1] or 0
    cash = rows[2] or 0
    upi = rows[3] or 0

    expenses = db.scalar(
        select(func.sum(Expense.amount)).where(Expense.created_at >= today_start)
    ) or 0

    workers = db.scalars(select(User).where(User.role == "worker", User.active)).all()
    salary = 0.0
    worker_lines = []
    for w in workers:
        shifts = db.scalars(
            select(Shift).where(Shift.user_id == w.id, Shift.clock_in >= today_start)
        ).all()
        hrs = sum(shift_hours(s) for s in shifts)
        earned = hrs * w.hourly_rate
        salary += earned
        if hrs > 0:
            worker_lines.append(f"  {w.name}: {hrs:.1f}h → ₹{earned:.0f}")

    profit = total - expenses - salary
    target_s = db.get(Setting, "daily_target")
    target = float(target_s.value) if target_s else 5000
    pct = int(total / target * 100) if target else 0

    lines = [
        f"🌙 <b>Daily Summary — {date.today().strftime('%d %b %Y')}</b>",
        f"Sales: ₹{total:,.0f} ({pct}% of ₹{target:,.0f} target)",
        f"Items sold: {count}",
        f"Cash: ₹{cash:,.0f} | UPI: ₹{upi:,.0f}",
        f"Expenses: ₹{expenses:,.0f} | Salaries: ₹{salary:,.0f}",
        f"Profit: ₹{profit:,.0f}",
    ]
    if worker_lines:
        lines.append("Workers:")
        lines += worker_lines

    return send_message("\n".join(lines))
