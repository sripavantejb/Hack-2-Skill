# Testing

## Pyramid

| Layer | Command | What it proves |
| --- | --- | --- |
| Domain and agent unit tests | `npm test` | Scoring, geo, time, handover tokens, claim lockout, and agent prompts stay inside their contracts. |
| API tests | `npm test` (Supertest, same command) | Protected routes, admin claims, private lost reports, and the public client config. |
| Browser component tests | `npm test` (React Testing Library) | Report forms, maps, and the precinct preview with the in-memory repository. |
| Coverage gate | `npm run test:coverage` | `src/domain` and `src/agents` stay at or above 90% lines. |
| End to end | `npm run test:e2e` | A person can sign in, file, match, claim, hand over, and an admin can open the precinct. |

`npm run test:all` runs typecheck, lint, coverage, the production build, and Playwright.

## Sessions without login

There is no Google sign-in. Tests never call Google.

- The first response sets a signed `sherlost-session` cookie. A tampered cookie is replaced. `tests/apiAuth.test.ts` uses two Supertest cookie jars and checks that one session cannot read another session's lost report, claim, or handover code.
- A uid in the JSON body is removed before validation. The session id owns the report.
- Cross-origin `POST` requests are rejected. `POST /api/precinct/donate` returns 403 without `x-admin-key` and succeeds with the test key.
- Playwright uses a separate browser context for each person, so each context receives its own cookie. `GET /api/client-config` returns only the Maps provider and browser key.

## End to end

```sh
npx playwright install chromium
npm run test:e2e
```

`playwright.config.ts` builds the app and starts it on port 8099 with `TEST_MODE=true`, `STORE=memory`, and `E2E_FAKE_GEMINI=true`. Chromium only. CI retries once. Specs live in `e2e/`, one workflow each, and use role and label selectors. `e2e/accessibility.spec.ts` runs axe and a keyboard-only claim.

## CI

`.github/workflows/verify.yml` has a unit job (`npm run check`, `TEST_MODE=true`, no secrets) and an e2e job that installs Chromium and uploads `playwright-report/` only when that job fails.
