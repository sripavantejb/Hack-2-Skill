# AGENTS.md — Sherlost: The Lost & Found Detective

## Mission
AI-powered campus Lost & Found. Matches lost and found reports using images,
descriptions, timestamps and locations; verifies ownership with questions about
hidden ("redacted") evidence plus a decoy question; notifies users; and closes
cases with a one-time secure handover token. Runs as a multi-agent pipeline.

This repository is scored by an AI evaluator on: Code Quality, Security,
Efficiency, Testing, Accessibility, Problem Alignment, Google Services.
Every change must keep all seven strong.

## Stack
- TypeScript (strict) everywhere, Node 20
- Client: React 18 + Vite + Tailwind (src/client)
- Server: Express (src/server), serves the built client in production
- Shared: types + Zod schemas (src/shared)
- Google: Gemini API (@google/genai), Firestore + Cloud Storage via
  firebase-admin, Firebase Auth (ID tokens verified on server),
  Google Maps JS API, Secret Manager, Cloud Run
- Tests: Vitest (unit), Supertest (API), React Testing Library, Playwright + axe (e2e)

## Structure
src/shared/       types.ts, schemas.ts (Zod) — used by client and server
src/server/
  domain/         PURE logic, no I/O: scoring, geo, time, claimPolicy, handoverToken
  agents/         intake, redactor, matcher, interrogator, notifier, handover, coordinator
  services/       gemini.ts, fakeGemini.ts, repository.ts (interface),
                  firestoreRepository.ts, memoryRepository.ts, storage.ts, imageRedaction.ts
  routes/         thin Express routers; validate with Zod, call coordinator/agents
  middleware/     auth, rateLimit, errorHandler, security headers
  app.ts, index.ts
src/client/       pages/, components/, hooks/, api/ (typed fetch client)
tests/            unit + API tests, fixtures/
e2e/              Playwright specs, one per workflow
docs/             ARCHITECTURE, PROBLEM_ALIGNMENT, SECURITY, ACCESSIBILITY,
                  GOOGLE_SERVICES, TESTING, workflows/

## Rules
- No `any`. Explicit return types on exports. JSDoc on every export.
- domain/ never imports from services/, routes/ or client.
- All external input (HTTP bodies, uploads, Gemini output) is validated with Zod.
- Secrets only from environment variables. Never commit keys. Never log secrets.
- Secret clues and audit logs are server-only; no API response may contain clue text.
- Gemini is called once per item at intake; results are stored, never recomputed.
- Files stay under ~200 lines; functions small and single-purpose.
- No console.log; use the logger.
- Every new feature ships with tests. Keep coverage >= 80% for domain/ and agents/.
- Accessibility: semantic HTML, labelled inputs, keyboard navigation,
  aria-live for async updates, WCAG AA contrast.

## Commands
npm run dev | build | start | typecheck | lint | format:check
npm test | test:coverage | test:e2e

## Definition of done (run before finishing any task)
npm run typecheck && npm run lint && npm test
All must pass. Fix failures before reporting the task complete.
