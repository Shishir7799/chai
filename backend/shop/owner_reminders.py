"""Opt-in owner reminders driven by the existing IST tick. No schema changes."""
import os
import re
from datetime import datetime

SLOTS = {
    "open": "Check milk, tea, sugar and cups. Count opening cash and confirm the first shift.",
    "mid": "Review the counter and restock for the next rush.",
    "close": "Sync sales on all phones. Record supplier bills, count cash and check clock-outs.",
}
HELP = ("Owner reminders · IST\n/remind open 07:00\n/remind mid 14:00\n"
        "/remind close 20:30\n/remind mid off\n/reminders · schedule\n"
        "/goal · today's progress\nEach slot runs once per day. Existing photo alerts and summary are separate.")


def progress(db):
    from analytics import home_stats
    d = home_stats(db)
    sales, target = d["total_sales"], d["daily_target"]
    gap = target - sales
    goal = ("No target set" if target <= 0 else
            f"₹{gap:,.2f} left to target" if gap > 0 else f"Target reached · ₹{-gap:,.2f} above")
    return (f"Sales ₹{sales:,.2f} · {goal}\nCash sales ₹{d['cash_sales']:,.2f} · "
            f"UPI ₹{d['upi_sales']:,.2f}\nProfit ₹{d['profit_today']:,.2f}")


def schedule(db, slot):
    from models import Setting
    row = db.get(Setting, "chai.remind." + slot)
    return row.value if row else "off"


def command(db, text):
    from bot_runner import _claim
    parts = text.lower().split()
    cmd = parts[0].split("@")[0]
    if cmd == "/goal":
        return progress(db)
    if cmd == "/reminders":
        return "\n".join(f"{slot}: {schedule(db, slot)}" for slot in SLOTS) + "\n\n" + HELP
    if cmd != "/remind":
        return None
    if len(parts) != 3 or parts[1] not in SLOTS or not re.fullmatch(r"off|(?:[01]\d|2[0-3]):[0-5]\d", parts[2]):
        return HELP
    slot, value = parts[1:]
    if not _claim(db, "chai.remind." + slot, value):
        return "Could not save. Check /reminders and retry."
    return f"{slot.capitalize()} reminder: {value}" + (" IST" if value != "off" else "")


def run(db, now: datetime):
    import telegram_bot as tb
    from bot_runner import _claim
    from models import Setting
    if os.getenv("CHAI_BOT_ENABLED") == "0" or not tb._enabled():
        return 0
    owner = tb._owner_chat_id()
    if not owner:
        return 0
    sent = 0
    for slot, prompt in SLOTS.items():
        value = schedule(db, slot)
        if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value or ""):
            continue
        h, m = map(int, value.split(":"))
        if not 0 <= (now.hour-h)*60 + now.minute-m < 30:
            continue
        key = "chai.sent." + slot
        date = now.date().isoformat()
        # Serialize concurrent ticks on PostgreSQL. A failed delivery stays eligible.
        if db.get_bind().dialect.name == "postgresql":
            from sqlalchemy import text
            if not db.scalar(text("SELECT pg_try_advisory_xact_lock(hashtext(:name))"), {"name": key}):
                continue
        prior = db.get(Setting, key, populate_existing=True)
        if prior and prior.value == date:
            continue
        message = f"<b>{slot.capitalize()} · {value} IST</b>\n{prompt}"
        if slot != "open":
            message += "\n\n" + progress(db)
        if tb.send_message(message, owner) and _claim(db, key, date):
            sent += 1
    return sent
