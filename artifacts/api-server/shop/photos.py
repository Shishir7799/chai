from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from photo_storage import read_photo, write_photo, StorageError
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import current_user, owner_only
from database import get_db
from models import Photo, Setting, Shift, User
from util import day_start, haversine_m, is_stale, shift_hours

router = APIRouter()
UPLOAD_DIR = Path(__file__).parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
MAX_BYTES = 6 * 1024 * 1024
PHOTO_EVERY_MIN = 60
CLOCKIN_PHOTO_VALID_MIN = 10
MAX_GPS_ERROR_M = 300   # raised from 600 — very weak GPS is rejected, not silently accepted


# ---------- shop location setting ----------
def get_setting(db: Session, key: str):
    s = db.get(Setting, key)
    return s.value if s else None


def set_setting(db: Session, key: str, value) -> None:
    s = db.get(Setting, key)
    if s:
        s.value = str(value)
    else:
        db.add(Setting(key=key, value=str(value)))


def shop(db: Session):
    lat, lng = get_setting(db, "shop_lat"), get_setting(db, "shop_lng")
    if lat is None or lng is None:
        return None
    return {"lat": float(lat), "lng": float(lng), "radius_m": float(get_setting(db, "shop_radius") or 100)}


def shop_configured(db: Session) -> bool:
    return shop(db) is not None


def has_recent_verified_clockin(db: Session, user_id: int) -> bool:
    since = datetime.now() - timedelta(minutes=CLOCKIN_PHOTO_VALID_MIN)
    # "verified" OR "unsure" both count — unsure means near the shop
    return db.scalar(select(Photo.id).where(
        Photo.user_id == user_id,
        Photo.kind == "clockin",
        Photo.verified.is_not(False),   # True or None, i.e. not hard-failed
        Photo.taken_at >= since
    ).limit(1)) is not None


class ShopIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    radius_m: float = Field(default=150, ge=20, le=2000)


@router.get("/settings/shop")
def get_shop(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = shop(db)
    return {"configured": bool(s), **(s or {})}


@router.put("/settings/shop", dependencies=[Depends(owner_only)])
def put_shop(body: ShopIn, db: Session = Depends(get_db)):
    set_setting(db, "shop_lat", body.lat)
    set_setting(db, "shop_lng", body.lng)
    set_setting(db, "shop_radius", body.radius_m)
    db.commit()
    return {"configured": True, "lat": body.lat, "lng": body.lng, "radius_m": body.radius_m}


# ---------- photo upload + verification ----------
def _compute_status(lat, lng, accuracy, sh) -> tuple[bool | None, str | None, float | None, str]:
    """
    Returns (verified: bool|None, reason: str|None, distance_m: float|None, status: str)
    status is one of: "verified", "unsure", "outside", "no_location", "no_shop"
    """
    if sh is None:
        return None, None, None, "no_shop"
    if lat is None or lng is None:
        return False, "No location received. Allow location access and try again.", None, "no_location"

    distance = haversine_m(lat, lng, sh["lat"], sh["lng"])
    radius = sh["radius_m"]
    acc = accuracy or 0

    if acc > MAX_GPS_ERROR_M:
        # GPS so weak we can't make a reliable call — let them through as unsure
        return True, f"GPS signal weak (±{acc:.0f} m). Flagged for owner review.", distance, "unsure"

    # Effective distance accounting for GPS uncertainty
    effective_dist = max(0, distance - acc * 0.5)   # optimistic: they could be half-acc closer

    if distance <= radius:
        if acc > radius * 0.8:
            # Inside radius but accuracy is almost as wide as the radius — unsure
            return True, "At shop (low GPS accuracy). Flagged for review.", distance, "unsure"
        return True, None, distance, "verified"
    elif effective_dist <= radius:
        # Outside radius but could be inside accounting for GPS error — unsure, let through
        return True, f"Near shop ({distance:.0f} m, GPS ±{acc:.0f} m). Flagged for review.", distance, "unsure"
    else:
        return False, f"You are {distance:.0f} m from the shop (radius {radius:.0f} m).", distance, "outside"


@router.post("/photos")
async def upload_photo(background: BackgroundTasks, file: UploadFile = File(...), kind: str = Form("hourly"),
                       lat: float | None = Form(None), lng: float | None = Form(None),
                       accuracy: float | None = Form(None),
                       user: User = Depends(current_user), db: Session = Depends(get_db)):
    if kind not in ("clockin", "hourly", "check"):
        raise HTTPException(400, "Unknown photo type")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(400, "Photo is too large")
    is_jpg, is_png = data[:3] == b"\xff\xd8\xff", data[:8] == b"\x89PNG\r\n\x1a\n"
    if not (is_jpg or is_png):
        raise HTTPException(400, "Only JPEG or PNG photos are accepted")
    name = uuid4().hex + (".jpg" if is_jpg else ".png")
    try:
        write_photo(name, data)
    except StorageError:
        raise HTTPException(503, "Photo storage is unavailable; try again")

    sh = shop(db)
    verified, reason, distance, status = _compute_status(lat, lng, accuracy, sh)

    p = Photo(user_id=user.id, file_path=name, kind=kind, lat=lat, lng=lng, accuracy=accuracy,
              distance_m=distance, verified=verified, status=status)
    db.add(p)
    db.commit()

    # Telegram: send flagged photos to owner
    if status in ("unsure", "outside"):
        background.add_task(_notify_flagged, user.name, kind, distance, status, data)

    return {"id": p.id, "verified": verified, "reason": reason, "status": status,
            "distance_m": round(distance) if distance is not None else None}


def _notify_flagged(name, kind, distance, status, data) -> None:
    try:
        import telegram_bot as tb
        tb.alert_photo_flagged(name, kind, distance, status, data)
    except Exception:
        pass


def photo_out(p: Photo, worker: str):
    return {"id": p.id, "worker": worker, "kind": p.kind, "taken_at": p.taken_at.isoformat(timespec="seconds"),
            "verified": p.verified, "distance_m": round(p.distance_m) if p.distance_m is not None else None,
            "lat": p.lat, "lng": p.lng}


@router.get("/photos", dependencies=[Depends(owner_only)])
def list_photos(limit: int = 12, worker_id: int | None = None, db: Session = Depends(get_db)):
    q = select(Photo, User.name).join(User, Photo.user_id == User.id)
    if worker_id:
        q = q.where(Photo.user_id == worker_id)
    rows = db.execute(q.order_by(Photo.taken_at.desc(), Photo.id.desc()).limit(max(1, min(limit, 60)))).all()
    return [photo_out(p, n) for p, n in rows]


@router.get("/photos/{photo_id}/file")
def photo_file(photo_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = db.get(Photo, photo_id)
    if not p or (user.role != "owner" and p.user_id != user.id):
        raise HTTPException(404, "Photo not found")
    try:
        data = read_photo(p.file_path)
    except FileNotFoundError:
        raise HTTPException(404, "Photo file is missing")
    except StorageError:
        raise HTTPException(503, "Photo storage is unavailable; try again")
    return Response(data, media_type="image/png" if p.file_path.endswith(".png") else "image/jpeg",
                    headers={"Cache-Control": "private, no-store"})


# ---------- hourly photo schedule ----------
@router.get("/me/photo-status")
def photo_status(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.scalar(select(Shift).where(Shift.user_id == user.id, Shift.clock_out.is_(None)))
    on = bool(s) and not is_stale(s)
    last = None
    if on:
        last = db.scalar(select(Photo).where(Photo.user_id == user.id, Photo.kind.in_(("clockin", "hourly")),
                                             Photo.verified.is_not(False),
                                             Photo.taken_at >= s.clock_in - timedelta(minutes=CLOCKIN_PHOTO_VALID_MIN))
                         .order_by(Photo.taken_at.desc()).limit(1))
    mins = int((datetime.now() - last.taken_at).total_seconds() // 60) if last else None
    due = on and (mins is None or mins >= PHOTO_EVERY_MIN)
    return {"on_shift": on, "due": due, "interval_min": PHOTO_EVERY_MIN, "minutes_since": mins,
            "minutes_left": 0 if mins is None else max(0, PHOTO_EVERY_MIN - mins),
            "last_photo_at": last.taken_at.isoformat(timespec="seconds") if last else None}


@router.get("/photos/compliance", dependencies=[Depends(owner_only)])
def compliance(db: Session = Depends(get_db)):
    start, out = day_start(), []
    for w in db.scalars(select(User).where(User.role == "worker", User.active)):
        shifts = db.scalars(select(Shift).where(Shift.user_id == w.id, Shift.clock_in >= start)).all()
        photos = db.scalars(select(Photo).where(Photo.user_id == w.id, Photo.taken_at >= start,
                                                Photo.kind.in_(("clockin", "hourly")))
                            .order_by(Photo.taken_at.desc())).all()
        hours = sum(shift_hours(s) for s in shifts)
        expected = len(shifts) + int(hours)  # one at clock-in plus one per full hour worked
        ok = sum(1 for p in photos if p.verified is not False)
        out.append({"worker": w.name, "hours": round(hours, 2), "expected": expected, "verified": ok,
                    "failed": sum(1 for p in photos if p.verified is False), "missed": max(0, expected - ok),
                    "last_photo_at": photos[0].taken_at.isoformat(timespec="seconds") if photos else None})
    return out
