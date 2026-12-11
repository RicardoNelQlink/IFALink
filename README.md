# IFALink Web

Vue 3 web application for the IFALink Phase 1 Unified Admin System.

Part of the IFALink platform. The specification, decision records and standards are in the meta repository `RicardoNelQlink/IFALink-Docs`; clone this repository into its `ifalink-web/` folder.

## Getting started

1. Install Node 22 (`.nvmrc`) and Docker.
2. `npm ci`, then `npm run dev`.
3. Checks while working: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, and `npm run e2e` after a build (run `npx playwright install chromium` once). Against a real deployment, the opt-in smoke suite: `npm run e2e:deployed` (`e2e-deployed/README.md`).
4. Before a pull request: `bash scripts/ci-local.sh`, which verifies the committed `HEAD` in Docker and writes `artifacts/ci-local/<sha>/summary.md` for the pull request description. The gate has two modes (`CI_LOCAL_MODE`):
   - `developer`, the default, names every check it could not make (such as the SonarQube analysis without its settings) under "Not verified", and is never a release verification;
   - `CI_LOCAL_MODE=release`, for the release candidate, is INCOMPLETE (exit code 3) if any check was not made.

Add or change packages only through an ADR; `package-lock.json` is produced with npm 11 (see ADR-0014).

## Traceability matrix (E15-R03, W112)

`TRACEABILITY.md` traces each acceptance criterion of the specification to the work items that deliver it and to the tests that prove it: a test proves a criterion when its Vitest or Playwright test title starts with `Exx_ACnn_<description>` (`it('E02_AC31_...')`; testing standard, "Naming"); a test titled `Exx_Rnn_<description>` is shown beside the criteria that cite that rule, but is never counted as proof. The file lists the criteria with no test and any test that cites an id the specification does not have. It is produced, not written: do not edit it.

Regenerate it after adding or renaming tests, or after the specification changes, and commit the result. The script needs `python3` (standard library only) and the meta repository's `docs/spec`, which is the parent folder's `docs/spec` in a developer workspace:

```text
bash scripts/traceability.sh                          # rewrite TRACEABILITY.md
bash scripts/traceability.sh --check                  # fail if the committed file is out of date
IFALINK_SPEC=/path/to/docs/spec bash scripts/traceability.sh   # the specification elsewhere in the workspace (or --spec DIR)
```

The specification folder must be inside the folder that holds this repository, and `--out` inside this repository; the script refuses any other path, after resolving links.

It is not part of `scripts/ci-local.sh`: the gate runs in containers that do not hold the meta repository. IFALink-Api carries an identical copy of the script for its own tests (`tests/TRACEABILITY.md`); keep the two in step.

## Production image

`docker build -t ifalink-web .` builds the static application and serves it with unprivileged nginx on port 8080, with security headers and a history fallback to `index.html`. The container needs the sign-in variables listed under "Production image settings" and does not start without them.

## Sign-in configuration

Users sign in through Microsoft Entra External ID with MSAL for the browser: the authorisation code flow with PKCE and full-page redirects (ADR-0005, E01-R09). The MSAL cache is in session storage, so it ends with the browser tab; no token is written to local storage, a cookie the application sets, a URL or a log. A single-page application has no client secret, so none of the settings below is secret, but real identifiers still belong in the environment, not in this repository.

### Settings

The application reads `/config.json` at start-up (written by the container when it starts, so one image serves every environment; see "Production image settings" below); a setting missing there falls back to the build variable named beside it, which is how local development is configured. With a required setting missing or invalid the application shows "IFALink is not configured" with the names of the settings to correct, and never starts a sign-in (fail closed).

| `config.json` | Build variable | Required | Meaning |
| --- | --- | --- | --- |
| `authority` | `VITE_AUTH_AUTHORITY` | yes | The External ID authority, `https://<subdomain>.ciamlogin.com/<directory id>/` |
| `clientId` | `VITE_AUTH_CLIENT_ID` | yes | Application (client) ID of the web application registration |
| `apiScope` | `VITE_AUTH_API_SCOPE` | yes | The delegated scope the API registration exposes, for example `api://<api client id>/access` |
| `apiBaseUrl` | `VITE_API_BASE_URL` | no | The API origin, for example `https://api.<environment host>`; empty means this site |
| `knownAuthorities` | `VITE_AUTH_KNOWN_AUTHORITIES` (comma-separated) | no | Host names trusted as the authority; defaults to the authority's host |
| `redirectUri` | `VITE_AUTH_REDIRECT_URI` | no | Defaults to `<this site>/signed-in` |
| `postLogoutRedirectUri` | `VITE_AUTH_POST_LOGOUT_REDIRECT_URI` | no | Defaults to `<this site>/sign-in` |
| `idleTimeoutSeconds` | | no | Inactivity before sign-out: 1800 (30 minutes, E01-R30) and never more |
| `idleWarningSeconds` | | no | How long before the sign-out the warning shows: 120 |

The redirect and post-logout addresses default to the site the page is served from, so one configuration serves every tenant host name (OI-23). `public/config.json` is ignored by Git for local development.

### Entra External ID (operations)

- **Web application registration:** platform **Single-page application**. Redirect URIs: `https://<host>/signed-in` and `https://<host>/sign-in` for every tenant host name in the environment (each tenant has its own host name, OI-23), plus `http://localhost:5173/signed-in` and `http://localhost:5173/sign-in` in DEV only. No client secret or certificate; implicit grant (access and ID tokens) off.
- **API registration:** exposes the delegated scope named in `apiScope`; the web application is granted it with admin consent. The access token must carry `auth_time` (the API ends a session 12 hours after it, E01-R30, and refuses a token without it): add it as an optional claim if the tenant does not emit it.
- **User flow:** sign up and sign in, attached to the web application, so an invited user can create their sign-in from the activation link (E01-R15). The platform never sees a password.
- **Session lifetime (E01-R30, E14-R16):** the 30-minute inactivity sign-out is enforced in the browser (warning at 28 minutes with "Stay signed in", across all tabs) and the 12-hour maximum by the API from `auth_time` (BA ruling 28 October 2026 (1), replacing OI-09's 8 hours). When the API answers `session.expired`, the application signs in again with `prompt=login`, because a silent renewal keeps the old `auth_time`; if the API refuses again within two minutes (for example a token without `auth_time`, or a skewed clock) it stops and shows the sign-in page with a notice instead of redirecting again. Entra's own settings are left at their defaults (SPA refresh tokens last 24 hours and cannot be extended); a sign-in frequency of 12 hours in Conditional Access, where licensed, adds the same limit at the identity provider.
- **Multi-factor authentication (E01-R31, E14-R15):** required for every user of every tenant and configured at the identity provider only; the platform implements no factor and does not check one. In the External ID tenant, enable at least one second-factor method for customers (email one-time passcode or SMS) and add a Conditional Access policy that requires multi-factor authentication for all users and all applications, including the web application registration, with no excluded users or groups: there is no per-tenant or per-user exemption. The policy is set up per environment (DEV, UAT, PROD) as part of the Entra configuration, which no template in these repositories provisions.
- **Sign-out:** the account menu and the inactivity timeout end the Entra session (front-channel logout to the post-logout address) and every open tab of the application.

### Production image settings

The image writes `/config.json` and the `Content-Security-Policy` header when the container starts (`docker/runtime-config.sh`, run from `/docker-entrypoint.d` before nginx), both from the same environment variables, so the policy always allows exactly the authority and API the application calls. If a required variable is missing or malformed the container stops: it never serves a site whose sign-in cannot work or whose policy is wider than it needs. `scripts/test-runtime-config.sh` checks the rendered header and file, the refusals and `nginx -t`; it runs in the gate.

| Variable | Required | Value |
| --- | --- | --- |
| `IFALINK_AUTH_AUTHORITY` | yes | The authority (`config.json` `authority`), https |
| `IFALINK_AUTH_CLIENT_ID` | yes | The web application's client ID |
| `IFALINK_AUTH_API_SCOPE` | yes | The API scope |
| `IFALINK_API_BASE_URL` | yes | The API origin, https without a path, or `same-origin` when the web host serves `/api` itself |
| `IFALINK_AUTH_KNOWN_AUTHORITIES` | no | Comma-separated authority host names, when they differ from the authority's host (a custom URL domain) |

The rendered policy keeps `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` and `frame-ancestors 'none'`, with no `unsafe-inline` or `unsafe-eval`, and adds only:

- `connect-src 'self' <authority origin> <API origin>`: MSAL fetches the authority's metadata and token endpoint; the application calls the API;
- `frame-src <authority origin>`: MSAL renews tokens in a hidden frame of the authority when the refresh token no longer serves.

`/config.json` is served from the rendered file and never cached. The idle durations keep their defaults (30 minutes, warning at 28) in the image.

### API requirements

- The API must allow the web application's host names in CORS, with the `Authorization`, `Content-Type` and `traceparent` request headers, and expose `X-Correlation-Id`.
