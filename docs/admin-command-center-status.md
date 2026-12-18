# 1click Admin Command Center — implementation status

This document describes the source snapshot and the connected Supabase schema. It does not claim that production payment collection or external publishing is enabled.

## Connected to the existing Supabase project

The admin-only API uses `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) on the server. It never sends this key to the browser.

- Customer directory reads businesses, owners, memberships and the latest subscription. Workspace suspension updates `businesses.status`; customer API access checks that status before opening a workspace.
- Plans read and update `subscription_plans`. The existing plan IDs map to Basic (`starter`), Pro (`growth`) and Ultra (`pro`). Current monthly prices in the live database are 249, 499 and 899 TND.
- Finance reads payment, invoice, subscription, expense and AI usage ledgers. The full MRR and successful-payment revenue aggregate uses the server-only `admin_metrics()` RPC. Expense, refund and AI usage subtotals in the panel are explicitly limited to recent returned ledger rows.
- Operations reads AI jobs, customer approval requests, publishing jobs, generated asset metadata and AI usage ledger rows.
- Analytics displays aggregates from the most recent 5,000 returned usage/job/payment/expense records; it is a recent sample, not a lifetime total.
- Platform settings are stored in `platform_settings`. Maintenance mode, customer signup and AI generation flags are enforced by API middleware. Checkout and publishing flags remain locked off because those integrations are not implemented.
- Agent enablement and selected provider/model are enforced by the mission runtime. A configured non-default text provider can fall back to the server's default provider if the selected provider fails.

## Existing customer and tenant foundation

Customer signup, email confirmation, login, refresh, logout, workspace creation and membership-scoped workspace records already exist in the customer account API. Workspace records use Supabase with the authenticated workspace context and RLS. This is not the same as production readiness: tenant isolation still needs automated cross-tenant tests, and service operations need load testing and monitoring.

## Still not production-ready

- Payment provider checkout, recurring billing, verified webhooks, payment reconciliation and real refunds are not implemented. The admin panel is read-only for payment records; it does not fabricate transactions or activate subscriptions after a manual click.
- Customer support ticketing is not implemented; there is no support-ticket table in the inspected live schema.
- Publishing and ad-spend execution are not implemented. Approval requests and publishing queue rows are visible, but no admin action bypasses the customer's explicit approval.
- AI usage metering is incomplete. Daily TND budget caps and customer chat/image/video quotas must not be treated as enforced until actual provider usage and provider price schedules are recorded and checked atomically.
- Provider credentials and admin audit events are still held in the local `data/admin-control.json` store. This is not suitable for multiple application instances or one-million-user scale; move them to shared durable storage with access controls and key rotation.
- Admin access is a single environment-configured owner login. Multi-admin roles, MFA, session revocation and a durable platform-admin audit trail are not implemented.
- The source ZIP used for this patch does not contain all migrations previously observed in the live project. Reconcile the migration directory with the database before deploying or applying migrations.

## Safety boundaries

- No live Supabase writes were performed while preparing this patch.
- Payment collection, refunds, ad spend and publishing remain disabled.
- Do not deploy this snapshot as a production-ready SaaS until the remaining controls above are implemented and tested.
