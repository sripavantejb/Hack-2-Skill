# Sherlost — The Lost & Found Detective

Sherlost matches campus lost and found reports, checks ownership with hidden clues plus one decoy, notifies the two participants in the app, and closes the case with a 48-hour single-use handover code.

## Problem alignment

| Problem-statement clause | File | Test |
| --- | --- | --- |
| Images | `src/agents/intakeAgent.ts`, `src/agents/redactorAgent.ts`, `src/services/imageRedaction.ts` | `tests/agentWorkflow.test.ts` |
| Descriptions | `src/agents/intakeAgent.ts`, `src/domain/scoring.ts` | `tests/domain.test.ts`, `tests/agentWorkflow.test.ts` |
| Timestamps | `src/domain/time.ts`, `src/domain/scoring.ts` | `tests/domain.test.ts`, `tests/reportForms.test.tsx` |
| Locations | `src/domain/campus.ts`, `src/domain/geo.ts`, `src/domain/scoring.ts` | `tests/locationFlow.test.tsx`, `tests/domain.test.ts` |
| Autonomous matching | `src/agents/matcherAgent.ts`, `src/agents/coordinator.ts`, `src/domain/scoring.ts` | `tests/agentWorkflow.test.ts`, `tests/newFeatures.test.ts` |
| Ownership verification | `src/agents/interrogatorAgent.ts`, `src/services/recoveryWorkflow.ts` | `tests/recovery.test.ts`, `tests/newFeatures.test.ts` |
| Notifications | `src/agents/notifierAgent.ts` | `tests/agentWorkflow.test.ts`, `tests/repository.test.ts` |
| Recovery | `src/domain/handoverToken.ts`, `src/services/recoveryWorkflow.ts`, `src/components/QrCode.tsx` | `tests/recovery.test.ts`, `tests/precinctAndQr.test.tsx` |
| Multi-agent workflow | `src/agents/coordinator.ts` | `tests/agentWorkflow.test.ts` |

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

Express listens on port **8080** (`PORT`, host `SHERLOST_HOST`, default `0.0.0.0`). `TEST_MODE=true` keeps cases, images, and sessions in memory and does not need Firebase, Gemini, or Secret Manager. `TEST_MODE=false` with `STORE=firestore` (the default) uses Firestore, Cloud Storage, and Firebase Auth.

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

## Auth, maps, and handover

Production API routes require a Firebase ID token. Admin precinct (`/precinct`) also requires the custom claim `admin` (`scripts/setAdminClaim.ts`). `GET /api/client-config` is public and returns only the Firebase web config (`apiKey`, `authDomain`, `projectId`, `appId`), the Maps browser key, and `provider` (`google` or `osm`). The client fetches that at startup, so the Docker image does not need those values as build args. Set `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `MAP_PROVIDER`, and `GOOGLE_MAPS_BROWSER_KEY` on the server. OpenStreetMap is used when the provider is not `google` or the browser key is absent.

Ownership checks ask two clue questions and one shuffled decoy. Two failures lock the claimant for 30 minutes. After a pass, the owner receives a 32-byte code and a QR code. The server stores only the SHA-256 digest. The code expires after **48 hours** and can be redeemed once. The finder confirms pickup at the nearest staffed campus desk and receives a Good Samaritan badge. Notifications are in-app on `/alerts`.

## Verify

```sh
npm run typecheck
npm run lint
npm run test:coverage
npm run build
```

`npm run check` runs typecheck, lint, test, and build. Coverage gates are 90% lines for `src/domain` and `src/agents` only.

## Deploy to Cloud Run

Build and deploy the `Dockerfile` (Node 22, `npm start`, port 8080). One image serves the API and the built client. Do not pass Firebase or Maps values as image build args; set them as runtime environment variables.

```sh
gcloud run deploy sherlost \
  --source . \
  --region REGION \
  --port 8080 \
  --set-env-vars STORE=firestore,TEST_MODE=false,SHERLOST_ORIGIN=https://YOUR-SERVICE-URL.run.app,FIREBASE_PROJECT_ID=PROJECT,FIREBASE_STORAGE_BUCKET=BUCKET,FIREBASE_WEB_API_KEY=WEB_KEY,FIREBASE_AUTH_DOMAIN=PROJECT.firebaseapp.com,FIREBASE_APP_ID=APP_ID,MAP_PROVIDER=google,GOOGLE_MAPS_BROWSER_KEY=BROWSER_KEY \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest,FIREBASE_SERVICE_ACCOUNT=firebase-service-account:latest,SHERLOST_COOKIE_SECRET=sherlost-cookie-secret:latest
```

`TEST_MODE` must stay `false` on Cloud Run. Restrict the Maps browser key by HTTP referrer to the service URL. Grant the runtime service account access to Firestore, Cloud Storage, and Secret Manager.

## Live URL

https://YOUR-SERVICE-URL.run.app
