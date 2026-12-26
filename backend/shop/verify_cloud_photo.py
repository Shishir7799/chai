"""Verify photo APIs across fresh processes without writing real shop records.

Uses an empty temporary test database and the real private photo bucket. The
random test object is deleted afterward. This is not a substitute shop database.
"""
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
from uuid import UUID, uuid4


def child(phase):
    from unittest.mock import patch
    from fastapi.testclient import TestClient
    import main as shop
    from database import SessionLocal, engine
    from models import Photo
    from sqlalchemy import select

    def login(client, username):
        response = client.post("/login", data={
            "username": username, "password": os.environ["CHAI_OWNER_PASSWORD"],
        })
        assert response.status_code == 200
        return {"Authorization": "Bearer " + response.json()["access_token"]}

    key_uuid = UUID(os.environ["CHAI_PROBE_PHOTO_UUID"])
    key = key_uuid.hex + ".png"
    data = (Path(__file__).parent / "icons" / "icon-192.png").read_bytes()
    with TestClient(shop.app) as client:
        owner = login(client, "owner")
        if phase == "upload":
            for username in ("photo-probe-uploader", "photo-probe-other"):
                response = client.post("/workers", headers=owner, json={
                    "name": username, "username": username,
                    "password": os.environ["CHAI_OWNER_PASSWORD"],
                })
                assert response.status_code == 200
        uploader = login(client, "photo-probe-uploader")
        other = login(client, "photo-probe-other")
        if phase == "upload":
            with patch("photos.uuid4", return_value=key_uuid):
                response = client.post("/photos", headers=uploader,
                                       files={"file": ("test.png", data, "image/png")},
                                       data={"kind": "check"})
            assert response.status_code == 200
        with SessionLocal() as db:
            photo_id = db.scalar(select(Photo.id).where(Photo.file_path == key))
        assert photo_id is not None
        for headers in (owner, uploader):
            response = client.get(f"/photos/{photo_id}/file", headers=headers)
            assert response.status_code == 200 and response.content == data
        assert client.get(f"/photos/{photo_id}/file", headers=other).status_code == 404
        assert client.get(f"/photos/{photo_id}/file").status_code == 401
    engine.dispose()
    print(f"PASS | Cloud photo {phase}: owner/uploader bytes matched; other worker and anonymous denied")


def parent():
    # Test credentials never leave these processes; actual storage credentials
    # are inherited directly and are never logged or serialized to disk.
    key_uuid = uuid4()
    key = key_uuid.hex + ".png"
    with tempfile.TemporaryDirectory(prefix="chai-cloud-photo-") as directory:
        env = {**os.environ,
               "CHAI_DATABASE_URL": f"sqlite:///{directory}/isolated.db",
               "DATABASE_URL": "",
               "CHAI_REQUIRE_DB": "0",
               "CHAI_INIT_DB": "1",
               "CHAI_READ_ONLY": "0",
               "CHAI_BOT_ENABLED": "0",
               "TELEGRAM_BOT_TOKEN": "",
               "CHAI_SECRET_KEY": secrets.token_urlsafe(48),
               "CHAI_OWNER_PASSWORD": secrets.token_urlsafe(24),
               "CHAI_PHOTO_STORAGE": "supabase",
               "CHAI_PROBE_PHOTO_UUID": str(key_uuid)}
        try:
            for phase in ("upload", "restart-read"):
                result = subprocess.run([sys.executable, str(Path(__file__).resolve()), phase],
                                        env=env, text=True, capture_output=True, timeout=90)
                # Do not echo tracebacks or HTTP bodies, which may contain secrets.
                for line in result.stdout.splitlines():
                    if line.startswith("PASS |"):
                        print(line)
                if result.returncode:
                    raise RuntimeError(f"Cloud photo {phase} failed")
        finally:
            from urllib.parse import quote
            from photo_storage import _config, _request, read_remote
            _, _, bucket = _config()
            response = _request("DELETE", f"object/{quote(bucket, safe='')}", json={"prefixes": [key]})
            if response.status_code != 200:
                raise RuntimeError("Test object cleanup failed")
            try:
                read_remote(key)
            except FileNotFoundError:
                print("PASS | Temporary cloud photo removed; no real shop records were written")
            else:
                raise RuntimeError("Test object still exists after cleanup")


if __name__ == "__main__":
    try:
        if len(sys.argv) > 1:
            child(sys.argv[1])
        else:
            parent()
    except Exception as error:
        print(f"FAIL | Cloud photo verification | {type(error).__name__}")
        sys.exit(1)
