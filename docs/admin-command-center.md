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

Start the project with `pnpm run dev`, then open `http://localhost:5173/admin/`. Production must use HTTPS. The login cookie is HttpOnly and SameSite=Strict; failed logins are throttled after eight attempts per client address.

## Implemented in this branch

- Dedicated responsive admin application at `/admin/`.
- Owner login and protected `/api/admin/*` endpoints.
- Basic, Pro and Ultra plan configuration (prices intentionally unset).
- Provider metadata and API key storage encrypted at rest; key material is never returned to the browser.
- Eight-agent enablement, provider/model preferences and daily budget configuration.
- Admin audit events.
- Overview metrics sourced from the existing local workspace, with unavailable commercial metrics shown as unavailable rather than fabricated.

## Not yet production-ready

This branch is an admin foundation, not a finished global SaaS billing system.

- Customer identity and multi-tenant data isolation are not implemented.
- Checkout, payment processing, subscription lifecycle, invoices, refunds and payment webhooks are not implemented.
- Saved provider settings are not yet connected to the existing mission/creative runtime router.
- Saved agent enablement/model/budget settings are not yet enforced by mission execution.
- Customer count, MRR, revenue and profit are deliberately not invented.
- The current product store is local JSON. It is not appropriate for multi-instance deployment or one million users.

Before taking customer payments, implement a production database (for example PostgreSQL), tenant-scoped authorization and migrations, a payment provider with verified webhooks, an append-only billing ledger, provider routing and metering, queue-based background jobs, observability, backups, and load tests. Do not enable checkout before these controls are verified.
