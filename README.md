# 1click

**Your business deserves a full marketing team.**

1click is a Tunisia-first AI marketing workspace with eight coordinated specialists, a self-service SaaS subscription model and optional managed services.

## Product source of truth

Read [`docs/1CLICK_TUNISIA_LAUNCH_PLAN.md`](docs/1CLICK_TUNISIA_LAUNCH_PLAN.md) before changing pricing, quotas, AI provider choices, costs or customer workflows. Root [`AGENTS.md`](AGENTS.md) and [`CLAUDE.md`](CLAUDE.md) contain mandatory engineering rules.

Approved monthly subscriptions:
- Basic — **249 DT**: 1 workspace, 1 social channel, 12 posts, 10 successful AI video seconds.
- Pro — **499 DT**: 1 workspace, 2 social channels, 20 posts, 24 successful AI video seconds.
- Ultra — **899 DT**: 1 workspace, 3 social channels, 30 posts, 48 successful AI video seconds.

Supabase IDs remain `starter`, `growth`, `pro` respectively. Nothing is published, scheduled or spent on advertising without explicit customer approval.

## Stack

- React, TypeScript and Vite frontend.
- Express 5 server.
- Supabase Auth, Postgres, RLS and private Storage.
- OpenAI-compatible AI interface; the local development default is the existing FreeLLMAPI-compatible endpoint.

## Local development

Requirements: Node.js 24+, pnpm 10.28.2.

```powershell
pnpm install
Copy-Item .env.example .env
```

Configure the local `.env`:
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` for customer Auth and RLS-scoped workspace storage.
- `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`) for server-only workspace provisioning, AI job RPCs, private asset upload and admin settings. Never expose this key in frontend variables.
- `API_KEY`, `API_BASE_URL` and `AI_MODEL` for the OpenAI-compatible AI service.
- Admin credentials and independent 32+ character secrets for the Admin Command Center.

Start the frontend and server:

```powershell
pnpm run dev
```

The Vite client proxies `/api` to the Express server. Check `/api/health` for server status and the reported storage backend.

## Supabase workspace storage

Production workspace profile and record operations use Supabase PostgREST with the signed-in customer's access token. RLS policies enforce membership; production never falls back to local JSON. Admin settings, AI job accounting and private generated assets use server-only Supabase credentials.

Existing local JSON files are not deleted automatically. To import them after backing up the `data` directory:

```powershell
pnpm run migrate:workspace-json
```

The importer only matches existing Supabase business UUIDs, preserves source files, avoids overwriting non-empty remote profiles, and skips duplicate record IDs.

## Supabase development smoke test

Set these local-only variables in `.env` using a test user and workspace:
- `ONECLICK_TEST_EMAIL`
- `ONECLICK_TEST_PASSWORD`
- Optional `ONECLICK_TEST_WORKSPACE_ID` if the test account has multiple workspaces; otherwise the first membership is selected.
- Optional `ONECLICK_TEST_OTHER_WORKSPACE_ID` for cross-tenant isolation testing.

Then run:

```powershell
pnpm run test:supabase
pnpm run test:workspace-store
```

The first command signs in with the test account, verifies membership and profile reads, creates/reads/updates/deletes one temporary report record through the authenticated RLS path, optionally checks another workspace is invisible, and verifies the Basic/Pro/Ultra catalogue. The second exercises the actual server/store.ts adapter against Supabase for profile reads and record create/list/get/update/delete.

For local AI testing without creating a paid subscription, set `ONECLICK_DEV_ALLOW_UNPAID_AI=true` only in local development. Do not enable it in production. Successful post drafts consume the plan post quota; failed jobs release the reservation. Provider cost is not reported as measured until the configured provider supplies a verified cost value.

## Validation

```powershell
pnpm run lint
pnpm run build
```

`pnpm run test:supabase` requires the test credentials above and performs temporary writes that it cleans up. Use a dedicated development/test workspace whenever possible.
