# Free cloud deployment (Render + Supabase + Telegram webhook)

₹0/month target. Nothing here has been deployed; this is the approved runbook.
The backend is the existing FastAPI app, unchanged in behavior except scheduling
and startup (see `README.md`).

## Architecture

```
Android PWA / Expo app ──HTTPS──▶ Render free web service (FastAPI, 1 worker) ──▶ Supabase Postgres
                                            │                                     └▶ private Storage bucket
                                            ▲
        Telegram ──POST /telegram/webhook/<webhook-secret>──┘
        cron-job.org ──GET /internal/tick (X-Tick-Key)──┘   every 5 min, 06:00-22:00 IST
```

- Scheduler state (`missalert:<user_id>`, `last_summary_date`) lives in the existing
  `settings` table and is written only after Telegram confirms delivery, so a failed
  send retries on the next tick. A crash between send and marker write can at worst
  duplicate one message.
- Telegram uses a webhook. The legacy polling thread only runs with
  `CHAI_TELEGRAM_POLLING=1` and never when a webhook secret is set.
- Startup does not create tables, migrate or seed unless `CHAI_INIT_DB=1`
  (fresh staging database only).

## Free-tier facts and limits (recheck before launch)

Render free (source: https://render.com/docs/free):
- Spins down after **15 idle minutes**; the next request takes **~30–60 s** (cold start).
- 750 instance hours/month per workspace; 24/7 operation uses 730 h in a 30-day month
  and 744 h in a 31-day month.
- 0.1 CPU, 512 MB RAM, ephemeral disk (uploaded local files disappear; photos must stay in
  Supabase Storage).
- Free TLS and `onrender.com` subdomain; no native cron, no persistent disk.
- Render may suspend services that generate excessive service-initiated traffic.
- **Free hosting has no uptime guarantee.** This is not a paid production SLA. The scheduled
  ticks only wake the service during shop hours (06:00-22:00 IST).

Supabase free: 500 MB database, 1 GB storage, 5 GB egress; the project **pauses after one week
of inactivity** (the 5-minute tick activates it); no automatic backups. Edge Functions are not
used. Source: https://supabase.com/pricing.

cron-job.org free: 1-minute minimum interval, 30 s request timeout, custom headers, no card.
Source: https://cron-job.org/en/faq/

Cost: **₹0/month** with the free plans above and the user's existing Supabase project. No payment
method is required for Render or cron-job.org. Do not upgrade or add paid resources.

## Installable Android app (Expo EAS)

The Expo client can be built as a directly installable APK in Expo's cloud, so the laptop does
not need to stay on. The `frontend/eas.json` preview profile produces an APK; the
production profile produces an AAB for Google Play. Expo's Free plan currently includes up to
15 Android builds per month, with a low-priority queue; check
https://expo.dev/pricing for current limits. A Google Play developer account is not free, so
use the APK for no-cost direct installation.

After the API is deployed and its HTTPS URL is available:

1. Create/sign in to a free Expo account at https://expo.dev.
2. From `frontend`, run `npx eas-cli login`.
3. Run `npx eas-cli init` once to link this app to your Expo account.
4. Run `npx eas-cli build --platform android --profile preview`.
5. Open the completed build link on the Android phone and install the APK. Android may ask you
   to allow installation from that browser; only install APKs you built and trust.
6. In Chai Shop Manager, connect to `https://<service>.onrender.com/api` and sign in with the
   existing shop account.

The APK is the app, not the shop backend: the Render service and existing Supabase project must
be deployed and available for live data. The app can queue sales offline, but live reads and
other server actions need an internet connection.

## Environment variables

Set in Render → Environment (secrets are entered there, never committed):

| Name | Value |
| --- | --- |
| `PYTHON_VERSION` | `3.12` |
| `CHAI_REQUIRE_DB` | `1` |
| `CHAI_TZ` | `Asia/Kolkata` |
| `CHAI_READ_ONLY` | `0` |
| `CHAI_INIT_DB` | `0` (never `1` on the live shop) |
| `CHAI_BOT_ENABLED` | `0` |
| `CHAI_TELEGRAM_POLLING` | `0` |
| `CHAI_PHOTO_STORAGE` | `supabase` |
| `CHAI_PHOTO_BUCKET` | `chai-photos` |
| `CHAI_DATABASE_URL` | secret — existing Supabase connection (session pooler if IPv6-only) |
| `CHAI_SECRET_KEY` | secret — **keep the existing value** so sessions stay valid |
| `CHAI_OWNER_PASSWORD` | secret — existing owner password (does not reset it) |
| `SUPABASE_URL` | secret — project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | secret — server-only; never in the mobile bundle |
| `TELEGRAM_BOT_TOKEN` | secret — existing bot token |
| `TELEGRAM_SETUP_CODE` | secret — owner pairing code |
| `TELEGRAM_WEBHOOK_SECRET` | secret — `[A-Za-z0-9_-]{1,256}`, new random value |
| `TICK_KEY` | secret — new random value for the scheduler |
| `CHAI_CORS_ORIGINS` | optional — exact browser origins, comma separated |

Generate the two new values locally, for example:
`python -c "import secrets; print(secrets.token_urlsafe(32))"`.

## Deploy (requires the owner's accounts and explicit approval)

1. Push this repo to a private GitHub repository (or connect Render to the existing one).
2. Render → New → Blueprint → select the repo. `render.yaml` creates one free web service in
   Singapore (closest offer to Mumbai). Enter the secret values when prompted.
3. First build runs `pip install -r requirements.txt`; start is `python start.py`; health check
   is `/api/health`.
4. Confirm `https://<service>.onrender.com/api/health` returns `{"ok": true}`.
5. Set the Expo Connect screen / installed PWA to the new origin (PWA is served by the backend
   itself; Expo uses `https://<service>.onrender.com/api`).

## Telegram webhook (one time)

Before registering, stop every other consumer: any laptop running `start.py`/`uvicorn`,
the legacy polling thread, and any old deployment. Telegram delivers updates to one
webhook only; a leftover poller silently steals them.

From a machine that has the production `.env` (or the variables exported):

```
python set_webhook.py https://<service>.onrender.com
```

It registers `https://<service>.onrender.com/telegram/webhook/<TELEGRAM_WEBHOOK_SECRET>` with the
same value as `secret_token`, `allowed_updates=["message"]`, and `drop_pending_updates=true`, and
prints no token or secret. Then the owner sends `/start <TELEGRAM_SETUP_CODE>` once and checks
`/today`, `/workers`, `/cash`. Strangers stay silent.

## Scheduled tick (cron-job.org, free)

- URL: `https://<service>.onrender.com/internal/tick`
- Method: `GET`
- Header: `X-Tick-Key: <TICK_KEY>` (preferred; `?key=` also works but leaks into logs)
- Schedule: every 5 minutes, only 06:00–22:00 IST. Set the job timezone to
  `Asia/Kolkata`; the 21:00 summary is inside this window, and outside it there is
  no shift activity to check.
- Timeout: 30 s (a cold start can exceed this; the next run retries)
- Treat 2xx as success; email on repeated failures

Effects per tick: one missed-photo alert per worker per 60 minutes (worker on shift with no
verified clock-in/hourly photo for 70+ minutes), and the daily summary once per IST date after
21:00. Both markers are persisted in `settings` only after delivery, so a failed send
retries on the next tick; duplicate ticks and restarts do not resend delivered messages.

## Uptime monitoring (intentionally omitted)

Do not add a 24/7 uptime pinger. Probing `/api/health` around the clock keeps the free service
from ever spinning down, which defeats the 06:00-22:00 IST tick window and pushes usage to
~730 h in a 30-day month and ~744 h in a 31-day month — the entire free allowance, leaving no
headroom for redeploys. The 5-minute ticks already wake the service during opening hours, and
Render free has no SLA either way: a monitor would report downtime, not prevent it.

## Verification after deploy

- Health, owner/worker login, menu, single + batch sales, duplicate `client_id`, clock-in photo,
  clock-out, analytics.
- Photo bytes as owner and uploader; another worker must get 404; anonymous 401.
- Telegram: owner commands work; stranger gets no reply; wrong path/header rejected.
- `/internal/tick` with wrong key → 404; two ticks → one summary; missed-photo alert only once.
- PWA installs from the production origin; Expo connects to `<origin>/api`.
- With the laptop off and the phone on mobile data, sales still work (offline queue syncs later).

## Backup and recovery

Supabase free has no automatic backups. Weekly manual path (outside the repo):

```
pg_dump --no-owner --no-privileges "$CHAI_DATABASE_URL" -f chai-backup-$(date +%F).sql
```

Download photo objects from the private bucket (dashboard or storage API) to the owner's disk.
Restore by creating a new Supabase project, `psql < backup.sql`, re-uploading photos under the
same keys, and re-entering the connection string and keys in Render. Never commit dumps,
`.env`, `uploads/` or `*.db`.

## Rollback

Keep the previous Render deploy; use Render's rollback to the last working commit. Nothing in
this setup writes schema at startup (`CHAI_INIT_DB=0`), so a rollback does not migrate data.

## Known limitations

- Cold starts of 30–60 s after idle; the PWA/Expo will look slow on the first request.
- Single worker only; the scheduler and webhook assume one process for dedupe fairness (settings
  rows still make duplicates safe).
- No push notifications; alerts go to Telegram.
- No prebuilt APK is committed; create one from the Expo `preview` profile above. The browser
  PWA remains available from the production API origin.
- Render free is explicitly not a production SLA; availability depends on the free tier.
