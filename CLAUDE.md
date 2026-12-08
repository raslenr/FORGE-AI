# 1click Claude Code instructions

Read `AGENTS.md` and `docs/1CLICK_TUNISIA_LAUNCH_PLAN.md` before making project changes. Treat them as mandatory product and engineering constraints.

Preserve existing work. Do not run destructive Git commands or overwrite uncommitted files. Work in small reviewable steps, explain intended changes, and validate with `pnpm run lint` and `pnpm run build`.

The approved business model, prices, quotas, cost targets, provider strategy and customer-approval gates are defined in the master plan. Do not substitute another pricing model or invent entitlements.

Nothing may be published, scheduled, launched or spent on advertising without explicit customer approval. Never expose provider credentials in the frontend. Use the existing normal Supabase project and preserve the existing plan IDs, homepage, 3D AI universe, auth, workspace model and eight agents.

Supabase is the production source of truth: customer workspace data uses the verified user access token and RLS; private generated assets use the workspace-assets bucket; AI jobs and plan quota reservations use server-only RPCs; admin controls use server-only platform_settings; plan prices/entitlements come from subscription_plans. Never use local JSON for production workspace data. Test with pnpm run test:supabase and only import legacy JSON after backup.
