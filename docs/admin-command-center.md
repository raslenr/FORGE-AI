# 1click Admin Command Center — setup and current boundaries

## Local owner access

Add these server-only variables to the root `.env` file. Do not commit `.env`, paste secrets into chat, or expose them through Vite variables (`VITE_*`).

- `ADMIN_EMAIL`: the owner's sign-in email.
- `ADMIN_PASSWORD`: a unique password with at least 16 characters.
- `ADMIN_SESSION_SECRET`: at least 32 random characters; signs eight-hour admin sessions.
- `ADMIN_ENCRYPTION_SECRET`: a separate secret with at least 32 random characters; derives the AES-256-GCM key used to encrypt provider credentials at rest.

Generate two independent secrets in PowerShell:

```powershell
$sessionSecret = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$encryptionSecret = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
Write-Host "ADMIN_SESSION_SECRET=$sessionSecret"
Write-Host "ADMIN_ENCRYPTION_SECRET=$encryptionSecret"
```

Keep both values in a password manager. Losing or rotating the encryption secret makes previously stored provider credentials unusable; rotate credentials after changing it.

Start the project with `pnpm run dev`, then open `http://localhost:3000/admin/`. Production must use HTTPS. The login cookie is HttpOnly and SameSite=Strict; failed logins are throttled after eight attempts per client address.

## Implemented in this branch

- Dedicated responsive admin application at `/admin/`.
- Single owner login with protected `/api/admin/*` routes, HttpOnly SameSite=Strict cookie and login throttling.
- Live Supabase customer/workspace directory, memberships, subscription status and workspace suspension.
- Basic, Pro and Ultra plan configuration backed by the existing `subscription_plans` table.
- Live finance views for payments, invoices, subscriptions, expenses and AI usage records.
- Operations views for AI jobs, approvals, publishing jobs and generated asset metadata.
- Analytics based on recent recorded database events; samples are labelled and not presented as lifetime totals.
- Server-side platform settings for maintenance mode and supported feature flags.
- Encrypted provider credential storage, with selected provider/model routing used by the mission runtime.
- Agent enablement is enforced during mission execution; disabled optional specialists are skipped.
- Platform admin data endpoints use the Supabase secret key only on the server.

## Current boundaries

See [admin-command-center-status.md](./admin-command-center-status.md) for the detailed implementation matrix and remaining work.

Payment checkout, recurring billing, verified webhooks, reconciliation and real refunds are not enabled. Publishing and advertising spend are not enabled. Support ticketing, atomic quota/budget enforcement, shared durable provider-secret storage, multi-admin roles/MFA, durable admin audit storage, and one-million-user load testing remain unfinished. Do not treat the current admin panel as production-ready until these are implemented and tested.
