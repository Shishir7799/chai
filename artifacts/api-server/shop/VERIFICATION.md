# Shop connection verification

Date: 2026-11-28. No real shop records were created, changed or removed.
The working preview is explicitly read-only; Telegram polling is disabled.
The user approved finishing this work as verified deployment preparation and
handing off production launch and real Telegram pairing/delivery separately.

| Requested check | Result | Scope |
| --- | --- | --- |
| `/health` returns `{"ok": true}` | PASS | Running FastAPI preview and development HTTPS proxy |
| Existing owner login | PASS | Actual mobile generated client against live Supabase; password and tokens never logged |
| Worker/menu access and clock-in/sales/batch/clock-out | PASS, isolated | Temporary empty database; no worker or sale was added to the real shop |
| Duplicate batch returns `duplicate` | PASS, isolated | Original sales code; same `client_id` retried |
| Durable private photos after restart | PASS | Actual Supabase bucket, POST/GET photo APIs and two fresh processes; attendance records were temporary and isolated |
| Owner/uploader-only photo access | PASS | Owner/uploader got exact bytes; another worker got 404; anonymous got 401 |
| Photo-test cleanup | PASS | Random test cloud object deleted and confirmed missing; no live database records |
| `/analytics/home` | PASS | Live Supabase, HTTP 200, 85 ms through the mobile generated client |
| Manifest, service worker, 192/512 icons, assetlinks | PASS | Correct content types over development HTTPS; worker scope `/`; assetlinks `[]` |
| Original login page renders | PASS | Screenshot at `/api/`; original `/login` route also verified |
| India timezone | PASS | UTC+05:30 using packaged tzdata |
| Database-required guard | PASS | Missing database, SQLite in required mode, and non-Supabase hosts rejected |
| Telegram token | PASS | Real `getMe` only; no message polling or pairing side effects |
| Telegram stranger silence and setup authorization | PASS, isolated | Unauthorized chats silent before/after setup; only authorized chat dispatched; no real pairing or alert delivery |
| Expo browser CORS | PASS | Exact preview origin allowed, unrelated origin denied |
| Read-only preview | PASS | Login and reads allowed; mutations rejected in isolated contract checks; database sessions use read-only transactions |
| Project type checks | PASS | `pnpm run typecheck` |
| Isolated regression checks | PASS | Five checks in `python test_contract.py` |
| Reserved VM publishing and production HTTPS | NOT RUN | Task forks cannot publish; production price approval is still outstanding |
| Actual owner Telegram pairing and delivery | NOT RUN | Real bot was unpaired when checked; preview deliberately does not poll it |

## Deployment status and handoff

No production URL exists. The API service has a single-worker production
launcher and a Reserved VM target, but configuring these does not publish it.
The original standalone PWA remains in this directory; the combined project's
root remains the user's chosen Expo companion.

Current documented minimum Reserved VM price is **$20.80/month** for a shared
0.5 vCPU / 2 GiB machine, before additional usage charges. Recheck the actual
Publishing estimate and obtain approval in the main project before incurring
cost. Source: https://docs.replit.com/billing/aug-cloud-billing-updates

The main-project launch must select the closest offered geography to Mumbai,
confirm one process/worker, validate production HTTPS and the mobile server
address (`<production HTTPS origin>/api`), and verify real Telegram authorization
with the owner. Do not infer any of those from development-preview success.
