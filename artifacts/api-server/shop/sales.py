from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import current_user, owner_only
from database import get_db
from models import MenuItem, Sale, Shift, User

router = APIRouter()


class MenuIn(BaseModel):
    name: str
    price: float = Field(gt=0)


class MenuUpdate(BaseModel):
    name: str | None = None
    price: float | None = Field(default=None, gt=0)
    active: bool | None = None


class SaleIn(BaseModel):
    item_id: int
    qty: int = Field(default=1, ge=1, le=100)
    payment_mode: Literal["cash", "upi"] = "cash"
    client_id: str | None = Field(default=None, max_length=40)
    sold_at: datetime | None = None  # when the phone really sold it (offline sync)


def day_range(day: date | None):
    start = datetime.combine(day or date.today(), time.min)
    return start, start + timedelta(days=1)


def menu_out(m: MenuItem):
    return {"id": m.id, "name": m.name, "price": m.price, "active": m.active}


# ---------- Menu ----------
@router.post("/menu", dependencies=[Depends(owner_only)])
def add_menu_item(body: MenuIn, db: Session = Depends(get_db)):
    if db.scalar(select(MenuItem).where(MenuItem.name == body.name)):
        raise HTTPException(400, "Item already exists")
    m = MenuItem(name=body.name, price=body.price)
    db.add(m)
    db.commit()
    return menu_out(m)


@router.get("/menu")
def list_menu(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [menu_out(m) for m in db.scalars(select(MenuItem).where(MenuItem.active))]


@router.patch("/menu/{item_id}", dependencies=[Depends(owner_only)])
def update_menu_item(item_id: int, body: MenuUpdate, db: Session = Depends(get_db)):
    m = db.get(MenuItem, item_id)
    if not m:
        raise HTTPException(404, "Item not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    db.commit()
    return menu_out(m)


# ---------- Sales entry ----------
def _clean_ts(ts: datetime | None) -> datetime | None:
    """Phone-supplied sale time -> server-local naive time, only if it is sensible."""
    if ts is None:
        return None
    if ts.tzinfo is not None:
        ts = ts.astimezone().replace(tzinfo=None)
    now = datetime.now()
    if ts > now + timedelta(minutes=5) or now - ts > timedelta(hours=48):
        return None
    return min(ts, now)


def _covering_shift(shifts, ts: datetime):
    for sh in shifts:
        end = sh.clock_out or datetime.now()
        if sh.clock_in - timedelta(minutes=2) <= ts <= end + timedelta(minutes=2):
            return sh
    return None


def _sale_out(s: Sale, item_name: str) -> dict:
    return {"id": s.id, "item": item_name, "qty": s.qty, "amount": s.amount, "payment_mode": s.payment_mode}


def _save_sales(db: Session, user: User, items: list[SaleIn]) -> list[dict]:
    """One code path for live taps and offline sync. Safe to retry: a client_id is only ever stored once."""
    ids = [i.client_id for i in items if i.client_id]
    seen = {s.client_id: s for s in db.scalars(select(Sale).where(Sale.client_id.in_(ids)))} if ids else {}
    menu = {m.id: m for m in db.scalars(select(MenuItem).where(MenuItem.id.in_({i.item_id for i in items})))}
    since = datetime.now() - timedelta(hours=72)
    shifts = db.scalars(select(Shift).where(Shift.user_id == user.id, Shift.clock_in >= since)
                        .order_by(Shift.clock_in.desc())).all()
    open_shift = next((sh for sh in shifts if sh.clock_out is None), None)
    results = []
    for it in items:
        base = {"client_id": it.client_id}
        if it.client_id and it.client_id in seen:
            old = seen[it.client_id]
            m = menu.get(old.item_id) or db.get(MenuItem, old.item_id)
            results.append({**base, "status": "duplicate", "sale": _sale_out(old, m.name if m else "?")})
            continue
        m = menu.get(it.item_id)
        if not m or not m.active:
            results.append({**base, "status": "error", "detail": "Menu item not found"})
            continue
        ts = _clean_ts(it.sold_at)
        shift = _covering_shift(shifts, ts) if ts else open_shift
        if user.role == "worker" and not shift:
            results.append({**base, "status": "error", "detail": "Not clocked in at that time" if ts else "Clock in first"})
            continue
        sale = Sale(user_id=user.id, shift_id=shift.id if shift else None, item_id=m.id, qty=it.qty,
                    amount=m.price * it.qty, payment_mode=it.payment_mode, client_id=it.client_id,
                    **({"sold_at": ts} if ts else {}))
        db.add(sale)
        db.flush()
        if it.client_id:
            seen[it.client_id] = sale
        results.append({**base, "status": "ok", "sale": _sale_out(sale, m.name)})
    db.commit()
    return results


@router.post("/sales")
def add_sale(body: SaleIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    out = _save_sales(db, user, [body])[0]
    if out["status"] == "error":
        raise HTTPException(400, out["detail"])
    return out["sale"]


class SaleBatch(BaseModel):
    sales: list[SaleIn] = Field(max_length=200)


@router.post("/sales/batch")
def add_sales_batch(body: SaleBatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Sales that were tapped offline, sent together in one request."""
    return {"results": _save_sales(db, user, body.sales)}


@router.post("/sales/undo-last")
def undo_last(user: User = Depends(current_user), db: Session = Depends(get_db)):
    sale = db.scalar(select(Sale).where(Sale.user_id == user.id)
                     .order_by(Sale.sold_at.desc(), Sale.id.desc()).limit(1))
    if not sale or datetime.now() - sale.sold_at > timedelta(minutes=10):
        raise HTTPException(400, "Nothing to undo (only sales from the last 10 minutes)")
    db.delete(sale)
    db.commit()
    return {"undone_sale_id": sale.id}


@router.get("/me/sales/today")
def my_sales_today(user: User = Depends(current_user), db: Session = Depends(get_db)):
    start, end = day_range(None)
    rows = db.execute(select(Sale, MenuItem.name).join(MenuItem, Sale.item_id == MenuItem.id)
                      .where(Sale.user_id == user.id, Sale.sold_at >= start, Sale.sold_at < end)).all()
    by_item = defaultdict(int)
    for s, name in rows:
        by_item[name] += s.qty
    return {"total_qty": sum(s.qty for s, _ in rows),
            "total_amount": round(sum(s.amount for s, _ in rows), 2), "by_item": dict(by_item)}


# ---------- Owner reports ----------
@router.get("/sales/hourly", dependencies=[Depends(owner_only)])
def sales_per_hour(day: date | None = None, db: Session = Depends(get_db)):
    start, end = day_range(day)
    rows = db.execute(select(Sale, MenuItem.name).join(MenuItem, Sale.item_id == MenuItem.id)
                      .where(Sale.sold_at >= start, Sale.sold_at < end)).all()
    hours = {}
    for s, name in rows:
        h = s.sold_at.hour
        d = hours.setdefault(h, {"hour": f"{h:02d}:00", "qty": 0, "amount": 0.0, "items": defaultdict(int)})
        d["qty"] += s.qty
        d["amount"] += s.amount
        d["items"][name] += s.qty
    out = [{**v, "amount": round(v["amount"], 2), "items": dict(v["items"])} for _, v in sorted(hours.items())]
    peak = max(out, key=lambda x: x["qty"])["hour"] if out else None
    return {"date": str(start.date()), "hours": out, "peak_hour": peak}


@router.get("/sales/summary", dependencies=[Depends(owner_only)])
def sales_summary(day: date | None = None, db: Session = Depends(get_db)):
    start, end = day_range(day)
    rows = db.execute(select(Sale, MenuItem.name, User.name).join(MenuItem, Sale.item_id == MenuItem.id)
                      .join(User, Sale.user_id == User.id)
                      .where(Sale.sold_at >= start, Sale.sold_at < end)).all()
    by_item, by_worker = defaultdict(int), defaultdict(lambda: {"qty": 0, "amount": 0.0})
    cash = upi = 0.0
    for s, item, worker in rows:
        by_item[item] += s.qty
        by_worker[worker]["qty"] += s.qty
        by_worker[worker]["amount"] += s.amount
        if s.payment_mode == "upi":
            upi += s.amount
        else:
            cash += s.amount
    return {"date": str(start.date()), "total_qty": sum(s.qty for s, _, _ in rows),
            "total_amount": round(cash + upi, 2), "cash": round(cash, 2), "upi": round(upi, 2),
            "by_item": dict(by_item),
            "by_worker": {k: {"qty": v["qty"], "amount": round(v["amount"], 2)} for k, v in by_worker.items()}}
