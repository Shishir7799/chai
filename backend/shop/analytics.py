from collections import defaultdict
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from auth import current_user, owner_only
from database import get_db
from models import Expense, MenuItem, Photo, Sale, Setting, Shift, User
from util import is_stale, shift_hours

router = APIRouter()
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def hlabel(h: int) -> str:
    return f"{(h % 12) or 12}{'am' if h < 12 else 'pm'}"


def pct(cur: float, prev: float):
    return None if not prev else round((cur - prev) / prev * 100, 1)


class ExpenseIn(BaseModel):
    category: str = Field(min_length=1, max_length=40)
    amount: float = Field(gt=0)
    note: str | None = Field(default=None, max_length=200)


@router.post("/expenses")
def add_expense(body: ExpenseIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    e = Expense(category=body.category.strip(), amount=body.amount, note=body.note, created_by=user.id)
    db.add(e)
    db.commit()
    return {"id": e.id, "category": e.category, "amount": e.amount}


@router.get("/expenses", dependencies=[Depends(owner_only)])
def list_expenses(days: int = Query(7, ge=1, le=366), db: Session = Depends(get_db)):
    start = datetime.combine(date.today() - timedelta(days=days - 1), time.min)
    rows = db.execute(select(Expense, User.name).join(User, Expense.created_by == User.id)
                      .where(Expense.created_at >= start).order_by(Expense.created_at.desc())).all()
    return [{"id": e.id, "category": e.category, "amount": e.amount, "note": e.note, "by": n,
             "at": e.created_at.isoformat(timespec="seconds")} for e, n in rows]


def load(db: Session, start: datetime, end: datetime):
    rows = db.execute(select(Sale, MenuItem.name, User.name).join(MenuItem, Sale.item_id == MenuItem.id)
                      .join(User, Sale.user_id == User.id).where(Sale.sold_at >= start, Sale.sold_at < end)).all()
    exp = db.scalars(select(Expense).where(Expense.created_at >= start, Expense.created_at < end)).all()
    shifts = db.execute(select(Shift, User).join(User, Shift.user_id == User.id)
                        .where(Shift.clock_in >= start, Shift.clock_in < end)).all()
    return rows, exp, shifts


def totals(rows, exp, shifts):
    sales = sum(s.amount for s, _, _ in rows)
    expenses = sum(e.amount for e in exp)
    salary = sum(shift_hours(sh) * u.hourly_rate for sh, u in shifts)
    return {"sales": round(sales, 2), "qty": sum(s.qty for s, _, _ in rows), "expenses": round(expenses, 2),
            "salary": round(salary, 2), "profit": round(sales - expenses - salary, 2)}


@router.get("/analytics/overview", dependencies=[Depends(owner_only)])
def overview(days: int = Query(7, ge=1, le=90), db: Session = Depends(get_db)):
    today = date.today()
    start = datetime.combine(today - timedelta(days=days - 1), time.min)
    end = datetime.combine(today + timedelta(days=1), time.min)
    rows, exp, shifts = load(db, start, end)
    prows, pexp, pshifts = load(db, start - timedelta(days=days), start)
    cur, prev = totals(rows, exp, shifts), totals(prows, pexp, pshifts)

    day_list = [today - timedelta(days=days - 1 - i) for i in range(days)]
    daily = {d: {"sales": 0.0, "qty": 0, "expenses": 0.0, "salary": 0.0} for d in day_list}
    by_hour = defaultdict(lambda: {"qty": 0, "amount": 0.0})
    by_item = defaultdict(lambda: {"qty": 0, "amount": 0.0})
    by_worker = defaultdict(lambda: {"hours": 0.0, "qty": 0, "amount": 0.0})
    pay = {"cash": 0.0, "upi": 0.0}
    for s, item, worker in rows:
        d = daily[s.sold_at.date()]
        d["sales"] += s.amount
        d["qty"] += s.qty
        h = by_hour[s.sold_at.hour]
        h["qty"] += s.qty
        h["amount"] += s.amount
        by_item[item]["qty"] += s.qty
        by_item[item]["amount"] += s.amount
        by_worker[worker]["qty"] += s.qty
        by_worker[worker]["amount"] += s.amount
        pay["upi" if s.payment_mode == "upi" else "cash"] += s.amount
    for e in exp:
        daily[e.created_at.date()]["expenses"] += e.amount
    for sh, u in shifts:
        hrs = shift_hours(sh)
        daily[sh.clock_in.date()]["salary"] += hrs * u.hourly_rate
        by_worker[u.name]["hours"] += hrs

    daily_out = [{"date": d.isoformat(), "sales": round(v["sales"], 2), "qty": v["qty"],
                  "expenses": round(v["expenses"], 2), "salary": round(v["salary"], 2),
                  "profit": round(v["sales"] - v["expenses"] - v["salary"], 2)} for d, v in daily.items()]
    occurrences = defaultdict(int)
    wd_total = defaultdict(float)
    for d, v in daily.items():
        occurrences[d.weekday()] += 1
        wd_total[d.weekday()] += v["sales"]
    weekday_out = [{"day": WEEKDAYS[i], "avg_sales": round(wd_total[i] / occurrences[i], 2), "total": round(wd_total[i], 2)}
                   for i in range(7) if occurrences[i]]
    hour_out = [{"hour": h, "label": hlabel(h), "qty": v["qty"], "amount": round(v["amount"], 2)}
                for h, v in sorted(by_hour.items())]
    item_out = sorted(({"item": k, "qty": v["qty"], "amount": round(v["amount"], 2)} for k, v in by_item.items()),
                      key=lambda x: -x["qty"])
    worker_out = sorted(({"worker": k, "hours": round(v["hours"], 2), "qty": v["qty"], "amount": round(v["amount"], 2),
                          "sales_per_hour": round(v["amount"] / v["hours"], 2) if v["hours"] >= 0.25 else None,
                          "items_per_hour": round(v["qty"] / v["hours"], 1) if v["hours"] >= 0.25 else None}
                         for k, v in by_worker.items()), key=lambda x: -x["amount"])

    sold_days = [x for x in daily_out if x["sales"] > 0]
    best = max(sold_days, key=lambda x: x["sales"]) if sold_days else None
    worst = min(sold_days, key=lambda x: x["sales"]) if len(sold_days) > 1 else None

    tips = []
    if cur["qty"] == 0:
        tips.append("No sales in this period yet.")
    else:
        top_h = max(hour_out, key=lambda x: x["qty"])
        tips.append(f"Busiest hour is {top_h['label']}, with {top_h['qty'] / cur['qty'] * 100:.0f}% of all items sold. Keep full staff then.")
        if days >= 7 and len(weekday_out) > 1:
            bw = max(weekday_out, key=lambda x: x["avg_sales"])
            tips.append(f"{bw['day']} is your best weekday, averaging ₹{bw['avg_sales']:.0f} in sales.")
        tips.append(f"Top seller: {item_out[0]['item']} ({item_out[0]['qty']} sold).")
        ch = pct(cur["sales"], prev["sales"])
        if ch is not None:
            tips.append(f"Sales are {'up' if ch >= 0 else 'down'} {abs(ch):.0f}% compared with the previous {days} day(s).")
        total_pay = pay["cash"] + pay["upi"]
        if total_pay:
            tips.append(f"UPI is {pay['upi'] / total_pay * 100:.0f}% of sales, cash is {pay['cash'] / total_pay * 100:.0f}%.")
        if cur["sales"]:
            tips.append(f"Profit margin is {cur['profit'] / cur['sales'] * 100:.0f}% after expenses and salaries.")
        ranked = [w for w in worker_out if w["sales_per_hour"] is not None]
        if len(ranked) > 1:
            lead = max(ranked, key=lambda w: w["sales_per_hour"])
            tips.append(f"{lead['worker']} sells the most per hour worked (₹{lead['sales_per_hour']:.0f}/h).")

    return {"days": days, "totals": cur, "previous": prev,
            "change": {"sales": pct(cur["sales"], prev["sales"]), "profit": pct(cur["profit"], prev["profit"]),
                       "qty": pct(cur["qty"], prev["qty"])},
            "daily": daily_out, "by_hour": hour_out, "by_weekday": weekday_out, "by_item": item_out,
            "by_worker": worker_out, "payments": {k: round(v, 2) for k, v in pay.items()},
            "best_day": best, "worst_day": worst, "insights": tips}


@router.get("/analytics/home", dependencies=[Depends(owner_only)])
def home_stats(db: Session = Depends(get_db)):
    """Everything the owner Home tab shows, in a fixed number of queries (no per-worker loops)."""
    now = datetime.now()
    today = now.date()
    day0 = datetime.combine(today, time.min)
    rows = db.execute(select(Sale, MenuItem.name, User.name).join(MenuItem, Sale.item_id == MenuItem.id)
                      .join(User, Sale.user_id == User.id).where(Sale.sold_at >= day0)
                      .order_by(Sale.sold_at.desc())).all()
    expenses = db.scalars(select(Expense).where(Expense.created_at >= day0)).all()
    workers = db.scalars(select(User).where(User.role == "worker", User.active)).all()
    open_shifts = {s.user_id: s for s in db.scalars(select(Shift).where(Shift.clock_out.is_(None)))}
    shifts_today = db.scalars(select(Shift).where(Shift.clock_in >= day0)).all()
    photos = db.scalars(select(Photo).where(Photo.taken_at >= day0).order_by(Photo.taken_at.desc(), Photo.id.desc())).all()
    target_s = db.get(Setting, "daily_target")
    hist = db.execute(select(Sale.sold_at, Sale.amount)
                      .where(Sale.sold_at >= day0 - timedelta(days=28), Sale.sold_at < day0)).all()

    # --- today's money ---
    total = sum(s.amount for s, _, _ in rows)
    qty = sum(s.qty for s, _, _ in rows)
    cash = sum(s.amount for s, _, _ in rows if s.payment_mode == "cash")
    upi = sum(s.amount for s, _, _ in rows if s.payment_mode == "upi")
    spent = sum(e.amount for e in expenses)
    rate = {w.id: w.hourly_rate for w in workers}
    salary = sum(shift_hours(sh) * rate.get(sh.user_id, 0) for sh in shifts_today)
    by_item, by_user = defaultdict(int), defaultdict(lambda: [0.0, 0])
    for s, item, _ in rows:
        by_item[item] += s.qty
        by_user[s.user_id][0] += s.amount
        by_user[s.user_id][1] += s.qty

    # --- pace: today vs a usual same weekday (average of the last 4) ---
    same = defaultdict(lambda: [0.0] * 24)
    for ts, amt in hist:
        if ts.weekday() == today.weekday():
            same[ts.date()][ts.hour] += amt
    typ_hour = [sum(v[h] for v in same.values()) / len(same) if same else 0.0 for h in range(24)]
    typ_cum, run = [], 0.0
    for h in range(24):
        run += typ_hour[h]
        typ_cum.append(round(run, 2))
    today_hour = [0.0] * 24
    for s, _, _ in rows:
        today_hour[s.sold_at.hour] += s.amount
    tod_cum, run = [], 0.0
    for h in range(24):
        run += today_hour[h]
        tod_cum.append(round(run, 2))
    prev_cum = typ_cum[now.hour - 1] if now.hour else 0.0
    typical_now = prev_cum + typ_hour[now.hour] * (now.minute / 60)
    pace = [{"hour": h, "today": tod_cum[h] if h <= now.hour else None, "typical": typ_cum[h]} for h in range(24)]
    last_week = sum(amt for ts, amt in hist if ts.date() == today - timedelta(days=7))
    ahead = round(total - typical_now, 2) if same else None

    # --- team cards + alerts ---
    pics = defaultdict(list)
    for p in photos:
        if p.kind in ("clockin", "hourly"):
            pics[p.user_id].append(p)
    cards, alerts = [], []
    for w in workers:
        sh = open_shifts.get(w.id)
        on = bool(sh) and not is_stale(sh)
        mine = pics.get(w.id, [])
        last = mine[0] if mine else None
        ok = [p for p in mine if p.verified is not False and (not sh or p.taken_at >= sh.clock_in - timedelta(minutes=10))]
        ref = ok[0].taken_at if ok else (sh.clock_in if sh else None)
        mins = int((now - ref).total_seconds() // 60) if (on and ref) else None
        status = "off"
        if on:
            status = "ok"
            if last and sh and last.taken_at >= sh.clock_in - timedelta(minutes=10) and last.status == "outside":
                status = "outside"
            elif mins is not None and mins >= 70:
                status = "late"
            elif (last and last.status == "unsure" and sh and last.taken_at >= sh.clock_in) or (mins is not None and mins >= 55):
                status = "watch"
        if status == "late":
            alerts.append({"type": "missed_photo", "worker": w.name, "minutes_ago": mins})
        amt, q = by_user.get(w.id, (0.0, 0))
        cards.append({"id": w.id, "name": w.name, "on_shift": on, "status": status, "minutes_since_photo": mins,
                      "hours": round(sum(shift_hours(x) for x in shifts_today if x.user_id == w.id), 1),
                      "sales": round(amt, 2), "qty": q,
                      "last_photo": None if not last else {
                          "id": last.id, "taken_at": last.taken_at.isoformat(timespec="seconds"),
                          "status": last.status, "verified": last.verified,
                          "distance_m": round(last.distance_m) if last.distance_m is not None else None}})
    names = {w.id: w.name for w in workers}
    for p in [p for p in photos if p.status in ("unsure", "outside")][:5]:
        alerts.append({"type": "flagged_photo", "worker": names.get(p.user_id, "Worker"), "status": p.status,
                       "distance_m": round(p.distance_m) if p.distance_m is not None else None, "photo_id": p.id,
                       "at": p.taken_at.isoformat(timespec="seconds")})

    # --- one-line story ---
    weekday = today.strftime("%A")
    best = max(by_item, key=by_item.get) if by_item else None
    on_now = [c for c in cards if c["on_shift"]]
    if not rows:
        story = "No sales yet today." + (f" {len(on_now)} on shift." if on_now else " Nobody is on shift yet.")
    else:
        if ahead is None:
            story = f"{inr_(total)} in sales so far."
        elif abs(ahead) < max(20, 0.03 * typical_now):
            story = f"Right on pace with a usual {weekday}."
        elif ahead > 0:
            story = f"You are {inr_(ahead)} ahead of a usual {weekday} by now."
        else:
            story = f"You are {inr_(-ahead)} behind a usual {weekday} by now."
        sellers = sorted(((v[0], n) for n, v in ((names.get(uid, "Worker"), v) for uid, v in by_user.items())), reverse=True)
        if len(sellers) > 1:
            story += f" {sellers[0][1]} is leading with {inr_(sellers[0][0])}."
        elif best:
            story += f" {best} is the top seller."

    return {
        "now_hour": now.hour, "weekday": weekday, "server_time": now.isoformat(timespec="seconds"),
        "total_sales": round(total, 2), "total_qty": qty, "orders": len(rows),
        "cash_sales": round(cash, 2), "upi_sales": round(upi, 2), "cash_drawer": round(cash - spent, 2),
        "total_expenses": round(spent, 2), "salary_today": round(salary, 2),
        "profit_today": round(total - spent - salary, 2),
        "daily_target": float(target_s.value) if target_s else 5000,
        "last_week_same_day": round(last_week, 2), "typical_now": round(typical_now, 2),
        "typical_day_total": typ_cum[23], "ahead": ahead, "pace": pace, "headline": story,
        "best_seller": best, "workers": cards, "alerts": alerts,
        "on_shift": [{"name": c["name"], "hours": c["hours"]} for c in on_now],
        "last5_sales": [{"item": i, "worker": w, "amount": s.amount, "qty": s.qty, "payment_mode": s.payment_mode,
                         "sold_at": s.sold_at.isoformat(timespec="seconds")} for s, i, w in rows[:5]],
    }


def inr_(n: float) -> str:
    return f"₹{n:,.0f}"
