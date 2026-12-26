# Original Chai Shop service

This directory preserves the supplied FastAPI API and single-page dashboard.
It replaces the generated Express runtime and must never use the template's
database. The managed API workflow uses this service in read-only preview mode.
The live Supabase owner login, menu/worker reads and analytics have been verified.
No production deployment has been made. See `VERIFICATION.md` for exact scope.

## Configuration

Set sensitive values as Render environment variables (or Replit Secrets inside
the original workspace); never chat or checked-in `.env` files.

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
- `TELEGRAM_WEBHOOK_SECRET`: secret path/token for the Telegram webhook
  (`[A-Za-z0-9_-]{1,256}`). `TICK_KEY`: secret for `GET /internal/tick`.
  Both can be left blank locally; the endpoints then fail closed (404).
- `CHAI_INIT_DB=1`: only for a fresh, empty database. It enables table
  creation, the small `migrate()` and owner/target seeding. Leave it unset or
  `0` for the existing shop: normal startup never writes schema or seeds data.
- `CHAI_TELEGRAM_POLLING=1`: opt-in legacy 3-second command poller. Leave `0`
  in production; the webhook is used instead and disables polling when set.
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

Build: `pip install -r backend/shop/requirements.txt`

Run from this directory:
`CHAI_REQUIRE_DB=1 python -m uvicorn main:app --host 0.0.0.0 --port 8000`

For artifact-assigned ports, `python backend/shop/start.py` uses
`PORT`, defaults to 8000 and always runs exactly one worker without reload.
Startup is side-effect free; for a brand-new local database only, set
`CHAI_INIT_DB=1` once to create tables and seed the owner/daily target.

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

Telegram runs by webhook: `POST /telegram/webhook/<TELEGRAM_WEBHOOK_SECRET>`
requires the matching `X-Telegram-Bot-Api-Secret-Token` header. Register it once
with `python set_webhook.py https://<service>.onrender.com`. Scheduled work is
pulled by `GET /internal/tick` with `X-Tick-Key` (or `?key=`); it persists
dedupe markers in `settings` only after Telegram confirms delivery, so a
failed send is retried on the next tick. Free Hosting, limits and the full
runbook are in `DEPLOYMENT.md` (Render free, cron-job.org, backup).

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

## Render Free deployment

`render.yaml` at the repository root is the deployment blueprint: one web
service on Render's **free** plan in Singapore, built from this directory.
Nothing deploys by itself; the Blueprint must be created manually after
approval. No production deployment has been made.

Free-tier facts that shape this setup (recheck before launch):

- **Cold starts:** a free service spins down after 15 idle minutes and needs
  roughly 30-60 seconds to wake. The first PWA load, Telegram webhook delivery
  or scheduled tick after idle is slow; Telegram retries webhooks and the
  scheduler tries again at its next interval.
- **750 instance-hours/month:** one always-on service uses 730 hours in a
  30-day month and **744 hours in a 31-day month**. A second free service or
  overlapping deploys can exhaust the pool and suspend all services until the
  next month. Run one free copy only.
- **No uptime guarantee:** Render's free plan has no SLA and is explicitly not
  a production guarantee. Do not add a 24/7 uptime pinger: it would keep the
  service awake around the clock, defeat the 06:00-22:00 IST tick window and
  push usage to the full ~744 h/month allowance. The 5-minute ticks already
  wake the service during opening hours.
- **Ephemeral disk:** all data stays in Supabase Postgres and photos in the
  private Supabase Storage bucket. Production must never use SQLite.

### Steps (manual, after approval)

1. Push this repository to a private GitHub repository.
2. Render dashboard -> New -> Blueprint -> select the repo; confirm service
   `chai-shop-api`, free plan, Singapore region.
3. Enter the secrets marked `sync: false` in the dashboard:
   `CHAI_DATABASE_URL`, `CHAI_SECRET_KEY`, `CHAI_OWNER_PASSWORD`,
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`,
   `TELEGRAM_SETUP_CODE`, `TELEGRAM_WEBHOOK_SECRET`, `TICK_KEY`.
4. Deploy; wait for `https://<service>.onrender.com/api/health` to return
   `{"ok": true}`.
5. Stop any laptop or old backend running this API (including the legacy
   poller) before registering the webhook — Telegram allows only one updates
   consumer. Then register it with
   `python set_webhook.py https://<service>.onrender.com` and pair the owner
   chat with `/start <TELEGRAM_SETUP_CODE>`.
6. Create the cron-job.org job:
   `GET https://<service>.onrender.com/internal/tick`, header
   `X-Tick-Key: <TICK_KEY>`, every 5 minutes only between 06:00 and 22:00 IST
   (job timezone `Asia/Kolkata`), 30 s timeout.

`start.py` is the production entry point (single worker, `PORT` supplied by
Render) and `gateway.py` mounts the API under `/api`, which is what the health
check above targets. Backup, rollback and the full runbook are in
`DEPLOYMENT.md`.

### Post-deploy verification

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
