# Verify public browser flows under the production CSP

**Issue** [#196](https://github.com/sqrDAO/danang-hub-app/issues/196)

## Goal

Exercise signed-out production flows in a clean browser and record which checks still need a test account or device.

## Files

- `docs/knowledge/csp-rollout.md` records browser, deployment, date and observed results.

## Acceptance

- Record whether the home page, event list, event details and login controls render.
- Record any observed CSP violations using only directive and origin.
- Distinguish verified service-worker behavior from installed-app and worker-upgrade checks.

## Verify

- Open the production home page in a fresh Chrome profile with CSP monitoring active before navigation. Open a public event card and verify its detail dialog.
- Visit the login page and verify the available sign-in controls.
- With an active service worker, disconnect the browser and reload the login page to check for a working offline app shell.
- Run `git diff --check`.
