# Contributing to IFALink Web

Component repository of the IFALink Phase 1 Unified Admin System (`RicardoNelQlink/IFALink`). The specification, decision records, standards and working conventions live in the meta repository, checked out one folder up. Read them first.

## This repository

- Vue 3, TypeScript (strict), Vite, Pinia, Vue Router, built to the signed-off Figma designs. Screens live under `src/modules/<module>`.
- Authentication with MSAL (Entra External ID, authorisation code flow with PKCE). Permissions, scope, branding and landing screen come from `GET /api/me`; the browser hides what the user may not do, the API enforces it.
- Every view has four states: loading, error (retryable), empty, data. Colours and spacing come from the theme tokens, never hard-coded; light and dark themes; routes lazy-loaded; WCAG 2.1 AA.
- Validation rules are fetched from the API and evaluated client-side for immediate feedback; the API re-evaluates everything.
- Percentages are written only by `src/format/percent.ts`, which states the unit the API sends: `percentFromFraction` for a fraction (0.125 is 12.5%), `percentFromValue` for a percentage, `cssPercent` for a CSS length. ESLint refuses a `%` appended anywhere else (UX-01). Test data gives values in the API's unit, never in the screen's.

## Verification before every pull request

```text
bash scripts/ci-local.sh            # the gate: verifies the committed HEAD in Docker (ADR-0015)
```

The unit tests run with coverage (`vitest run --coverage`, ADR-0036): the V8 provider (`@vitest/coverage-v8`, at exactly the installed Vitest version; the two move together), configured in `vite.config.ts` (`src/` only, without test files, test helpers and type declarations; reporters `lcov` and `text-summary`). The lcov report is copied to `artifacts/ci-local/<sha>/coverage` and the summary gives the overall line and branch coverage; the step fails when no report was produced, not on the figure (the 80 per cent threshold on new code is SonarQube's). Playwright end-to-end tests are not measured. The end-to-end step also copies Playwright's JSON report to `artifacts/ci-local/<sha>/e2e-report.json` (whatever its result), from which the quality evidence page reads the accessibility results (ADR-0069). The image scan follows: the production image built from `Dockerfile` (always fresh, `--pull --no-cache`, so a cached package layer cannot hide or invent findings) and scanned with Trivy, failing on a HIGH or CRITICAL finding that has a fix (ADR-0034).

The `bundle-budget` step runs straight after `build` (ADR-0068): `scripts/check-bundle-budget.mjs` (Node standard library only, with its own tests) measures the built files with gzip and fails the gate when the first page (what `dist/index.html` loads) or any other chunk is over its limit in `performance-budgets.json`, or when a named exception there matches no chunk. A limit is raised only in the pull request that needs it, with the reason in the file, which has a code owner.

The gate's last step, `sonarqube` (ADR-0034, ADR-0036), runs the SonarScanner CLI image (pinned by version and digest) with `sonar-project.properties` and the lcov report, and fails when the project's quality gate fails; the result is in the summary. It runs only when `CI_LOCAL_SONAR_HOST_URL` (the server address) and `CI_LOCAL_SONAR_TOKEN` (your own analysis token, read from the environment only and never written to a file, a log or the artefacts) are set; otherwise it is reported as `skipped` and named under "Not verified" in the summary; a release verification (`CI_LOCAL_MODE=release`) without it is INCOMPLETE, not PASSED. For a pull request set `CI_LOCAL_SONAR_PR` to its number: the analysis is then a pull request analysis against the base branch, and the server posts the quality gate status on the pull request, which is the required check. Without it the step is a branch analysis of the branch being verified (the release analysis of the release candidate runs this way). A pull request cannot merge without a passed quality gate.

Modes (`CI_LOCAL_MODE`, IFA-005):

- **`developer`** (the default) is for every pull request. A check it cannot make (SonarQube without its settings) is named under "Not verified" in the summary rather than passed. Its result reads "PASSED (developer verification)" at best, which is never a release verification.
- **`release`** is for the release candidate before the PROD release and handover (E15). Any check it could not make leaves it INCOMPLETE (exit code 3). A failed check is FAILED, exit code 1, in both modes.

Paste the generated `artifacts/ci-local/<sha>/summary.md` into the pull request. The individual commands stay usable for fast feedback while working:

```text
npm ci
npm run lint
npm run typecheck
npm run test -- --run               # or: npx vitest run --coverage
npm run build
npm run e2e                         # needs the build; Playwright browsers installed
bash scripts/check-attribution.sh
```

The Playwright suite in `e2e/` mocks the configuration, the identity provider and the API. A separate, opt-in smoke suite in `e2e-deployed/` (`playwright.deployed.config.ts`, IFA-004) runs against a real deployment, with the base URL and the test accounts' saved sessions supplied from the environment, and never against production by default. Neither the gate nor GitHub runs it; how to run it is in `e2e-deployed/README.md`. Its saved sessions (`.smoke-auth/`) hold tokens and are never committed.

## Branches

`feature/W0xx-<short-name>` from `development`; pull request into `development` (deploys to UAT, the only Deis-hosted environment; there is no DEV). `main` receives release merges only; PROD is released from `main` through the approval gate. Never commit to `development` or `main` directly.

GitHub Actions runs the attribution guard, the pull request text check, the secret scan and the Trivy repository scan (`security.yml`) on every pull request (ADR-0015, ADR-0034); build and test run in the local gate. CodeQL (`codeql.yml`, JavaScript/TypeScript) stays off until the project owner sets the repository variable `CODEQL_ENABLED` to `true` (ADR-0034). The SonarQube analysis runs in the local gate, not on GitHub (ADR-0036). Accepted Trivy findings go in `.trivyignore`, each with the finding, reason, compensating control and review date; `scripts/check-trivyignore.sh` fails the scan when an entry is undocumented or past its review date.

Repository hygiene (ADR-0035): Dependabot (`.github/dependabot.yml`) opens update pull requests against `development` (npm weekly, GitHub Actions and the Docker base images monthly); each is a pull request like any other, with the gate summary and a review, and a major update gets its own work item. A pull request that changes `.github/workflows/` or `.github/dependabot.yml` also runs the "Workflow lint" check (actionlint and zizmor, `workflow-lint.yml`). `.github/CODEOWNERS` names the owners of the security-sensitive paths, whose review branch protection requires; `SECURITY.md` says how to report a vulnerability.
