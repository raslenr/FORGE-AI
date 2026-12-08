# 1click — Tunisia Launch & Implementation Plan

**Status:** product specification committed to the implementation branch; this document is not a claim that every integration is already live.  
**Business model:** hybrid SaaS + optional managed marketing service  
**First market:** Tunisia  
**Initial operating budget:** 2,000 TND  
**Product promise:** “Your business deserves a full marketing team.”

## 1. Product decision

1click is a coordinated AI marketing department for small businesses. It researches, plans, writes, designs, prepares video and advertising creatives, and reports on verified performance. Customers can use the SaaS directly or pay for optional human-assisted service.

The product sells finished, useful marketing work—not unlimited AI messages and not guaranteed sales.

### Non-negotiable governance

- No post, campaign, schedule, account change, or ad spend may be executed without the required explicit customer approval.
- Preparing a campaign draft is not permission to launch it.
- Premium generation must show its estimated customer credit cost before execution and require confirmation if it exceeds included plan allowances.
- The Growth Analyst & Auditor must distinguish supplied facts, verified external evidence, assumptions, hypotheses, and recommendations. Never invent customers, sales, reach, conversion rates, competitor research, prices, or campaign results.
- Advertising spend is separate from the 1click subscription and is paid by the customer to the advertising platform.
- API keys remain server-side. No provider secret is returned to the browser.
- The existing homepage, 3D AI universe, eight agents, authentication, workspace model, dashboard modules, and Basic/Pro/Ultra plan identifiers must be preserved.

## 2. Existing product foundation

The existing application is React + Vite + TypeScript with an Express server. Supabase production project: `1click-production` (`aruwcyhsexkhdlysasnm`).

The inspected production schema already contains:
- `businesses`, `business_memberships`, `platform_admins`
- `subscription_plans`, `subscriptions`, `payments`
- `expenses`, `usage_events`
- `workspace_profiles`, `workspace_records`
- `invoices`, `billing_webhook_events`

All listed public tables had RLS enabled at the time of inspection. The five recorded production migrations include tenant workspace storage and billing/onboarding foundations. Existing plan IDs are retained; do not create duplicate billing tables.



### Production reconciliation findings (read-only, 8 December 2026)

The live Supabase project currently reports plan IDs `starter`, `growth`, and `pro`, with stored monthly prices 19, 49, and 99 TND. The inspected GitHub admin defaults instead use `basic`, `pro`, and `ultra` with prices unset. These are not the same identifiers or commercial configuration. Do not rename, delete, overwrite, or seed plans automatically. Before billing work, explicitly map the existing live subscriptions and entitlements to the intended Basic/Pro/Ultra offer, preserving all existing customer references.

There is also a migration-history discrepancy: Supabase reports a tenant-storage migration version `20261201214138`, while the checked Git branch contains a similarly named migration file `20261201220000_create_tenant_workspace_storage.sql`. Reconcile the migration ledger and repository history before applying any further migration. Do not resolve this by resetting or replaying production migrations.

The production database currently has one business, one membership, one workspace profile, and no workspace records or usage events. This is a read-only snapshot, not a permanent count.

The important implementation gap is that `server/store.ts` still persists workspace data in local JSON files, while the marketing API routes call that store. Admin provider credentials are encrypted in local admin JSON, but the admin API explicitly says they are not yet wired into the live mission model router. Subscription/payment tables exist, but this does not prove checkout, verified webhook processing, or recurring billing is complete.

**Migration discipline:** this branch contains a reviewable migration file. Do not apply it to production until it has been reviewed, tested against a development database, and explicitly approved.

## 3. Eight-agent operating model

| Agent | Responsibility | Required output |
|---|---|---|
| CMO | Owns strategy, goals, priorities, and coordination | Marketing brief and approved strategic direction |
| Market Intelligence | Competitors, market, audience, local demand, keywords and trends | Evidence-backed research with sources and confidence |
| Brand Strategist | Positioning, value proposition, tone, messaging and identity | Brand rules and campaign direction |
| Social Media Director | Channels, content pillars, calendar and social copy | Monthly social plan and draft calendar |
| Creative Director | Visual concepts, image/video briefs and creative quality | Image/video briefs and generated creative drafts |
| SEO & Content | SEO, website copy, blogs, captions and content | SEO plan and content drafts |
| Performance Marketing | Meta/Google/TikTok campaign structure, audiences, copy and KPIs | Advertising drafts and budget proposals—not live campaigns |
| Growth Analyst & Auditor | Fact checking, consistency, cost review and performance analysis | Audit findings and reports based only on evidence |

All agents share one workspace context: business profile, brand guidelines, approved strategy, customer restrictions, prior work, usage limits, and approvals. The CMO orchestrates the work; the Auditor checks it before it is presented as ready.

## 4. Tunisia launch plans and limits

Prices below are proposed launch prices in TND, before applicable taxes. Confirm tax and invoicing treatment with a Tunisian accountant before public sale.

| Plan | Monthly price | Initial included limits |
|---|---:|---|
| Basic | 249 DT | 1 workspace, 1 social channel, 12 posts, 10 AI-generated video seconds, captions, images, calendar, basic report |
| Pro | 499 DT | 1 workspace, 2 social channels, 20 posts, 24 AI-generated video seconds, competitor research, brand consistency, campaign planning, detailed report |
| Ultra | 899 DT | 1 workspace, 3 social channels, 30 posts, 48 AI-generated video seconds, SEO, advanced analytics, priority generation, campaign drafts |

These are product quotas, not unlimited use. Video seconds count only when successful output is returned. Failed jobs release reservations. Short generated clips can be combined with customer footage, still images, transitions, captions and voiceover to produce longer edits.

### Optional managed services

- Assisted onboarding and brand setup: 149 DT one-time.
- Monthly human review and content refinement: +199 DT/month.
- Managed campaign preparation and optimisation: +299 DT/month.
- Custom brand identity: from 399 DT.

Keep managed-service capacity limited until actual human delivery hours and margins are measured.

### Additional credits (proposed, not yet enabled)

- 10 additional standard images: 15 DT.
- 1 additional standard 10-second video: 15 DT.
- 5 additional standard videos: 65 DT.
- Premium generation: quote from the selected model's current price and margin rules.
- Additional brand workspace: 49–99 DT/month.

Never enable these prices in checkout until actual provider costs, taxes, retries and payment fees are measured.

## 5. AI provider strategy

Use a provider adapter layer so model vendors can be changed without rewriting agents.

- Initial primary: fal.ai, subject to account/API access and pilot testing.
- Backup: Runway API, after a separate integration and price/quality evaluation.
- Future specialist options: Google Veo and MiniMax.
- Text and research: existing OpenAI-compatible server adapter initially; provider selection must remain server-side.
- Voice: ElevenLabs or a tested alternative.
- Audio: optional, only when requested by a customer deliverable.

Initial fal model candidates from the business-plan research:
- Economy images: FLUX Schnell.
- Standard branded images: Nano Banana.
- Premium image work: Nano Banana Pro.
- Economy video: MiniMax H3 Max Turbo.
- Standard video: MiniMax H3 Max.
- Higher-quality video: Kling v2.5 Turbo.
- Premium video: Kling v3 Pro.

Published example prices in the source plan included FLUX Schnell at $0.003/MP, Nano Banana at $0.0398/image, Nano Banana Pro at $0.15/image, H3 Max Turbo at $0.025/video-second, H3 Max at $0.05/second, Kling v2.5 Turbo at $0.07/second, and Kling v3 Pro at $0.14/second. These are planning references only—not hardcoded prices or guaranteed current quotations. Query the provider pricing API before estimating every job.

For illustration only, use 3.10 TND/USD until Finance updates the rate. Example six-second costs at those reference prices: H3 Max Turbo ≈0.465 DT, H3 Max ≈0.93 DT, Kling v2.5 Turbo ≈1.30 DT, Kling v3 Pro ≈2.60 DT, before retries, FX fees, taxes, storage and text processing.

### Routing tiers

- Economy: default for routine content.
- Standard: chosen when quality materially improves the deliverable and allowance permits it.
- Premium: explicit customer selection/confirmation only; never silently selected by an agent.

Never promise unlimited premium video.

## 6. Generation cost and credit controls

Every generation must follow this server-side sequence:

1. Authenticate the user and verify workspace membership.
2. Verify active plan, feature entitlement, remaining quota and per-workspace limits.
3. Resolve the selected provider/model and current provider price.
4. Calculate estimated provider cost, FX assumption, retry reserve and customer credit debit.
5. Show the estimate and obtain explicit confirmation for premium/over-limit work.
6. Reserve credits atomically using an idempotency key.
7. Submit the provider job and persist its ID/status.
8. Poll or receive the result; do not block a web request for a long video job.
9. Store the generated file privately and save asset metadata.
10. Settle actual usage, release unused reservation on success, or release the full reservation on failure.
11. Show output, actual cost/credits consumed, and remaining allowance.

A retry must not double-charge the customer. Provider queue wait time and failed requests must not be treated as successful output. Store both provider cost and customer credits separately; never confuse revenue with AI cost.

### Internal monthly direct-cost planning caps

| Plan | Direct-cost target | Guardrail |
|---|---:|---|
| Basic | 35 DT | Included quotas + credit reservation |
| Pro | 70 DT | Included quotas + credit reservation |
| Ultra | 140 DT | Included quotas + credit reservation |

Illustrative cost allocation:

| Cost category | Basic | Pro | Ultra |
|---|---:|---:|---:|
| Text AI and research | 5 | 10 | 20 |
| Images | 3 | 5 | 10 |
| Video | 12 | 30 | 65 |
| Voice/audio | 2 | 4 | 8 |
| Infrastructure/storage | 5 | 8 | 12 |
| Retries/operations | 8 | 13 | 25 |
| **Total target** | **35** | **70** | **140** |

These are planning caps, not measured invoices. Measure real usage in the pilot and revise plan quotas before scaling.

## 7. Financial scenarios (not forecasts)

Contribution before payment fees, applicable taxes, salaries, acquisition, administration and other fixed costs:

| Plan | Price | Direct-cost target | Contribution |
|---|---:|---:|---:|
| Basic | 249 DT | 35 DT | 214 DT |
| Pro | 499 DT | 70 DT | 429 DT |
| Ultra | 899 DT | 140 DT | 759 DT |

Illustrative 20-customer mix: 6 Basic, 10 Pro, 4 Ultra.
- Monthly subscription revenue: 10,080 DT.
- Estimated direct costs: 1,470 DT.
- Contribution before other expenses: 8,610 DT.

Illustrative mix of 3 Basic, 5 Pro and 2 Ultra customers: 5,040 DT monthly subscription revenue before tax and deductions.

A separate planning scenario assumes 600 DT/month fixed cash expenses (excluding founder salary and human managed-service delivery). Do not treat the resulting operating contribution as net profit or a hiring/spending commitment. Track retention, actual provider invoices, support hours, payment fees and customer acquisition before using forecasts.

## 8. Initial 2,000 DT operating budget

| Allocation | Budget |
|---|---:|
| AI API credits | 350 DT |
| Hosting, database and storage | 200 DT |
| Domain, email and monitoring | 100 DT |
| Payment integration and accounting consultation | 200 DT |
| Customer acquisition and demonstrations | 350 DT |
| Pilot onboarding and managed-service delivery | 400 DT |
| Emergency and usage reserve | 400 DT |
| **Total** | **2,000 DT** |

Do not buy the full API allocation on day one. Begin with 100–150 DT of credits, test controlled workflows, measure actual cost, and only top up when customer demand justifies it. This plan is a budget allocation, not permission to make purchases.

## 9. Payments and compliance

Evaluate Konnect for Tunisia. The source plan recorded indicative published fees of 1.3% for Tunisian cards/e-Dinar, 2.9% for international cards and 2 DT for bank transfer, with no setup/subscription fee. Verify current merchant terms directly before integration. Confirm whether the specific merchant account supports recurring tokenised billing; do not assume that a hosted payment session provides automatic monthly renewal.

Payment lifecycle:
1. Create a pending subscription/payment intent server-side.
2. Redirect to the gateway.
3. Receive webhook and verify signature/event with the provider server-side.
4. Enforce idempotency and record the event.
5. Only a verified successful payment activates the subscription and grants entitlements/credits.
6. Record invoice/receipt details in accordance with local requirements.
7. Failed, replayed or unverified webhooks never grant access or credits.

Advertising budget remains outside subscription billing. Confirm Tunisian VAT, e-invoicing, company and invoice obligations with a qualified local accountant before launch.

## 10. Supabase data architecture

Production already has workspace profiles/records, usage events, subscriptions, payments, invoices and billing webhook event tables. Reuse these. The review migration added alongside this document proposes only the missing AI job, usage-ledger, credit, asset, approval and publishing tables.

Security requirements:
- Every row is scoped to a business workspace.
- Membership is verified before every workspace API operation.
- RLS remains enabled; authenticated clients receive read access only where appropriate.
- Sensitive mutations are performed server-side after auth and membership validation.
- Provider keys and service-role credentials never reach the browser.
- Usage/credit ledgers are append-oriented and idempotent.
- Cross-tenant reads/writes must fail.
- Generated files are stored in private storage; serve them only after checking workspace membership.
- No JSON-file fallback may silently become production persistence.

## 11. Delivery sequence

### Phase 0 — Repository and production audit
- Compare local and remote Git state; preserve local changes and backups.
- Inspect existing migrations, RLS, auth, API routes, provider settings, approval routes and plan entitlements.
- Establish clean lint/build baseline.
- No production writes.

### Phase 1 — Durable tenant storage and AI foundation
- Move workspace profile and record persistence from local JSON to Supabase.
- Add AI jobs, idempotency, usage ledger, credit transactions and asset metadata.
- Add provider adapter and dynamic cost estimates.
- Add queue-safe job lifecycle and failed-job reservation release.
- Test tenant isolation with two separate workspaces.

### Phase 2 — Real AI production
- Wire server-side text/image/video/voice providers.
- Apply business profile and brand rules to every generation.
- Connect the eight existing agents to one shared context and orchestrator.
- Save private assets and actual usage records.
- Enforce plan quotas and cost budgets.

### Phase 3 — Approval and publishing
- Connect approvals to content, calendar and campaign records.
- Add edit/reject/regenerate and approval history.
- Connect social scheduling only after approval.
- Require separate approval for campaign launch and ad spend.
- Prove an unapproved item cannot be published or spent.

### Phase 4 — Billing
- Configure Basic, Pro and Ultra while preserving IDs.
- Complete payment gateway, verified webhooks, subscription status and invoices.
- Confirm recurring payment support before enabling automatic renewals.
- Add credit top-ups only after pricing and margins are measured.

### Phase 5 — Managed service, analytics and launch
- Add onboarding/review/managed-service assignment records.
- Connect only supported analytics sources.
- Build reports from verified metrics and label estimates.
- Run a 10–20 business pilot before broad launch.

## 12. Tunisia go-to-market

Initial customer segments:
1. Restaurants and cafés: menus, offers, food photography and Reels.
2. Beauty salons: services, promotions and booking-focused content.
3. Retail/fashion: product campaigns and catalogues.
4. Hotels/tourism: seasonal campaigns and destination content.

First 30 days:
- Identify 30 suitable businesses.
- Personally contact 20.
- Offer 5 discounted pilot slots for structured feedback and permission to show approved work.
- Demonstrate a sample campaign using the business's real information.
- Target 3–5 paid conversions; this is a target, not a guarantee.
- Measure actual generation cost and human delivery time for every deliverable.

Compete on speed, consistency, clear usage limits, owner control and measurable work—not merely on claiming to use AI. Use real customer photos/footage where they outperform synthetic imagery.

## 13. Weekly operating dashboard

Track:
- MRR from verified successful payments only.
- Active paid subscriptions and churn.
- Provider cost by customer, model and asset.
- Estimated versus actual generation cost.
- Successful, failed and retried jobs.
- Credits reserved, captured and released.
- Customer approval/rejection rates.
- Human support/delivery time.
- Actual leads/conversions only when a connected source supports them.
- Gross contribution per plan after measured variable costs.

## 14. Launch acceptance checklist

- [ ] Homepage and 3D AI universe unchanged.
- [ ] Existing authentication and workspace creation verified.
- [ ] Workspace records persisted in Supabase, not local JSON.
- [ ] Two-tenant isolation verified by automated tests.
- [ ] All eight existing agents execute their assigned work.
- [ ] Image/video/audio generation runs server-side.
- [ ] API keys never appear in browser responses or logs.
- [ ] Every AI job has an idempotency key and lifecycle status.
- [ ] Estimated and actual costs are recorded.
- [ ] Basic/Pro/Ultra quotas are enforced.
- [ ] Failed jobs release reserved credits.
- [ ] Premium generation requires explicit confirmation.
- [ ] Unapproved content cannot be scheduled or published.
- [ ] Advertising spend requires explicit customer approval.
- [ ] Payment webhooks are verified and idempotent.
- [ ] Admin revenue/cost dashboards use real records only.
- [ ] `pnpm run lint` passes.
- [ ] `pnpm run build` passes.

## 15. Immediate engineering boundary

The current GitHub branch is the baseline for this isolated implementation branch. The user's local working tree may contain unpushed/uncommitted changes that GitHub cannot see; do not overwrite, reset, or assume those files are represented here. The Supabase production schema has been inspected read-only. The accompanying migration is a review artifact only and has not been applied.

No production migration, production data write, paid API purchase, deployment, publishing, ad launch, or merge to the existing working branch is authorised by this document.
