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
