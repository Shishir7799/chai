"""Register the Telegram webhook once. Never prints the bot token or secret.

Usage:
    python set_webhook.py https://<service>.onrender.com

The base URL may also come from RENDER_EXTERNAL_URL. Reads the bot token and
TELEGRAM_WEBHOOK_SECRET from the environment / .env.
"""
import os
import re
import sys
from urllib.parse import urlparse

from dotenv import load_dotenv


def _fail(reason: str) -> int:
    print(f"FAIL | {reason}")
    return 1


def main() -> int:
    load_dotenv()
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    secret = os.getenv("TELEGRAM_WEBHOOK_SECRET", "").strip()
    base = (sys.argv[1] if len(sys.argv) > 1 else os.getenv("RENDER_EXTERNAL_URL", "")).strip()

    if not token:
        return _fail("TELEGRAM_BOT_TOKEN is not set")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", secret):
        return _fail("TELEGRAM_WEBHOOK_SECRET must match [A-Za-z0-9_-]{1,256}")
    parsed = urlparse(base)
    if parsed.scheme != "https" or not parsed.hostname:
        return _fail("Provide the production https base URL")
    base = base.rstrip("/")

    import httpx

    payload = {
        "url": f"{base}/telegram/webhook/{secret}",
        "secret_token": secret,
        "allowed_updates": ["message"],
        "drop_pending_updates": True,
    }
    try:
        response = httpx.post(f"https://api.telegram.org/bot{token}/setWebhook",
                              json=payload, timeout=20)
        body = response.json()
    except Exception as error:
        # Never echo exception text: httpx includes the token URL.
        return _fail(f"setWebhook request failed ({type(error).__name__})")

    description = str(body.get("description", ""))
    description = description.replace(token, "[redacted]").replace(secret, "[redacted]")
    detail = f" | {description}" if description else ""
    if response.status_code == 200 and body.get("ok") is True:
        print(f"PASS | Webhook registered for {parsed.hostname}{detail}")
        print("Now send /start <TELEGRAM_SETUP_CODE> from the owner chat once.")
        return 0
    return _fail(f"Telegram rejected the webhook (HTTP {response.status_code}){detail}")


if __name__ == "__main__":
    sys.exit(main())
