# 1click — Tunisia Implementation & Financial Master Plan

**Source of truth:** the approved 1click Implementation & Financial Master Plan supplied by the product owner. All pricing, quotas, unit-cost targets, launch budget and delivery priorities in this repository must follow this document. Do not substitute alternative pricing models.

## 1. Product and business model

- Hybrid: self-service AI marketing SaaS plus optional human-assisted managed service.
- First market: Tunisia.
- Initial operating budget: **2,000 DT**.
- Positioning: **Your business deserves a full marketing team.**
- The customer buys coherent marketing work: research, planning, brand-consistent content, images, controlled video, campaign drafts and evidence-based reporting.
- Do not promise guaranteed sales, unlimited AI or automatic growth.

### Non-negotiable preservation and governance

- Preserve the existing React/Vite/Express application, homepage and 3D AI universe.
- Preserve existing authentication, business workspace/membership model, dashboard modules and all eight agents.
- Preserve existing Supabase plan IDs: `starter` = Basic, `growth` = Pro, `pro` = Ultra.
- Do not reset Git history, overwrite uncommitted local work, create a paid Supabase branch, or silently change production data.
- No post is published or scheduled and no advertising money is spent without explicit customer approval.
- Premium generation must show its estimated cost and require customer confirmation.
- The Growth Analyst & Auditor must distinguish verified facts, assumptions and recommendations; never invent business results.

## 2. Subscription catalogue — authoritative launch prices

All prices are monthly and before applicable VAT.

| Display name | Existing Supabase ID | Monthly price | Workspaces | Social channels | Posts/month | Successful AI video seconds/month | Internal direct-cost target |
|---|---|---:|---:|---:|---:|---:|---:|
| Basic | `starter` | **249 DT** | 1 | 1 | 12 | 10 | 35 DT |
| Pro | `growth` | **499 DT** | 1 | 2 | 20 | 24 | 70 DT |
| Ultra | `pro` | **899 DT** | 1 | 3 | 30 | 48 | 140 DT |

### Included deliverables

**Basic — 249 DT/month**
- One business workspace and one social channel.
- Twelve posts and ten successful AI-generated video seconds per month.
- Captions, hashtags and images.
- Monthly content calendar and basic report.
- All eight agents with Basic limits.

**Pro — 499 DT/month**
- One business workspace and two social channels.
- Twenty posts and twenty-four successful AI-generated video seconds per month.
- Competitor research, brand consistency and campaign planning.
- Detailed monthly report.
- All eight agents with Pro limits.

**Ultra — 899 DT/month**
- One business workspace and three social channels.
- Thirty posts and forty-eight successful AI-generated video seconds per month.
- SEO/content planning, advanced analytics, priority generation and advanced campaign drafts.
- All eight agents with Ultra limits.

Quotas are not unlimited. Count video seconds only after successful provider output. Failed provider requests must not consume quota. Do not silently add other monthly allowances (messages, missions, image counts or storage quotas) as commercial promises unless the owner approves a revision to this master plan.

## 3. Optional managed-service layer

These are optional services, separate from SaaS entitlements:
- Assisted onboarding and brand setup: **149 DT one-time**.
- Monthly human review and content refinement: **+199 DT/month**.
- Managed campaign preparation and optimisation: **+299 DT/month**.
- Custom brand identity: **from 399 DT**.

Initially cap managed-service customers to the human delivery capacity available. Measure human hours before scaling.

## 4. AI provider strategy

Use a modular server-side provider adapter. Do not couple agents directly to one vendor.

- Primary: **fal.ai**.
- Backup: **Runway API**.
- Specialist/premium options: **Google Veo** and **MiniMax**, after testing.
- Voice/audio: add specialist services when required by a real deliverable.
- Provider API keys stay on the server and never appear in browser responses.

Initial model candidates from the approved plan:
- Images: FLUX Schnell (economy), Nano Banana (standard), Nano Banana Pro (premium).
- Video: MiniMax H3 Max Turbo, H3 Max, Kling v2.5 Turbo, Kling v3 Pro.
- Retrieve current model pricing dynamically before each estimate. The published prices in the business plan are examples, not permanent hardcoded prices.
- Economy is the normal default. Standard is selected when quality warrants it. Premium is used only when the customer chooses it or explicitly approves its cost.

Temporary financial illustration only: 3.10 TND/USD. Update FX assumptions from a reliable current source before financial decisions.

## 5. Generation workflow and cost controls

Every generation must:
1. Authenticate the customer and verify membership in the business workspace.
2. Check active subscription, remaining plan quota and any purchased credits.
3. Retrieve current provider/model pricing and estimate cost.
4. Reserve the required allowance/credits atomically with an idempotency key.
5. Call the provider through the server-side adapter and persist job state.
6. Record actual provider cost and successful output quantity.
7. Settle actual usage and release unused reservation; release the reservation on failure.
8. Store the asset privately and expose it only after workspace authorization.
9. Show the result, usage consumed and remaining allowance.

Retries must not double-charge. Queue long-running video jobs; do not hold an HTTP request open. Never allow an agent to silently choose Premium or exceed a plan quota.

### Internal monthly direct-cost targets

| Cost category | Basic | Pro | Ultra |
|---|---:|---:|---:|
| Text AI and research | 5 DT | 10 DT | 20 DT |
| Images | 3 DT | 5 DT | 10 DT |
| Video | 12 DT | 30 DT | 65 DT |
| Voice and audio | 2 DT | 4 DT | 8 DT |
| Infrastructure and storage | 5 DT | 8 DT | 12 DT |
| Retry and operational allowance | 8 DT | 13 DT | 25 DT |
| **Total target** | **35 DT** | **70 DT** | **140 DT** |

These are planning caps, not measured invoices. Use real provider usage records during the pilot and revise quotas only through an explicit product decision.

### Contribution before other expenses

| Plan | Price | Direct-cost target | Contribution |
|---|---:|---:|---:|
| Basic | 249 DT | 35 DT | 214 DT |
| Pro | 499 DT | 70 DT | 429 DT |
| Ultra | 899 DT | 140 DT | 759 DT |

Contribution excludes payment fees, VAT, salaries, marketing, administration and fixed expenses.

### Exact 20-customer example

- 6 Basic: 1,494 DT.
- 10 Pro: 4,990 DT.
- 4 Ultra: 3,596 DT.
- **Subscription revenue: 10,080 DT/month.**
- **Estimated direct AI/infrastructure cost: 1,470 DT/month.**
- **Contribution before other expenses: 8,610 DT/month.**

This is a scenario, not a forecast or net profit. Do not use it as a spending or hiring commitment.

## 6. Initial operating budget — 2,000 DT

| Allocation | Amount |
|---|---:|
| AI API credits | 350 DT |
| Hosting, database and storage | 200 DT |
| Domain, email and monitoring | 100 DT |
| Payment integration and accounting consultation | 200 DT |
| Customer acquisition and demonstrations | 350 DT |
| Pilot onboarding and managed-service delivery | 400 DT |
| Emergency and usage reserve | 400 DT |
| **Total** | **2,000 DT** |

Start with only **100–150 DT** of API credits. Measure real usage before topping up. The allocation is a budget, not permission to purchase credits.

## 7. Eight-agent workflow

1. CMO: strategy, goals and orchestration.
2. Market Intelligence: competitors, audience, local demand, keywords and trends.
3. Brand Strategist: positioning, identity, tone and consistency.
4. Social Media Director: channels, content pillars and calendar.
5. Creative Director: image/video concepts and creative production.
6. SEO & Content: website content, SEO, blogs and copy.
7. Performance Marketing: campaign structures, audience ideas, ad copy and budget drafts.
8. Growth Analyst & Auditor: evidence checks, cost review, performance and recommendations.

All agents use one shared business context and return structured outputs. The Auditor flags unsupported claims.

## 8. Supabase and backend architecture

Reuse the existing production Supabase project and existing workspace/billing model. Do not create a paid development branch. Preserve tenant boundaries and existing data.

The production AI foundation includes:
- `ai_jobs`: queued/running/succeeded/failed job lifecycle and idempotency.
- `ai_usage_ledger`: provider units, USD/TND cost, FX and customer consumption.
- `credit_transactions`: grant, reserve, capture, release, purchase and refund ledger.
- `generated_assets`: private generated-file metadata.
- `approval_requests`: customer approval decisions and history.
- `publishing_jobs`: publishing queue guarded by a matching approved request.

Continue using `workspace_profiles`, `workspace_records`, existing `subscriptions`, `subscription_plans`, payments, invoices and webhook records. Move workspace persistence out of local JSON and into Supabase before production scale.

Security requirements:
- RLS enabled and membership checked for every workspace operation.
- No cross-tenant access to content, jobs, assets, credits or reports.
- Provider/service-role secrets server-side only.
- Usage and credit ledgers append-oriented and idempotent.
- Private storage; authorize every asset read/download.
- Do not treat local JSON as production persistence.

## 9. Payments and billing

Evaluate Konnect for Tunisia. Verify merchant pricing, recurring/tokenised billing support, webhook signature verification and invoice requirements before launch. A browser success redirect is not proof of payment. Only a verified, idempotent server-side payment event may activate a subscription or grant credits. Advertising budget is separate and paid by the customer to the ad platform. Confirm VAT and e-invoicing obligations with a Tunisian accountant.

## 10. Tunisia launch strategy

First customer segments:
1. Restaurants and cafés.
2. Beauty salons.
3. Retail and fashion.
4. Hotels and tourism.

First 30-day commercial target:
- Identify 30 local businesses and personally contact 20.
- Offer 5 discounted pilots in exchange for structured feedback and permission to show approved work.
- Demonstrate a sample campaign using actual business information.
- Target 3–5 paid conversions; this is a target, not a guarantee.
- Measure actual generation cost and human delivery time.

First commercial milestone: 10 paying customers. The initial target is not 1,000 free registrations. Build secure architecture that can scale, but validate demand and unit economics with paying customers first.

## 11. Delivery roadmap

**Phase 1 — Secure foundation**
- Audit migrations, RLS, authentication and workspace routes.
- Finish Supabase-backed workspace storage.
- Add/verify AI jobs, usage ledger, credit reservations, private assets and idempotency.
- Add server-side provider adapter, dynamic pricing and job queue.
- Test isolation with two separate customer workspaces.

**Phase 2 — Real AI production**
- Connect text, fal image/video, voice and subtitles.
- Connect the existing eight agents to a shared context/orchestrator.
- Apply brand guidelines and persist assets and actual provider costs.
- Enforce Basic/Pro/Ultra quotas.

**Phase 3 — Approval and publishing**
- Integrate edit/reject/regenerate and approval history.
- Connect scheduling/social integrations only after approval.
- Require separate approval for campaign launch and ad spend.
- Prove unapproved actions are blocked.

**Phase 4 — Payments**
- Configure the three plans and preserve IDs.
- Integrate gateway, verified webhooks, subscription state and receipts.
- Confirm recurring payment support before automatic renewals.
- Add top-ups only after metering and margin validation.

**Phase 5 — Managed service and analytics**
- Add assisted onboarding and human review assignments.
- Connect available analytics sources.
- Build reports only from verified data.
- Pilot with 10–20 Tunisian businesses before broad launch.

## 12. Launch acceptance checklist

- [ ] Existing homepage and 3D AI universe unchanged.
- [ ] Existing authentication and workspace creation work.
- [ ] Workspace records persist in Supabase, not local JSON.
- [ ] RLS and two-tenant isolation tests pass.
- [ ] All eight agents complete their assigned work.
- [ ] Image/video generation runs server-side.
- [ ] Provider secrets never reach the browser.
- [ ] Every job records estimated and actual cost.
- [ ] Basic/Pro/Ultra quotas are enforced exactly as above.
- [ ] Failed jobs release reservations and consume no successful-output quota.
- [ ] Premium generation requires customer confirmation.
- [ ] Unapproved content cannot be scheduled or published.
- [ ] Advertising spend requires explicit customer approval.
- [ ] Verified payment webhooks activate plans exactly once.
- [ ] Admin financial metrics use real records, not estimates.
- [ ] `pnpm run lint` and `pnpm run build` pass.

## 13. Engineering rules

- Make small, reviewable changes on the existing feature branch.
- Preserve local uncommitted work and backups; do not reset or overwrite the local tree.
- Reconcile migration history before applying new production migrations.
- Do not buy API credits, configure paid provider commitments, publish content, spend advertising money or deploy without explicit approval.
- No alternative subscription price or quota may be introduced without updating this master plan and receiving owner approval.
