---
name: Mobile app scope
description: Clarified mobile output and original shop service constraints.
---
The user explicitly chose “Create Expo mobile app” when asked to resolve the conflict between the selected mobile output and the attached unchanged-PWA deployment brief.

**Why:** The supplied brief describes a working FastAPI/plain-JavaScript app, but the current requested output is a new native mobile app.

**How to apply:** Build a native companion using the original shop API semantics. Do not reinterpret this choice as permission to migrate the existing Supabase database, alter sale deduplication, or change owner/worker access rules. The original brief requires Supabase Postgres, India time, and no secrets in chat.
