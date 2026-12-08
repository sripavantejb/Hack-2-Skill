# Security

Sherlost has no login screen. Campus users and hackathon evaluators open the app and use it immediately.

## Anonymous sessions

The first API request that has no valid cookie receives a new session id of 32 random bytes. The server stores `id.hmac` in the `sherlost-session` cookie. The HMAC is SHA-256 with `SESSION_SECRET`. The cookie is httpOnly, SameSite=Lax, expires after 30 days, and is Secure in production.

Every later request checks the signature with `timingSafeEqual`. A missing or tampered cookie is replaced with a fresh session. The verified session id is the only actor id for reports, claims, alerts, and handover codes. An id in the JSON body is discarded.

A session can read its own lost reports, claims, alerts, and handover codes. Another session gets 404, so the response does not reveal that the record exists. Found items that have finished processing stay on the public desk without their secret clues.

## Other controls

State-changing requests are rejected when the `Origin` or `Referer` is not the app origin. Rate limits apply per IP and per session. Claim attempts lock for 30 minutes after two failures. Handover codes are 32 bytes, stored only as a SHA-256 digest, expire after 48 hours, and redeem once. Uploads are checked before they are stored. Clue text stays on the server. Helmet sets the content security policy.

The precinct page is public and read-only: hotspot counts, a weekly insight, unclaimed items older than 30 days, and suspicious-claim counts with labels such as `audit-1`. It does not include session ids or clue text. `POST /api/precinct/donate` requires `x-admin-key`, compared with `ADMIN_KEY` using `timingSafeEqual`. Without that key the action returns 403.

`SESSION_SECRET` and `ADMIN_KEY` come from the environment or Secret Manager. They are not returned by the API.

## Threat model

| Threat | Mitigation | File | Test |
| --- | --- | --- | --- |
| Session forgery | HMAC-SHA256 cookie, `timingSafeEqual`, replace a bad cookie | `src/server/middleware/auth.ts` | `tests/apiAuth.test.ts` |
| Cross-site writes | Reject POST/PUT/PATCH/DELETE when Origin or Referer is not the app origin. Same-host Vercel requests are allowed | `src/server/app.ts` | `tests/apiAuth.test.ts`, `tests/webSearch.test.ts` |
| Stolen lost reports | Another session gets 404, not the record | `src/services/caseProjection.ts` | `tests/apiAuth.test.ts` |
| Guessed handover code | SHA-256 digest only, 48-hour TTL, single redeem, `timingSafeEqual` | `src/domain/handoverToken.ts`, `src/services/recoveryWorkflow.ts` | `tests/recovery.test.ts`, `e2e/handover.spec.ts` |
| Claim stuffing | Two failures lock the claimant for 30 minutes | `src/domain/claimPolicy.ts` | `tests/recovery.test.ts`, `e2e/fake-claim.spec.ts` |
| Admin donation without a key | `x-admin-key` compared with `timingSafeEqual`; missing or wrong key is 403 | `src/server/routes/precinct.ts` | `tests/apiAuth.test.ts`, `tests/newFeatures.test.ts` |
| Clue leakage | Clue strings stay in the server vault and are absent from HTML and precinct JSON | `src/server/clueVault.ts` | `e2e/report-found.spec.ts`, `tests/apiAuth.test.ts` |
| Clickjacking and sniffing | Helmet: frame-ancestors none, nosniff, referrer-policy, HSTS in production. `style-src` still allows `'unsafe-inline'` for the current stylesheet | `src/server/app.ts` | `tests/clientConfig.test.ts` |
