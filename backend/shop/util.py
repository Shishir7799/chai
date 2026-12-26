import math
from datetime import date, datetime, time, timedelta

MAX_SHIFT_HOURS = 14  # a shift left open longer than this is treated as "forgot to clock out"


def is_stale(s) -> bool:
    return datetime.now() - s.clock_in > timedelta(hours=MAX_SHIFT_HOURS)


def shift_hours(s) -> float:
    end = s.clock_out or min(datetime.now(), s.clock_in + timedelta(hours=MAX_SHIFT_HOURS))
    return max(0.0, (end - s.clock_in).total_seconds() / 3600)


def haversine_m(lat1, lng1, lat2, lng2) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def day_start(d: date | None = None) -> datetime:
    return datetime.combine(d or date.today(), time.min)
