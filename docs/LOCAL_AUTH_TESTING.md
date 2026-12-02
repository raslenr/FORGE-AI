# 1click local authentication setup

This guide configures the local Vite + Express app. It does not deploy the app or change production infrastructure.

## Local environment

The auth server defaults `APP_URL` to `http://localhost:5173`. You can make it explicit in the project-root `.env`:

```env
APP_URL=http://localhost:5173
```

Do not add Supabase service-role credentials to browser code. The existing server-side Supabase publishable/anon key is used for Auth requests; user access is enforced by validating the user's token and applying database RLS.

Start both local processes from PowerShell:

```powershell
Set-Location "$env:USERPROFILE\FORGE-AI"
pnpm dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the Express server on port 3001.

## Supabase Auth URL configuration

In the Supabase Dashboard, open **Authentication → URL Configuration** for the project used by local 1click.

Set **Site URL** to:

```text
http://localhost:5173
```

Add this exact entry under **Redirect URLs**:

```text
http://localhost:5173/auth?confirmed=1
```

If you also open the app using the numeric loopback address, add:

```text
http://127.0.0.1:5173/auth?confirmed=1
```

The signup and resend endpoints explicitly send this redirect to Supabase. Supabase requires the destination to match its redirect allow list. If you use a custom signup email template, make sure its confirmation link preserves the supplied redirect destination (use `{{ .RedirectTo }}` where the template currently hardcodes `{{ .SiteURL }}`).

## Confirmation flow implemented

1. Signup creates an S256 PKCE verifier/challenge pair in the browser and sends only the challenge to the server.
2. The server requests signup from Supabase with the explicit `/auth?confirmed=1` redirect and the PKCE challenge.
3. Supabase redirects the browser back with a one-time authorization code. The Auth page removes the code from the address bar and retrieves the verifier from sessionStorage.
4. The browser posts the code and verifier to `POST /api/account/session/exchange-code`. The server exchanges them with Supabase, validates the returned access token, and sets the existing HttpOnly, SameSite customer cookies. Access and refresh tokens are not placed in localStorage.
5. Supabase resend emails may use an implicit session callback; the page also supports that callback and validates the access token server-side before setting cookies.
6. The page loads the user's workspaces and either opens the existing workspace or prompts the user to create one. If the confirmation redirect has no usable session, the user can sign in normally.

The exchange endpoint accepts only a valid Supabase access token and a refresh token; it does not trust a user ID supplied by the browser.

## Local end-to-end test

1. Start the app with `pnpm dev`.
2. Visit `http://localhost:5173/auth?mode=signup`.
3. Create an account using an inbox you can access and a password of at least 12 characters.
4. Open the newest confirmation email and click its confirmation link.
5. Confirm that the browser returns to `http://localhost:5173/auth?confirmed=1` and proceeds to workspace setup or `/app`.
6. Refresh the page and confirm that the session remains valid.
7. Sign out, then sign in again using the same credentials.
8. If the email is still unconfirmed, use **Resend confirmation email** on the sign-in screen. The response is deliberately generic to avoid disclosing whether an email address has an account.

Do not reuse any previously exposed confirmation link. Request a fresh email from the sign-in screen after the URL configuration is correct.

## Build checks

```powershell
pnpm run build
pnpm run lint
```

## Later production deployment

When 1click is actually deployed, set the server environment variable `APP_URL` to the exact HTTPS frontend origin, for example `https://app.example.com`. Add `https://app.example.com/auth?confirmed=1` to Supabase's allowed Redirect URLs and set the Supabase Site URL to the production origin. Production refuses a non-HTTPS `APP_URL`.
