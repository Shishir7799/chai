---
name: API code generation
description: Avoid duplicate names when generating request schemas and TypeScript types.
---
Do not export both inferred Zod request-schema names and generated TypeScript request-body names from the same barrel.

**Why:** Orval can emit both under identical names and append wildcard exports during regeneration. A manual barrel-only fix is overwritten on the next codegen run.

**How to apply:** Keep schema-only Zod output with automatic index generation disabled. Frontend generated schemas remain the source for client types. Re-run the full codegen command when changing API contracts so its library typecheck catches naming collisions.
