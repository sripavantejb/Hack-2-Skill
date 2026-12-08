# Architecture

Sherlost is one Express process. It serves the Vite build and the `/api` routes. Domain code does not import services or the server.

## Request path

Browser → session cookie (`src/server/middleware/auth.ts`) → origin check and rate limit (`src/server/app.ts`) → route → `caseService` or `recoveryWorkflow` → domain scoring, time, and handover rules.

Gemini runs only when `GEMINI_API_KEY` is set. Otherwise `localCoordinator` scores with the same domain function and no network call.

## Performance choices

- Intake calls Gemini once per item. The coordinator reuses those attributes for matching. Independent notify work does not repeat the embedding call.
- Matching refuses a different category before the weighted score (`src/domain/scoring.ts`).
- Hashed files under `/assets` are cached for a year and marked immutable (`src/server/start.ts`). HTML is `no-store`.
- The client splits Alerts, Precinct, Recovery, and the map into separate chunks (`vite build` output). The main chunk is about 355 kB before gzip.
- `TEST_MODE=true` keeps cases in memory. That mode is for tests and for a host that has no Firestore. A new process does not keep the previous cases.

## Vercel

`vercel.json` builds the client, bundles `scripts/vercel-entry.ts` to `api/index.js`, and rewrites traffic to that function. On Vercel the store is memory even if `STORE=firestore`, because the function has no Firestore credentials. `SESSION_SECRET` is a project environment variable and is not stored in git.
