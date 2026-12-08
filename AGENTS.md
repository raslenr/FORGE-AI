# 1click — mandatory project instructions

Before changing product behavior, pricing, entitlements, AI usage, provider choices, financial assumptions, launch priorities or customer workflows, read **`docs/1CLICK_TUNISIA_LAUNCH_PLAN.md`**. It is the authoritative implementation and financial master plan supplied by the product owner.

## Non-negotiable business rules
- Tunisia first; hybrid self-service AI SaaS plus optional managed service; initial operating budget 2,000 DT.
- Monthly subscription prices: Basic 249 DT, Pro 499 DT, Ultra 899 DT, before applicable VAT.
- Preserve Supabase IDs: `starter` = Basic, `growth` = Pro, `pro` = Ultra.
- Exact quotas: Basic 1 workspace / 1 social channel / 12 posts / 10 successful AI video seconds; Pro 1 / 2 / 20 / 24; Ultra 1 / 3 / 30 / 48.
- Internal monthly direct-cost targets: 35 DT / 70 DT / 140 DT. These are cost-control targets, not customer charges or guaranteed invoices.
- Provider strategy: fal.ai primary, Runway backup, Google Veo and MiniMax specialist options; dynamic model pricing, server-side adapter, no hardcoded permanent provider prices.
- Failed provider requests do not consume successful-output quota. Reserve usage idempotently, settle actual cost, and release unused reservations.
- No publishing, scheduling, campaign launch or advertising spend without explicit customer approval. Premium generation requires explicit customer cost confirmation.
- All eight existing agents remain: CMO, Market Intelligence, Brand Strategist, Social Media Director, Creative Director, SEO & Content, Performance Marketing, Growth Analyst & Auditor.
- Auditor distinguishes verified facts from assumptions; never fabricate business metrics or results.

## Preservation and engineering rules
- Preserve the existing homepage and 3D AI universe, authentication, workspace model, dashboard modules and existing customer data.
- Do not reset Git history, force-push, overwrite local uncommitted work, or delete backups.
- Use the existing normal Supabase production project; do not create a paid Supabase branch.
- Keep tenant isolation and RLS. Never expose provider/service-role keys to the browser.
- Move production workspace persistence from local JSON to Supabase; do not silently use JSON as production storage.
- Use small, reviewable changes and run `pnpm run lint` and `pnpm run build`.
- Do not buy API credits, enable paid provider commitments, deploy, publish, or spend advertising money without explicit owner approval.
- Do not invent new plan prices, quotas, add-ons or annual discounts. Update the master plan and obtain owner approval before changing any commercial terms.

## Supabase source-of-truth requirements
- Customer workspace profiles and records must use Supabase PostgREST with the verified customer's access token; let RLS enforce membership. Do not add local JSON persistence for customer data.
- Production must fail closed if Supabase URL/keys are missing; local JSON is development-only.
- Generated files belong in the private `workspace-assets` bucket under `<business UUID>/<asset UUID>`; return workspace-authorized API URLs or short-lived signed URLs, never public bucket URLs.
- AI work must be reserved and claimed idempotently through the server-only Supabase RPCs. A successful output consumes quota; failed work releases it. Do not record unknown provider cost as zero or as measured cost.
- Platform admin settings live in server-only `platform_settings`; subscription plans are read from `subscription_plans`. Only activation may be changed in the admin UI; approved prices and quotas are locked.
- Use `pnpm run test:supabase` and `pnpm run test:workspace-store` with a dedicated test account/workspace to verify membership, RLS CRUD, optional cross-tenant isolation, the plan catalogue and the actual server store adapter. Use `pnpm run migrate:workspace-json` only after backing up local `data`; it must never delete source files or overwrite non-empty remote profile data.
