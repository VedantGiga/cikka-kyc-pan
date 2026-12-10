# Cikka KYC Operations Portal

Internal tool for Cikka's ops team: review PAN submissions from the Cikka app, export them as CSV for TRACES,
upload TRACES result CSVs to reconcile, and audit everything.

Stack: Vite 5 · React 18 · TypeScript (strict) · Tailwind 3 · React Router 6 · TanStack Query 5 · Zod · Recharts · Papa Parse · lucide-react · qrcode.

## Setup

```bash
cd cikka-kyc-portal
npm install
cp .env.example .env    # optional — defaults work for local dev
```

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE` | `/api/kyc-admin` | API base path |
| `VITE_APP_ENV` | from Vite `MODE` (`LOCAL` in dev, `PRODUCTION` in build) | Shown on the login ticket |
| `VITE_USE_MOCKS` | `false` | Use in-browser fake data for every endpoint |

## Run

```bash
npm run dev            # http://localhost:5174 — /api is proxied to http://localhost:4000 (cikka-backend)
```

Because of the proxy the portal and API are same-origin in dev, so the backend's httpOnly cookies just work.

### Mock mode (no backend needed)

```bash
# bash
VITE_USE_MOCKS=true npm run dev
# PowerShell
$env:VITE_USE_MOCKS='true'; npm run dev
```

Login with any email, any password ≥ 4 chars, then any 6-digit code except `000000` (the first login shows the TOTP-setup QR step).
Append `?mockAutoLogin` to any URL to skip login. Mock data is in-memory and resets on reload. Mock code is
tree-shaken out of builds where `VITE_USE_MOCKS` is not `true`.

## Create the first admin

Run inside `cikka-backend`:

```bash
npx tsx src/scripts/create-kyc-admin.ts --email you@x.com --name "You" --role KYC_ADMIN
```

Sign in with the printed password; you'll be asked to set up TOTP on first login. Further users are added from **Team**.

## Build / type-check

```bash
npm run build          # tsc --noEmit + vite build → dist/
npx tsc --noEmit
npm run preview        # serves dist on 5174
```

## Docker

```bash
docker build -t cikka-kyc-portal .
docker run -p 8080:8080 cikka-kyc-portal
```

nginx serves `dist/` with SPA fallback and strict headers (CSP `default-src 'self'`, `frame-ancestors 'none'`, nosniff,
`Referrer-Policy: no-referrer`, minimal `Permissions-Policy`, HSTS). The API must be served **same-origin** under `/api/`
(uncomment the `location /api/` block in `nginx.conf` or route it at your load balancer) — the CSP `connect-src 'self'` and
cookie auth both assume that.

## Security notes

- No tokens in localStorage/sessionStorage; all requests use `credentials: 'include'` and send `X-KYC-Portal: 1`.
- On 401: one `POST /auth/refresh` (single-flight), retry once; otherwise the query cache is cleared and you're sent to `/login`.
- 15-minute idle timeout logs you out. PANs are masked everywhere; "Reveal PAN" requires confirmation, is server-logged, and re-masks after 30s.
- Role-gated UI (Viewer / Reviewer / Admin) — the server remains the authority.
- No `dangerouslySetInnerHTML`; no PII logged to the console.

## Structure

```
src/
  api/        client.ts (fetch, refresh/retry, upload w/ progress, CSV download), endpoints.ts, types.ts, errors.ts, mock.ts
  auth/       AuthContext (session, roles, idle timeout)
  components/ layout/ (sidebar, header, ⌘K palette), ui/ (cards, skeletons, modal, slide-over, toasts, pills),
              SubmissionsTable, SubmissionDetail, OtpInput
  hooks/      useExport
  lib/        IST time helpers, cn
  pages/      Dashboard, Batches, BatchDetail, Submissions, ActionRequired, Traces, Exports, Audit, Team, Settings, login/
```
