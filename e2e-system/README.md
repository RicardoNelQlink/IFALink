# End-to-end system tests

The test plan is `docs/testing/e2e-test-plan.md` in the meta repository: what is tested, the personas, the synthetic data, the case catalogue, the defect severities and the evidence pack. This folder is its automated form.

## What runs

| Part | Where | What it is |
| --- | --- | --- |
| Database and storage | Disposable containers | PostgreSQL 16 and Azurite, the images of the integration tests |
| API | IFALink-Api, `tests/Support/E2eHost` | The API in its test host with its production request pipeline, trusting the test token issuer in place of Entra External ID (plan, section 3.2) |
| Worker functions | The same host | Uploads recorded as clean, and the reporting tables refreshed, through the services the worker uses (plan, section 3.3) |
| Web application | `npx vite preview --config e2e-system/vite.preview.config.ts` | The production build, with `/api` and `/hubs` on the same origin as when deployed |
| Browser | Chromium, driven by Playwright | Each persona signs in through the sign-in page; the sign-in redirect is answered by the test and returns a token signed by the host's test issuer |

Nothing the application does is mocked. The application gains no switch or endpoint for these tests: the test issuer and the worker functions are a separate application in the host, on the loopback address.

## Running

Docker must be running, with the .NET 10 SDK and Node.js installed, and IFALink-Api checked out beside this repository (or `IFALINK_API_DIR` set). From this repository:

```text
npm ci
bash scripts/e2e-system.sh
```

The script builds the host and the web application, starts the host, runs the suite (the `setup` project creates the baseline of plan section 5.3 through the API; the `system` project runs the cases in file order on one worker) and stops the host. `E2E_GREP` runs only the matching cases; `E2E_CHROMIUM` uses a Chromium of your own. Each run starts from an empty database.

## Evidence

Each run writes `test-evidence/<date>_<time>_api-<commit>_web-<commit>/` (plan, section 9): `summary.md` (every case's result, grouped as in the plan, and the accessibility findings), `cases.json`, `results.json`, `junit.xml`, `report/` (the HTML report), `screenshots/` (named by case), `failures/` (error, screenshot and trace of each failed test), `accessibility.json`, `environment.json` (commits, images, versions, seed version, times) and `test-plan.md`. The packs are not committed; a pack is handed over as it stands.

## Writing a case

One test per catalogue case, titled `<ID> <P|N>: <what it does>`, so the pack files the result under its case. Sign in with `signIn(browser, who('A-OM'), path)`; a full page load after sign-in starts a new session, so open a screen by passing its address to `signIn` or by navigating within the application. Arrange data with `apiAs(persona)`, call `capture` at the steps that prove the result and `scanAccessibility` on each new screen. Names start with "E2E" and addresses end in `@example.test`. A case asserts the plan's expected result; a difference is a finding, never a reason to change the assertion.
