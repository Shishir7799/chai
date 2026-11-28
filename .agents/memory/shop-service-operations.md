---
name: Shop service operations
description: Preserve the existing shop service and avoid unintended database or storage replacement.
---
The original shop uses Supabase Postgres. A workspace-managed database is never an acceptable substitute, even when it is already available.

**Why:** The user's deployment brief explicitly requires preserving the existing Supabase shop and its business data.

**How to apply:** Use an explicit shop connection override when the platform reserves `DATABASE_URL`, and refuse non-Supabase connections. Keep SQLite limited to disposable, isolated contract checks; do not describe those as live verification.

Prefer the full Supabase session-pooler connection string when the direct hostname is IPv6-only.

**Why:** This workspace could resolve the direct Supabase host only to IPv6 but could not open an IPv6 socket (`EAFNOSUPPORT`). A direct connection could not reach the database even though the secret existed.

**How to apply:** Request the pooler URL securely. Do not rewrite the host in the existing secret: the pooler's username also differs. Treat credential existence as distinct from a successful connection.

Use a private Supabase Storage bucket for shop photos, with server-only credentials and authenticated API delivery. Retain existing photo keys during migration.

**Why:** This keeps photos in the user's existing provider without changing API shapes or exposing attendance photos publicly.

**How to apply:** Never place service-role credentials in the Expo bundle. Legacy local reads are a migration bridge, not durable storage. Do not silently fall back to local writes during provider failures.

Live write checks need a disposable staging Supabase project and a dedicated test Telegram bot.

**Why:** Artificial sales, shifts, worker records and Telegram pairing can alter real shop operations.

**How to apply:** Isolated contract tests can establish API behavior, but separately report that production HTTPS, cloud photo restart durability and actual Telegram delivery remain unverified until checked safely.
