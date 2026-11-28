# Original Chai Shop service

This directory preserves the supplied FastAPI API and single-page dashboard.
It replaces the generated Express runtime and must never use the template's
database. The managed API workflow uses this service in read-only preview mode.
The live Supabase owner login, menu/worker reads and analytics have been verified.
No production deployment has been made. See `VERIFICATION.md` for exact scope.

## Configuration

Use Replit Secrets for sensitive values, never chat or checked-in `.env` files.

- `CHAI_DATABASE_URL`: existing Supabase Postgres connection, required here
  because Replit reserves `DATABASE_URL`. The original `DATABASE_URL` remains
  supported outside a workspace with a runtime-managed database. Only Supabase
  hosts are accepted, and SSL remains required. Use the Supabase **session
  pooler** (IPv4, port 5432) when the direct database hostname is IPv6-only;
  this workspace cannot open IPv6 sockets. Do not just replace the hostname:
  copy the full pooler connection string, which uses a different username.
- `CHAI_SECRET_KEY`: existing non-default signing secret. Preserve it to avoid
  invalidating the shop's current sessions.
- `CHAI_OWNER_PASSWORD`: initial owner password; **does not reset an existing
  owner's password**.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_SETUP_CODE`: existing bot and private pairing code.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`: existing project's Storage URL
  and server-only service-role key. Never put this key in the mobile bundle.
  A publishable/anon browser key cannot create or manage the private bucket.
- `CHAI_PHOTO_BUCKET=chai-photos`: an existing **private** Supabase Storage bucket.
- `CHAI_REQUIRE_DB=1`, `CHAI_TZ=Asia/Kolkata`,
  `CHAI_PHOTO_STORAGE=supabase`.
- `CHAI_CORS_ORIGINS`: optional comma-separated exact HTTPS browser-preview
  origins; native Expo does not need CORS. No wildcard by default.

The service refuses production startup with missing secrets, SQLite, a
non-Supabase host, or local/public photo storage. It does not provision or
replace the database or bucket.

## Run

Build: `pip install -r artifacts/api-server/shop/requirements.txt`

Run from this directory:
`CHAI_REQUIRE_DB=1 python -m uvicorn main:app --host 0.0.0.0 --port 8000`

For artifact-assigned ports, `python artifacts/api-server/shop/start.py` uses
`PORT`, defaults to 8000 and always runs exactly one worker without reload.

The mobile connection screen accepts the server's HTTPS base URL plus `/api`.
The artifact gateway mounts the original API at `/api` and retains the original
root routes for standalone use. Root static files are also routed to FastAPI.
The Expo artifact still owns `/` in the combined project; the original PWA's
root page remains available when running `main:app` standalone.

The managed development workflow sets `CHAI_READ_ONLY=1` and
`CHAI_BOT_ENABLED=0`. Login and reads work, but writes return an explicit 503;
startup skips schema changes/seeding and never polls the live Telegram bot.
Production settings enable writes and the bot only after an approved publish.
No service uses the generated Drizzle database, and post-merge setup never runs
its schema push. Required-database mode always refuses local photo writes.
The original root API paths are routed alongside `/api` for the unchanged
dashboard. Browser preview CORS permits only this workspace's exact origins.

## Existing photos

Copy old files into this directory's `uploads/` using a secure transfer.
That folder is excluded from Git and publishing; keep a backup.

- Preview: `python upload_old_photos.py`
- Migrate: `python upload_old_photos.py --apply`

Migration never deletes local files or overwrites cloud objects. It compares
SHA-256 hashes of existing/uploaded objects and fails on mismatches. Keys stay
unchanged, so no database rewrite is needed. Reads fall back to local files only
when the cloud object is genuinely missing, not on authentication/network errors.
Finish migration before redeploying; legacy local files alone are not durable.

## Deployment gate and verification

Do not publish from a task fork. The Reserved VM target and single-worker
production commands are configured, but nothing has been published.
After merge and with approval, use one Reserved VM, not Autoscale; select
the closest offered geography to Mumbai before first
publishing. Recheck pricing in Publishing before approval. Documentation on
2026-11-28 lists the smallest shared VM (0.5 vCPU / 2 GiB) at $20.80/month,
excluding additional usage charges:
https://docs.replit.com/billing/aug-cloud-billing-updates

The supplied icons were absent. The included 192px and 512px PNGs were resized
from the existing companion icon.

Use a disposable Supabase staging project with the same schema for write checks.
Never import the uploaded shop `.db`, create test sales in the real shop, change
its location, or pair its real Telegram bot just for a test.

Check health, owner login, owner-only worker/menu writes, GPS/photo clock-in,
single and batch sales, duplicate `client_id`, clock-out, and timed analytics.
Upload a staging photo, restart the service and fetch it as owner/uploader;
another worker must get 404. Confirm stranger silence before and after bot
pairing using a dedicated test bot. Check `/`, `/health`,
`/manifest.webmanifest`, `/sw.js`, both icon sizes and
`/.well-known/assetlinks.json` over production HTTPS once publishing is approved.

Local contract tests use a temporary empty SQLite database only, explicitly
disable required-database mode and never read configured shop credentials.
They do not prove Supabase connectivity, cloud persistence or Telegram delivery.

Run `python preflight.py` for read-only live connection/owner checks, private
bucket configuration, Telegram `getMe` (never message polling), signing-key
configuration and timezone. It emits pass/fail diagnostics, not secret values.

Run `python verify_cloud_photo.py` to exercise photo upload/download and
owner/uploader-only access across two fresh processes using the actual bucket
and temporary, isolated attendance records. It removes its random test object
and never writes to the live shop database.
