"""Fast isolated contract checks; no configured database, bot or bucket is used."""
import os
from datetime import datetime, timedelta
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

# Set before importing the app; never inherit the user's shop connection.
_temp = tempfile.TemporaryDirectory(prefix="chai-contract-")
os.environ.update(
    DATABASE_URL=f"sqlite:///{_temp.name}/test.db",
    CHAI_DATABASE_URL="",
    CHAI_REQUIRE_DB="0",
    CHAI_INIT_DB="1",
    CHAI_PHOTO_STORAGE="local",
    CHAI_SECRET_KEY="isolated-test-signing-key-not-for-production",
    CHAI_OWNER_PASSWORD="isolated-test-password",
    TELEGRAM_BOT_TOKEN="",
    TELEGRAM_OWNER_CHAT_ID="",
    TELEGRAM_SETUP_CODE="isolated-test-setup",
    TELEGRAM_WEBHOOK_SECRET="isolated-test-webhook-secret",
    TICK_KEY="isolated-test-tick-key",
    CHAI_TZ="Asia/Kolkata",
    CHAI_READ_ONLY="0",
    CHAI_BOT_ENABLED="0",
)

from fastapi.testclient import TestClient
from sqlalchemy import select
import main
import photo_storage as storage
import bot_runner
import telegram_bot
from database import Base, SessionLocal, engine
from models import Setting, Shift, User

storage.UPLOAD_DIR = Path(_temp.name) / "uploads"
PNG = b"\x89PNG\r\n\x1a\n" + b"isolated-contract-test"


class ContractTests(unittest.TestCase):
    def test_gateway_and_read_only_preview(self):
        import gateway
        with TestClient(gateway.app) as client:
            self.assertEqual(client.get("/api/health").json(), {"ok": True})
            self.assertEqual(client.get("/api/healthz").json(), {"ok": True})
            self.assertEqual(client.get("/health").json(), {"ok": True})
            with patch.dict(os.environ, {"CHAI_READ_ONLY": "1"}):
                response = client.post("/api/login", data={
                    "username": "owner", "password": "isolated-test-password",
                })
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.headers["X-Shop-Read-Only"], "1")
                headers = {"Authorization": "Bearer " + response.json()["access_token"]}
                self.assertEqual(client.get("/api/me", headers=headers).json()["role"], "owner")
                self.assertEqual(client.post("/api/menu", headers=headers,
                                            json={"name": "Forbidden in preview", "price": 10}).status_code, 503)
                self.assertEqual(client.post("/api/clock-in", headers=headers).status_code, 503)
                self.assertEqual(client.post("/login", data={
                    "username": "owner", "password": "isolated-test-password",
                }).status_code, 200)

    def test_original_flow(self):
        def auth(client, username, password):
            response = client.post("/login", data={"username": username, "password": password})
            self.assertEqual(response.status_code, 200, response.text)
            return {"Authorization": "Bearer " + response.json()["access_token"]}

        with TestClient(main.app) as client:
            self.assertEqual(client.get("/health").json(), {"ok": True})
            owner = auth(client, "owner", "isolated-test-password")
            menu = client.post("/menu", headers=owner, json={"name": "Contract tea", "price": 12})
            self.assertEqual(menu.status_code, 200, menu.text)
            worker_ids = {}
            for username in ("worker-a", "worker-b"):
                response = client.post("/workers", headers=owner, json={
                    "name": username, "username": username, "password": "test-password", "hourly_rate": 20,
                })
                self.assertEqual(response.status_code, 200, response.text)
                worker_ids[username] = response.json()["id"]
            updated = client.patch(f"/workers/{worker_ids['worker-a']}", headers=owner, json={
                "name": "Worker A Updated", "username": "worker-a-updated",
                "hourly_rate": 30, "new_password": "updated-password",
            })
            self.assertEqual(updated.status_code, 200, updated.text)
            self.assertEqual(updated.json()["name"], "Worker A Updated")
            self.assertEqual(updated.json()["username"], "worker-a-updated")
            self.assertEqual(updated.json()["hourly_rate"], 30)
            self.assertNotIn("new_password", updated.json())
            self.assertEqual(client.post("/login", data={
                "username": "worker-a", "password": "test-password",
            }).status_code, 401)
            self.assertEqual(client.patch(f"/workers/{worker_ids['worker-b']}", headers=owner,
                                          json={"username": "worker-a-updated"}).status_code, 400)
            worker = auth(client, "worker-a-updated", "updated-password")
            other = auth(client, "worker-b", "test-password")
            self.assertEqual(client.get("/workers", headers=worker).status_code, 403)
            self.assertEqual(client.get("/analytics/home", headers=worker).status_code, 403)
            self.assertEqual(client.post("/menu", headers=worker,
                                         json={"name": "Forbidden", "price": 10}).status_code, 403)
            self.assertEqual(client.put("/settings/shop", headers=owner, json={
                "lat": 17.4, "lng": 78.4, "radius_m": 150,
            }).status_code, 200)
            self.assertEqual(client.post("/clock-in", headers=worker).status_code, 400)
            photo = client.post("/photos", headers=worker, files={"file": ("test.png", PNG, "image/png")},
                                data={"kind": "clockin", "lat": "17.4", "lng": "78.4", "accuracy": "10"})
            self.assertEqual(photo.status_code, 200, photo.text)
            self.assertEqual(photo.json()["status"], "verified")
            photo_id = photo.json()["id"]
            self.assertEqual(client.post("/clock-in", headers=worker).status_code, 200)
            sale = {"item_id": menu.json()["id"], "qty": 2, "payment_mode": "cash", "client_id": "contract-single"}
            self.assertEqual(client.post("/sales", headers=worker, json=sale).status_code, 200)
            sale["client_id"] = "contract-batch"
            for expected in ("ok", "duplicate"):
                response = client.post("/sales/batch", headers=worker, json={"sales": [sale]})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()["results"][0]["status"], expected)
            self.assertEqual(client.post("/clock-out", headers=worker).status_code, 200)
            started = time.perf_counter()
            response = client.get("/analytics/home", headers=owner)
            elapsed = (time.perf_counter() - started) * 1000
            self.assertEqual(response.status_code, 200, response.text)
            print(f"Isolated analytics/home: {elapsed:.1f} ms (not Supabase performance)")
            self.assertEqual(client.get(f"/photos/{photo_id}/file", headers=worker).content, PNG)
            self.assertEqual(client.get(f"/photos/{photo_id}/file", headers=owner).content, PNG)
            self.assertEqual(client.get(f"/photos/{photo_id}/file", headers=other).status_code, 404)
            self.assertEqual(client.get(f"/photos/{photo_id}/file").status_code, 401)
            self.assertEqual(client.get("/").status_code, 200)
            self.assertTrue(client.get("/manifest.webmanifest").headers["content-type"].startswith("application/manifest+json"))
            self.assertTrue(client.get("/sw.js").headers["content-type"].startswith("application/javascript"))
            self.assertEqual(client.get("/sw.js").headers["service-worker-allowed"], "/")
            self.assertEqual(client.get("/.well-known/assetlinks.json").json(), [])
            for size in (192, 512):
                self.assertEqual(client.get(f"/icons/icon-{size}.png").status_code, 200)
        # New client/lifespan, retaining only the isolated test disk and DB.
        engine.dispose()
        with TestClient(main.app) as client:
            self.assertEqual(client.get(f"/photos/{photo_id}/file", headers=owner).content, PNG)

    def test_storage_remote_and_fallback(self):
        (storage.UPLOAD_DIR).mkdir(exist_ok=True)
        (storage.UPLOAD_DIR / "legacy.png").write_bytes(PNG)
        with patch.dict(os.environ, {"CHAI_PHOTO_STORAGE": "supabase"}):
            with patch.object(storage, "read_remote", return_value=PNG):
                self.assertEqual(storage.read_photo("cloud.png"), PNG)
            with patch.object(storage, "read_remote", side_effect=FileNotFoundError):
                self.assertEqual(storage.read_photo("legacy.png"), PNG)
            with patch.object(storage, "read_remote", side_effect=storage.StorageError):
                with self.assertRaises(storage.StorageError):
                    storage.read_photo("legacy.png")
        with self.assertRaises(storage.StorageError):
            storage.read_photo("../private")
        with patch.dict(os.environ, {"CHAI_REQUIRE_DB": "1"}):
            with self.assertRaises(storage.StorageError):
                storage.check_storage()

    def test_telegram_authorization_and_bytes(self):
        with patch.object(telegram_bot, "send_message") as send, patch.object(telegram_bot, "handle_command") as handle:
            for message in ("/today", "/start wrong", "/start-extra isolated-test-setup", "   "):
                bot_runner._handle_message(message, "stranger")
            send.assert_not_called()
            handle.assert_not_called()
            bot_runner._handle_message("/start isolated-test-setup", "test-owner")
            self.assertEqual(send.call_count, 1)
            bot_runner._handle_message("/today", "stranger")
            bot_runner._handle_message("/start isolated-test-setup", "stranger")
            self.assertEqual(send.call_count, 1)
            handle.assert_not_called()
            bot_runner._handle_message("/today", "test-owner")
            handle.assert_called_once_with("/today", "test-owner")
        with patch("httpx.post") as post:
            telegram_bot.send_photo(PNG, "test", "test-owner")
            self.assertEqual(post.call_args.kwargs["files"]["photo"][1], PNG)

    def test_import_is_side_effect_free(self):
        target = Path(_temp.name) / "should-not-be-created.db"
        env = {**os.environ, "DATABASE_URL": f"sqlite:///{target}", "CHAI_DATABASE_URL": "",
               "CHAI_REQUIRE_DB": "0", "CHAI_INIT_DB": "", "CHAI_READ_ONLY": "",
               "CHAI_PHOTO_STORAGE": "local"}
        result = subprocess.run([sys.executable, "-c", "import main"], env=env,
                                cwd=Path(__file__).parent, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr[-500:])
        self.assertFalse(target.exists(), "importing main must not create a database")

    def test_telegram_webhook_auth_and_dispatch(self):
        url = "/telegram/webhook/isolated-test-webhook-secret"
        header = {"X-Telegram-Bot-Api-Secret-Token": "isolated-test-webhook-secret"}
        with SessionLocal() as db:
            if not db.get(Setting, "owner_chat_id"):
                db.add(Setting(key="owner_chat_id", value="test-owner"))
                db.commit()
        with TestClient(main.app) as client:
            self.assertEqual(client.post("/telegram/webhook/wrong", json={}).status_code, 404)
            self.assertEqual(client.post(url, json={}).status_code, 403)
            self.assertEqual(client.post(url, headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"},
                                         json={}).status_code, 403)
            self.assertEqual(client.post(url, headers=header, content=b"not json").status_code, 200)
            with patch.object(telegram_bot, "send_message") as send, \
                    patch.object(telegram_bot, "handle_command") as handle:
                stranger = client.post(url, headers=header, json={
                    "message": {"text": "/today", "chat": {"id": 987654}}})
                self.assertEqual(stranger.status_code, 200)
                send.assert_not_called()
                handle.assert_not_called()
                owner = client.post(url, headers=header, json={
                    "message": {"text": "/today", "chat": {"id": "test-owner"}}})
                self.assertEqual(owner.status_code, 200)
                handle.assert_called_once_with("/today", "test-owner")

    def test_internal_tick_requires_key(self):
        with TestClient(main.app) as client:
            self.assertEqual(client.get("/internal/tick").status_code, 404)
            self.assertEqual(client.get("/internal/tick", headers={"X-Tick-Key": "wrong"}).status_code, 404)
            with patch.object(bot_runner, "run_tick", return_value={
                    "missed_alerts": 0, "summary_sent": False}) as tick:
                response = client.get("/internal/tick", headers={"X-Tick-Key": "isolated-test-tick-key"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(),
                                 {"ok": True, "missed_alerts": 0, "summary_sent": False})
                self.assertEqual(client.get("/internal/tick?key=isolated-test-tick-key").status_code, 200)
                self.assertEqual(tick.call_count, 2)

    def _clear_summary_marker(self):
        # This test may run before the first TestClient lifespan creates tables.
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            row = db.get(Setting, "last_summary_date")
            if row:
                db.delete(row)
                db.commit()

    def test_run_tick_is_idempotent(self):
        # Anchor to today: is_stale() compares against the real clock, and a
        # hardcoded date would eventually be treated as a forgotten checkout.
        self._clear_summary_marker()
        now = datetime.now().replace(hour=21, minute=30, second=0, microsecond=0)
        username = f"tick-worker-{uuid4().hex[:8]}"
        with SessionLocal() as db:
            worker = User(name="Tick", username=username, password_hash="not-used",
                          role="worker", hourly_rate=0, active=True)
            db.add(worker)
            db.commit()
            db.add(Shift(user_id=worker.id, clock_in=now - timedelta(minutes=80)))
            db.commit()
        with patch.object(telegram_bot, "alert_missed_photo") as alert, \
                patch.object(telegram_bot, "send_daily_summary") as summary:
            first = bot_runner.run_tick(now)
            second = bot_runner.run_tick(now + timedelta(minutes=5))
        self.assertEqual(first, {"missed_alerts": 1, "summary_sent": True})
        self.assertEqual(second, {"missed_alerts": 0, "summary_sent": False})
        alert.assert_called_once()
        summary.assert_called_once()

    def test_failed_telegram_send_is_retried(self):
        self._clear_summary_marker()
        now = datetime.now().replace(hour=21, minute=30, second=0, microsecond=0)
        username = f"retry-worker-{uuid4().hex[:8]}"
        with SessionLocal() as db:
            worker = User(name="Retry", username=username, password_hash="not-used",
                          role="worker", hourly_rate=0, active=True)
            db.add(worker)
            db.commit()
            worker_id = worker.id
            db.add(Shift(user_id=worker_id, clock_in=now - timedelta(minutes=80)))
            db.commit()

        def cleanup():
            with SessionLocal() as db:
                for shift in db.scalars(select(Shift).where(Shift.user_id == worker_id)).all():
                    db.delete(shift)
                row = db.get(User, worker_id)
                if row:
                    db.delete(row)
                for key in (f"missalert:{worker_id}", "last_summary_date"):
                    marker = db.get(Setting, key)
                    if marker:
                        db.delete(marker)
                db.commit()
        self.addCleanup(cleanup)

        # Telegram rejects both sends: nothing may be recorded as delivered.
        with patch.object(telegram_bot, "alert_missed_photo", return_value=False), \
                patch.object(telegram_bot, "send_daily_summary", return_value=False):
            failed = bot_runner.run_tick(now)
        self.assertEqual(failed, {"missed_alerts": 0, "summary_sent": False})
        with SessionLocal() as db:
            self.assertIsNone(db.get(Setting, f"missalert:{worker_id}"))
            self.assertIsNone(db.get(Setting, "last_summary_date"))

        # The very next tick retries and records the successful deliveries.
        with patch.object(telegram_bot, "alert_missed_photo", return_value=True) as alert, \
                patch.object(telegram_bot, "send_daily_summary", return_value=True) as summary:
            retried = bot_runner.run_tick(now + timedelta(minutes=5))
        self.assertEqual(retried, {"missed_alerts": 1, "summary_sent": True})
        alert.assert_called_once()
        summary.assert_called_once()
        with SessionLocal() as db:
            self.assertIsNotNone(db.get(Setting, f"missalert:{worker_id}"))
            self.assertEqual(db.get(Setting, "last_summary_date").value, now.date().isoformat())

        with patch.object(telegram_bot, "alert_missed_photo") as alert, \
                patch.object(telegram_bot, "send_daily_summary") as summary:
            third = bot_runner.run_tick(now + timedelta(minutes=10))
        self.assertEqual(third, {"missed_alerts": 0, "summary_sent": False})
        alert.assert_not_called()
        summary.assert_not_called()

    def test_required_database_guard(self):
        for db in ("", "sqlite:///not-allowed.db", "postgresql://test:test@localhost/test"):
            env = {**os.environ, "DATABASE_URL": db, "CHAI_DATABASE_URL": "", "CHAI_REQUIRE_DB": "1"}
            result = subprocess.run([sys.executable, "-c", "import database"], env=env,
                                    cwd=Path(__file__).parent, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("test:test", result.stderr)
        self.assertEqual(time.localtime().tm_gmtoff, 19800)


if __name__ == "__main__":
    try:
        unittest.main()
    finally:
        engine.dispose()
        _temp.cleanup()
