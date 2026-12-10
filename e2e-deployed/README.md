# Deployed-environment smoke suite (IFA-004)

The Playwright suite in `e2e/` mocks the configuration, the identity provider and the API, and runs against `vite preview`. It stays the main end-to-end suite. This folder holds a small, separate suite that runs against a **real deployment**: real sign-in with Entra External ID, the API through Cloudflare and the origin lock, CORS, Blob Storage, the worker and SignalR.

It is **opt-in**: nothing in the local gate or on GitHub runs it. When it is not configured, every test is skipped with the reason. It **never runs against production by default** (see "Production" below).

## What it checks

| Test | Proves |
| --- | --- |
| sign-in | The saved session opens the signed-in application, and `GET /api/me` answers 200 |
| authenticated read | `GET /api/me` and `GET /api/datasets` through the published API host name; `X-Correlation-Id` readable by the browser |
| permission refusal | The restricted account is refused with 403 on `IFALINK_SMOKE_REFUSED_API_PATH` |
| write | `PUT /api/me/landing-screen` saves the account's landing preference, then puts it back as it was (nothing else is changed) |
| export | `IFALINK_SMOKE_EXPORT_PATH` answers a file whose `Content-Disposition` the browser can read (IFA-006) |
| document | `IFALINK_SMOKE_DOCUMENT_ID` comes back through `GET /api/documents/{id}/content`, streamed by the API, with a `Content-Disposition` the browser can read (IFA-002, ADR-0063) |
| background job | `IFALINK_SMOKE_JOB_EXPORT_PATH` is queued, the worker completes it (Ready, not Failed), and its file comes back through the export's `/content` endpoint (ADR-0063) |
| SignalR | The notification hub negotiates and completes its handshake through the published API host name |

The API calls are made by the signed-in page itself, with the application's own token, from the web application's origin. They therefore cross the same CORS policy, Cloudflare rules and origin lock as the application's calls.

## Settings (environment only, never committed)

| Variable | Required | Meaning |
| --- | --- | --- |
| `IFALINK_SMOKE_BASE_URL` | yes | The web application's published address, for example `https://<web host name>` |
| `IFALINK_SMOKE_ENVIRONMENT` | yes | The environment's name, for example `uat` |
| `IFALINK_SMOKE_STATE_DIR` | no | Where the saved sessions are kept; default `.smoke-auth/` (ignored by Git) |
| `IFALINK_SMOKE_REFUSED_API_PATH` | no | An API path the restricted account may not use; default `/api/admin/users` |
| `IFALINK_SMOKE_EXPORT_PATH` | no | An export the primary account may run that answers with a file (a small report export, with its filters) |
| `IFALINK_SMOKE_JOB_EXPORT_PATH` | no | An export the API queues as a background job (a dataset large enough to be queued) |
| `IFALINK_SMOKE_DOCUMENT_ID` | no | A document the primary account may open, whose current version is scanned clean |
| `IFALINK_SMOKE_JOB_TIMEOUT_SECONDS` | no | How long to wait for the background job; default 300 |
| `IFALINK_SMOKE_ALLOW_PRODUCTION` | no | See "Production" |

A test whose optional setting is absent is skipped with its reason, never passed.

## Test accounts

Two accounts in the environment's Entra External ID tenant, created by the environment's administrator for this purpose and never a person's own account:

- `primary`: may read, export and open documents, and has a landing screen preference to save;
- `restricted`: lacks the user administration permission (or whatever `IFALINK_SMOKE_REFUSED_API_PATH` requires).

Entra External ID asks for a second factor, so each account is signed in **by hand, once**, and its session is saved:

```text
IFALINK_SMOKE_BASE_URL=https://<web host name> IFALINK_SMOKE_ENVIRONMENT=uat IFALINK_SMOKE_ACCOUNT=primary    npm run e2e:deployed:login
IFALINK_SMOKE_BASE_URL=https://<web host name> IFALINK_SMOKE_ENVIRONMENT=uat IFALINK_SMOKE_ACCOUNT=restricted npm run e2e:deployed:login
```

A visible browser opens: complete the sign-in, second factor included, within five minutes. The session is written to `.smoke-auth/<account>.json`.

- **These files hold the account's tokens and the identity provider's session cookies.** They are ignored by Git; never commit, copy or share them, and delete them when done.
- When a session has expired, the tests fail at sign-in: sign in again.

## Running

```text
npm ci
npx playwright install chromium        # once, if the browsers are not installed
IFALINK_SMOKE_BASE_URL=https://<web host name> IFALINK_SMOKE_ENVIRONMENT=uat npm run e2e:deployed
```

The report is in `playwright-report-deployed/`. Screenshots of failures are in `test-results/`; they can show the environment's data, so treat them as you would the environment. Neither folder is committed.

## Production

An environment named `prod`, `production` or `live` is refused unless `IFALINK_SMOKE_ALLOW_PRODUCTION` is set to exactly `yes, run the smoke suite against production`. No script, default or committed file sets it. Running against production needs the project owner's agreement, because the write test changes, and puts back, a test account's preference there, and the export tests write to the audit trail (E12-R04, E10-R03).
