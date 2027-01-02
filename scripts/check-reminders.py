"""Offline smoke tests. No credentials, real database or Telegram connection."""
import ast
import os
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace as NS

root = Path(__file__).resolve().parents[1] / "backend/shop"
sys.path.insert(0, str(root))
for file in ("bot_runner", "telegram_bot", "owner_reminders"):
    ast.parse((root / (file + ".py")).read_text(encoding="utf8"))
import owner_reminders as bot

store = {}
def save(db, key, value):
    store[key] = NS(value=value)
    return True

db = NS(get=lambda model,key,**kw: store.get(key),
        get_bind=lambda: NS(dialect=NS(name="sqlite")))
sent = []
os.environ["CHAI_BOT_ENABLED"] = "1"
sys.modules["telegram_bot"] = NS(_enabled=lambda: True, _owner_chat_id=lambda: "owner",
    send_message=lambda text,owner: sent.append((text,owner)) is None and len(sent)>1)
sys.modules["bot_runner"] = NS(_claim=save)
sys.modules["models"] = NS(Setting=object)
sys.modules["analytics"] = NS(home_stats=lambda db:dict(total_sales=500,daily_target=800,
    cash_sales=200,upi_sales=300,profit_today=100))
def tick(day,h,m):
    return bot.run(db, datetime(2027,1,day,h,m))

assert tick(1,7,0)==0
assert bot.command(db,"/remind open 25:30")==bot.HELP and not store
assert "07:00" in bot.command(db,"/remind open 07:00")
assert tick(1,6,59)==0
assert tick(1,7,0)==0 and "chai.sent.open" not in store
assert tick(1,7,5)==1 and tick(1,7,10)==0
assert tick(2,7,30)==0 and tick(3,7,1)==1
bot.command(db,"/remind open off")
assert tick(4,7,1)==0
bot.command(db,"/remind mid 14:00")
assert tick(4,14,0)==1 and "300.00 left" in sent[-1][0]
assert all(owner=="owner" for _,owner in sent)
assert "14:00" in bot.command(db,"/reminders")
os.environ["CHAI_BOT_ENABLED"]="0"
assert tick(5,14,0)==0
print("Offline reminder tests passed")
