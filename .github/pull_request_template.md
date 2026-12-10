## Work item

W0xx: title from `docs/spec/wbs-map.md`

## Specification sections implemented

List every rule (`Exx-Rnn`) and acceptance criterion (`Exx-ACnn`) this PR implements, with the test that proves each criterion.

| Acceptance criterion | Test |
| --- | --- |
| | |

## Deviations from specification

None, or list each with the reason. A deviation does not change `docs/spec/`; it is raised with the BA.

## Open items touched

List any OI reference this work depends on and how it was resolved, or "None".

## Checks

- [ ] Cross-tenant test added for every new table and endpoint
- [ ] Every new endpoint declares one permission code from the catalogue
- [ ] Audit events written in the same transaction for every material change
- [ ] Migration applies tenant_id and RLS to new tables
- [ ] `dotnet build`, `dotnet test`, `npm run lint`, `npm run test`, `npm run build` pass locally
- [ ] `scripts/check-attribution.sh` passes
- [ ] No ADR needed, or ADR linked: ADR-

## Local gate summary

Paste `artifacts/ci-local/<sha12>/summary.md` from `bash scripts/ci-local.sh` for the head commit of this pull request.

## Screens

Screenshots against the signed-off Figma design, if the PR includes UI.
