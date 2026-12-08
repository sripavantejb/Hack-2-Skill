# Sherlost — The Lost & Found Detective

Sherlost matches campus lost and found reports, checks ownership with hidden clues plus one decoy, notifies the two participants in the app, and closes the case with a 48-hour single-use handover code.

## Problem alignment

| Problem-statement clause | File | Test | End-to-end |
| --- | --- | --- | --- |
| Images | `src/agents/intakeAgent.ts`, `src/agents/redactorAgent.ts`, `src/services/imageRedaction.ts` | `tests/agentWorkflow.test.ts` | `e2e/report-found.spec.ts` |
| Descriptions | `src/agents/intakeAgent.ts`, `src/domain/scoring.ts` | `tests/domain.test.ts`, `tests/agentWorkflow.test.ts` | `e2e/report-lost.spec.ts` |
| Timestamps | `src/domain/time.ts`, `src/domain/scoring.ts` | `tests/domain.test.ts`, `tests/reportForms.test.tsx` | `e2e/matching.spec.ts` |
| Locations | `src/domain/campus.ts`, `src/domain/geo.ts`, `src/domain/scoring.ts` | `tests/locationFlow.test.tsx`, `tests/domain.test.ts` | `e2e/report-lost.spec.ts`, `e2e/handover.spec.ts` |
| Autonomous matching | `src/agents/matcherAgent.ts`, `src/agents/coordinator.ts`, `src/domain/scoring.ts` | `tests/agentWorkflow.test.ts`, `tests/newFeatures.test.ts` | `e2e/matching.spec.ts` |
| Ownership verification | `src/agents/interrogatorAgent.ts`, `src/services/recoveryWorkflow.ts` | `tests/recovery.test.ts`, `tests/newFeatures.test.ts` | `e2e/real-claim.spec.ts`, `e2e/fake-claim.spec.ts` |
| Notifications | `src/agents/notifierAgent.ts` | `tests/agentWorkflow.test.ts`, `tests/repository.test.ts` | `e2e/real-claim.spec.ts` |
| Recovery | `src/domain/handoverToken.ts`, `src/services/recoveryWorkflow.ts`, `src/components/QrCode.tsx` | `tests/recovery.test.ts`, `tests/precinctAndQr.test.tsx` | `e2e/handover.spec.ts` |
| Multi-agent workflow | `src/agents/coordinator.ts` | `tests/agentWorkflow.test.ts` | `e2e/full-journey.spec.ts` |

## Run

Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
```

`npm run dev` is the Vite client only. With no API, the desk uses the in-memory repository in the browser.

The connected server:

```sh
npm ci
npm run build
TEST_MODE=true npm start
```

Express listens on port **8080** (`PORT`, host `SHERLOST_HOST`, default `0.0.0.0`). `TEST_MODE=true` keeps cases, images, and sessions in memory and does not need Firebase, Gemini, or Secret Manager. `TEST_MODE=false` with `STORE=firestore` (the default) uses Firestore and Cloud Storage. There is no Firebase Authentication.

## Gemini

Model ids are resolved in `src/server/config/models.ts`:

| Role | Env | Default |
| --- | --- | --- |
| Reasoning | `REASONING_MODEL` or `GEMINI_MODEL` | `gemini-3.7-flash` |
| Light | `LIGHT_MODEL` | `gemini-3.5-flash-lite` |
| Embeddings | `EMBEDDING_MODEL` | `gemini-embedding-2-preview` |
| Embedding fallback | `EMBEDDING_FALLBACK_MODEL` | `gemini-embedding-001` |

`LIGHT_MODEL` writes the intake alt text and the precinct weekly insight. `REASONING_MODEL` handles intake attributes, the redactor, the matcher, the interrogator, and itinerary parsing. Web search uses the reasoning model with Google Search grounding. Set `GEMINI_API_KEY` in the environment or, in production, in Secret Manager (`gemini-api-key`). With no key, intake, matching, and notify use `localIntake`, `localMatcher`, and `localCoordinator`. That path does not redact photos or store image clues.

Match weights in `src/domain/scoring.ts` are visual 0.35, description 0.25, location 0.20, time 0.20. The minimum score is 0.60.

## Sessions, maps, and handover

There is no login. The first request gets an anonymous session cookie: 32 random bytes, HMAC-SHA256 signed with `SESSION_SECRET`, httpOnly, SameSite=Lax, and a 30-day expiry. That session id owns the reports, claims, alerts, and handover codes it creates. Another session receives 404 for those private records. State-changing requests must come from the app origin. The precinct page is a public read-only dashboard. Marking an item donated requires the `x-admin-key` header, checked against `ADMIN_KEY`.

`GET /api/client-config` returns only the Maps browser key and `provider` (`google` or `osm`). The client fetches that at startup. Set `MAP_PROVIDER` and `GOOGLE_MAPS_BROWSER_KEY` on the server. OpenStreetMap is used when the provider is not `google` or the browser key is absent. See `docs/SECURITY.md`.

Ownership checks ask two clue questions and one shuffled decoy. Two failures lock the claimant for 30 minutes. After a pass, the owner receives a 32-byte code and a QR code. The server stores only the SHA-256 digest. The code expires after **48 hours** and can be redeemed once. The finder confirms pickup at the nearest staffed campus desk and receives a Good Samaritan badge. Notifications are in-app on `/alerts`.

## Verify

```sh
npm run typecheck
npm run lint
npm run test:coverage
npm run build
npm run test:e2e
```

`npm run check` runs typecheck, lint, test, and build. `npm run test:all` also runs coverage and the Playwright suite. Coverage gates are 95% lines for `src/domain` and `src/agents`. See `docs/TESTING.md`.

## Deploy to Cloud Run

Build and deploy the `Dockerfile` (Node 22, `npm start`, port 8080). One image serves the API and the built client. Do not pass Firebase or Maps values as image build args; set them as runtime environment variables.

```sh
gcloud run deploy sherlost \
  --source . \
  --region REGION \
  --port 8080 \
  --set-env-vars STORE=firestore,TEST_MODE=false,SHERLOST_ORIGIN=https://YOUR-SERVICE-URL.run.app,FIREBASE_PROJECT_ID=PROJECT,FIREBASE_STORAGE_BUCKET=BUCKET,MAP_PROVIDER=osm \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest,SESSION_SECRET=session-secret:latest,ADMIN_KEY=admin-key:latest
```

`TEST_MODE` must stay `false` on Cloud Run. Restrict the Maps browser key by HTTP referrer to the service URL. Grant the runtime service account access to Firestore, Cloud Storage, and Secret Manager.

## Live URL

https://YOUR-SERVICE-URL.run.app
