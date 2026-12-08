# AGENTS.md — Sherlost

Campus lost-and-found. Express serves the Vite client and the API. Gemini agents run when `GEMINI_API_KEY` is set. Otherwise the local fallback agents run.

## Stack

- TypeScript (strict), Node 20.19+ or 22.12+
- Client: React 18, Vite, Tailwind in `src/components`, `src/pages`, and `src/main.tsx`
- Server: Express 5 (`src/server/app.ts`, `src/server/start.ts`), port **8080**
- Shared validation: Zod in `src/domain`
- Production (`TEST_MODE=false`, `STORE=firestore`): Firestore, Cloud Storage, Firebase Auth ID tokens, Secret Manager for `GEMINI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`, and `SHERLOST_COOKIE_SECRET`
- `TEST_MODE=true`: in-memory cases, in-memory images, signed test sessions, no cloud credentials
- Gemini models: `src/server/config/models.ts`
- Maps: `GET /api/client-config` supplies the browser key and provider; otherwise OpenStreetMap
- Tests: Vitest and React Testing Library. `npm run test:coverage` requires 90% lines in `src/domain` and `src/agents`

## Tree

```
src/domain/        pure scoring, geo, time, claim policy, handover token, Zod schemas
src/agents/        Gemini agents and local fallbacks
src/services/      Gemini adapter, repositories, recovery workflow, image redaction
src/server/        Express app, routes, Firestore, Storage, auth, secrets
src/components/    React UI
src/pages/         routes: desk, report-lost, report-found, cases, recover, map, search, alerts, precinct
src/hooks/
tests/             Vitest
scripts/setAdminClaim.ts
.github/workflows/verify.yml
```

`src/domain` does not import `src/services` or `src/server`. HTTP bodies and Gemini JSON are parsed with Zod. Secrets come from the environment or Secret Manager and are not returned by the API. Clue text stays on the server.

## Agents

| File | What it does | Model |
| --- | --- | --- |
| `intakeAgent.ts` | Attributes, terms, embedding; separate alt text | Reasoning for attributes, light for alt text, embedding models for vectors |
| `redactorAgent.ts` | Clue boxes, then blur | Reasoning |
| `matcherAgent.ts` | Semantic description scores, then `scoreMatch` | Reasoning |
| `notifierAgent.ts` | In-app match and handover alerts | None |
| `coordinator.ts` | intake → redactor (found photos) → matcher → notifier | Through the agents above |
| `interrogatorAgent.ts` | Two clue questions, one decoy, grading | Reasoning, or deterministic grading with no client |
| `itineraryAgent.ts` | Day notes to campus stops | Reasoning, or keyword landmarks |
| `precinctAgent.ts` | Weekly hotspot insight | Light, or a count template |
| `webSearchAgent.ts` | Grounded public answer | Reasoning + Google Search |
| `localIntake.ts` | Category, description terms, colour histogram | None |
| `localMatcher.ts` | `scoreMatch` without a semantic score | None |
| `localCoordinator.ts` | Keyless intake, match, and notify plan | None |
| `agentSchemas.ts` | Gemini response schema helpers | None |

`caseService.ts` calls `coordinator` when Gemini exists and `localCoordinator` when it does not.

## Match and handover

Weights: visual 0.35, description 0.25, location 0.20, time 0.20. Minimum 0.60. Same category, and the found time must be after the loss window.

Handover codes are 32 random bytes. The server stores the SHA-256 digest. TTL is 48 hours (`HANDOVER_TOKEN_POLICY` in `src/domain/handoverToken.ts`). Redeem sets `redeemedAt` once. Issuing again replaces the previous digest.

## Commands

```sh
npm run dev
npm run build
npm start
npm run typecheck
npm run lint
npm test
npm run test:coverage
npm run check
```

CI (`.github/workflows/verify.yml`) sets `TEST_MODE=true` and `STORE=memory`, then runs `npm run check`. It does not use secrets.
