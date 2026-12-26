"""Private Supabase Storage; retain original database keys and legacy reads."""
import os
from pathlib import Path
from urllib.parse import quote, urlparse

import httpx

UPLOAD_DIR = Path(__file__).parent / "uploads"


class StorageError(RuntimeError):
    pass


def object_key(key: str) -> str:
    # Original keys are UUID basenames. Refuse traversal, including local fallback.
    if not key or Path(key).name != key or "/" in key or "\\" in key or key in (".", ".."):
        raise StorageError("Invalid photo key")
    return key


def _remote() -> bool:
    mode = os.getenv("CHAI_PHOTO_STORAGE", "supabase")
    if mode not in ("local", "supabase"):
        raise StorageError("CHAI_PHOTO_STORAGE must be supabase or local")
    if mode == "local" and os.getenv("CHAI_REQUIRE_DB") == "1":
        raise StorageError("Local photo storage is forbidden in required-database mode")
    return mode == "supabase"


def _config():
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    bucket = os.getenv("CHAI_PHOTO_BUCKET", "chai-photos")
    parsed = urlparse(url)
    if key.startswith("sb_publishable_"):
        raise StorageError("SUPABASE_SERVICE_ROLE_KEY contains a publishable browser key; use a server-only service-role/secret key")
    if (parsed.scheme != "https" or not (parsed.hostname or "").endswith(".supabase.co")
            or parsed.path or parsed.query or parsed.fragment or parsed.username or not key
            or not bucket or "/" in bucket or "\\" in bucket):
        raise StorageError("Configure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and a private CHAI_PHOTO_BUCKET")
    return url, key, bucket


def _request(method: str, path: str, **kwargs):
    url, key, _ = _config()
    headers = {"Authorization": f"Bearer {key}", "apikey": key, **kwargs.pop("headers", {})}
    try:
        response = httpx.request(method, f"{url}/storage/v1/{path}", headers=headers,
                                 timeout=30, follow_redirects=False, **kwargs)
    except httpx.HTTPError:
        raise StorageError("Photo storage request failed") from None
    return response


def check_storage():
    if not _remote():
        UPLOAD_DIR.mkdir(exist_ok=True)
        return
    _, _, bucket = _config()
    response = _request("GET", f"bucket/{quote(bucket, safe='')}")
    if response.status_code != 200:
        raise StorageError(f"Private photo bucket is unavailable (HTTP {response.status_code}); check configuration and access")
    try:
        if response.json().get("public") is not False:
            raise StorageError("Photo bucket must be private")
    except (ValueError, AttributeError):
        raise StorageError("Invalid storage configuration response") from None


def write_photo(key: str, data: bytes):
    key = object_key(key)
    if not _remote():
        UPLOAD_DIR.mkdir(exist_ok=True)
        (UPLOAD_DIR / key).write_bytes(data)
        return
    _, _, bucket = _config()
    response = _request("POST", f"object/{quote(bucket, safe='')}/{quote(key, safe='')}",
                        content=data, headers={"Content-Type": "image/png" if key.endswith(".png") else "image/jpeg",
                                               "x-upsert": "false"})
    if response.status_code not in (200, 201):
        raise StorageError("Photo upload failed")


def read_remote(key: str) -> bytes:
    key = object_key(key)
    _, _, bucket = _config()
    response = _request("GET", f"object/{quote(bucket, safe='')}/{quote(key, safe='')}")
    if response.status_code == 404:
        raise FileNotFoundError(key)
    # Supabase Storage can return HTTP 400 with a JSON 404 for a missing key.
    if response.status_code == 400:
        try:
            if str(response.json().get("statusCode")) == "404":
                raise FileNotFoundError(key)
        except (ValueError, AttributeError):
            pass
    if response.status_code != 200:
        raise StorageError("Photo download failed")
    return response.content


def read_photo(key: str) -> bytes:
    key = object_key(key)
    if _remote():
        try:
            return read_remote(key)
        except FileNotFoundError:
            pass
    # Only a genuinely missing object permits legacy fallback, not a provider outage.
    return (UPLOAD_DIR / key).read_bytes()
