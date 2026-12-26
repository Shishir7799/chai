# Chai Shop Manager

An Expo mobile companion for an existing Indian chai shop management service.

## Mobile companion

- The Expo mobile app is in `frontend/`; the FastAPI service is in `backend/shop/`.
- Run the managed `frontend: expo` workflow for the mobile app.
- `pnpm --filter @workspace/chai-shop run typecheck` checks the mobile app.
- The uploaded FastAPI project is the reference for the existing shop API, not a request to migrate its Supabase database.
- The user explicitly selected a new Expo app instead of deploying the plain-HTML PWA unchanged.
- Demo data must always be labeled. Live-mode failures must never fall back to demo data.
- Shop sales retain their original `client_id` and sale time when retried through `/sales/batch`.
- Keep the original Supabase database, owner/worker access rules, and India timezone semantics.
- Never include uploaded `.db` files or credentials in app assets or published source.
- Live shop server hosting, durable photo storage, and Telegram service verification are separate from the native client. No production deployment has been made.
- The restored original FastAPI source and its operational instructions are in `backend/shop/`. Its storage and access contracts have only been checked with isolated test data.
- The managed API workflow now runs FastAPI with `/api` prefix support. Development is read-only and disables Telegram polling so preview cannot change live shop records.
- Use `CHAI_DATABASE_URL` for the existing Supabase connection when Replit reserves `DATABASE_URL`. Never run the template Drizzle schema push against the shop.
- Run isolated shop contract checks with `cd backend/shop && python test_contract.py`; these never verify real Supabase, cloud restart persistence, or Telegram delivery.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — managed FastAPI preview (assigned `PORT`, read-only)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Do not run the template Drizzle schema push for this shop.
- Required shop env: `CHAI_DATABASE_URL` — existing Supabase session-pooler connection; see `backend/shop/README.md` for storage and bot configuration.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

_Populate as you build — non-obvious choices a reader couldn't infer from the code (3-5 bullets)._

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
