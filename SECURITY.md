# Security policy

This repository, `RicardoNelQlink/IFALink`, is part of the IFALink Phase 1 Unified Admin System, built and maintained by Deis Technologies. It holds the web application.

## Reporting a vulnerability

Report a suspected vulnerability privately, through GitHub's private vulnerability reporting: the **Security** tab of this repository, then **Report a vulnerability**. Do not open a public issue or pull request, and do not describe the vulnerability anywhere public, until Deis Technologies has confirmed that it is fixed.

Include what you found, where (file, endpoint, workflow or template), how it can be reproduced, and the impact you expect. Do not include personal or client data in the report.

## What Deis Technologies commits to

- **Acknowledgement** of your report within 3 business days.
- **An initial assessment** within 10 business days: whether the report is accepted as a vulnerability, its severity, and the next steps.
- Updates while the fix is prepared, and confirmation when it is released.

## Scope

In scope: the code, configuration and workflows in this repository. Vulnerabilities in a third-party package or image it uses are reported to that project; tell us as well if this repository is affected.

## Rules for testing

- Never test an exploit against an environment that holds client data, and never access, change or delete data that is not yours.
- Test against your own copy of the code, run locally.
- Do not run denial-of-service, social engineering or physical attacks.
