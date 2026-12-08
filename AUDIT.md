# AUDIT.md — Sherlost: The Lost & Found Detective

**Audit Scope & Commit:** Read-only code review of `/Users/sripavantejbalam/Desktop/H2S` (`origin/main` at `f30bc24`), verified directly against repository files and command execution on **2026-12-08**.

**Legend:**
- `✅ DONE` — implemented, wired up, and working
- `🟡 PARTIAL` — exists but incomplete, not wired up, or untested
- `❌ MISSING` — not implemented
- `⚠️ RISK` — implemented but has a bug, security issue, or rule violation

---

## Command Verification Results

| Command | Result | Exact Observed Output Summary |
| --- | --- | --- |
| `npm run typecheck` | ✅ PASS | `tsc -p tsconfig.tests.json` exited `0` |
| `npm run lint` | ✅ PASS | `eslint src tests vite.config.ts --max-warnings 0` exited `0` (0 warnings/errors) |
| `npm test` | ✅ PASS | `vitest run` — **11 test files passed (11)**, **31 tests passed (31)** in `8.88s` |
| `npm run test:coverage` | ❌ MISSING | `npm error Missing script: "test:coverage"` (`@vitest/coverage-*` not installed) |
| `npm run build` | ✅ PASS | `tsc -b && vite build` — `1660` modules transformed in `3.12s` (`dist/index.html` `0.58 kB`, `index-*.css` `49.31 kB`, `leaflet-src-*.js` `149.97 kB`, `index-*.js` `322.95 kB`) |
| `npm run format:check` | ❌ MISSING | Not defined in `package.json`; Prettier is not installed |
| `npm run test:e2e` | ❌ MISSING | Not defined in `package.json`; Playwright and `axe-core` are not installed |

---

## 1. How It Is Built

### Actual Tech Stack
- **UI & Routing:** `react` `18.3.1`, `react-dom` `18.3.1`, `react-router-dom` `7.18.5`, `lucide-react` `0.469.0`, `tailwindcss` `3.4.19` (`src/styles.css` + custom CSS sheets `forms.css`, `intake.css`, `maps.css`, `polish.css`, `responsive.css`) | `package.json` | Verified runtime & styling stack in Vite React SPA.
- **Language & Build:** `typescript` `5.9.3` (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitReturns: true`), `vite` `7.3.8`, `tsx` `4.23.15` | `tsconfig.json`, `package.json` | Node engine `^20.19.0 || >=22.12.0`; runs `node --import tsx src/server/start.ts`.
- **AI & Validation:** `@google/genai` `3.8.0`, `zod` `3.25.76` | `package.json` | All Gemini requests and runtime schemas use Zod.
- **Server & Image Processing:** Native `node:http` (`src/server/start.ts`) + Web Fetch `Request`/`Response` handler (`src/server/caseApi.ts`), `pngjs` `7.0.0` | `src/server/start.ts`, `src/services/imageRedaction.ts` | Express is **not** installed despite `AGENTS.md` mentioning Express.
- **Mapping:** `leaflet` `1.9.4` (OpenStreetMap tiles + Photon Komoot search, default) + optional Google Maps JS API & Places API (`@types/google.maps` `3.58.1`) | `src/components/MapView.tsx`, `src/services/maps.ts`, `src/services/openStreetMap.ts` | Switches provider via `VITE_MAP_PROVIDER=google` and `VITE_GOOGLE_MAPS_API_KEY`.
- **Testing & Linting:** `vitest` `3.2.7`, `@testing-library/react` `^16.3.0`, `@testing-library/dom` `^10.4.1`, `jsdom` `20.0.3`, `eslint` `9.39.5`, `typescript-eslint` `8.75.0` | `package.json`, `vite.config.ts`, `eslint.config.mjs` | Zero Supertest, Playwright, axe-core, or coverage plugin.

### Actual Folder Structure
- `/` | Configs (`package.json`, `tsconfig*.json`, `vite.config.ts`, `eslint.config.mjs`, `Dockerfile`, `.env.example`), docs (`README.md`, `EVALUATION.md`, `AGENTS.md`), and `index.html`.
- `.github/workflows/` | Single GitHub Actions workflow (`verify.yml`) running `npm ci` and `npm run check` on Node 22.
- `src/` | Root entry (`main.tsx`, `App.tsx`, `config.ts`, CSS stylesheets); **no** `src/shared/`, `src/client/`, `src/routes/`, or `src/middleware/` split from `AGENTS.md`.
- `src/domain/` | Pure domain rules, constants, and Zod schemas (10 files: `campus.ts`, `claimPolicy.ts`, `geo.ts`, `handoverToken.ts`, `recovery.ts`, `schemas.ts`, `scoring.ts`, `time.ts`, `types.ts`, `webSearch.ts`).
- `src/agents/` | Gemini and local deterministic agents (11 files: `agentSchemas.ts`, `coordinator.ts`, `intakeAgent.ts`, `interrogatorAgent.ts`, `localCoordinator.ts`, `localIntake.ts`, `localMatcher.ts`, `matcherAgent.ts`, `notifierAgent.ts`, `redactorAgent.ts`, `webSearchAgent.ts`).
- `src/services/` | Persistence adapters (`memoryRepository.ts`, `httpRepository.ts`), projections (`caseProjection.ts`, `caseSnapshot.ts`), Gemini wrapper (`gemini.ts`), image processing (`imageEvidence.ts`, `imageRedaction.ts`), recovery state machine (`recoveryWorkflow.ts`), map services (`maps.ts`, `openStreetMap.ts`), seed fixtures (`seedReports.ts`).
- `src/server/` | Connected Node HTTP server (`start.ts`), REST/cookie API (`caseApi.ts`), in-memory pilot orchestrator (`caseService.ts`), private clue vault (`clueVault.ts`), rate limiter (`searchLimiter.ts`).
- `src/hooks/` | `useCases.ts` (`useSyncExternalStore` subscription) and `useLiveLocation.ts` (opt-in browser geolocation watcher).
- `src/components/` | Shared layout (`Shell.tsx`), Detective's Notebook (`Notebook.tsx`), forms (`FormField.tsx`, `Report*Step.tsx`, `ReportPlaceField.tsx`, `ReportMapPicker.tsx`), maps (`MapView.tsx`, `CampusMap.tsx`, `GoogleCampusMap.tsx`, `LiveLocationControls.tsx`), cards (`CaseCard.tsx`, `caseFormat.ts`).
- `src/pages/` | 9 SPA views (`CaseDesk.tsx`, `CaseFile.tsx`, `ReportForm.tsx`, `ReportLost.tsx`, `ReportFound.tsx`, `Recovery.tsx`, `Alerts.tsx`, `PrecinctMap.tsx`, `WebSearch.tsx`, plus `reportFields.ts`).
- `tests/` | 11 Vitest suites (`31` tests total) covering domain, Gemini wrapper, agents, API recovery, OpenStreetMap geocoding, live location, and React forms.

### Gemini Model Configuration
- `⚠️ RISK` | `.env.example:2`, `src/server/start.ts:17`, `src/services/gemini.ts:40` | Default model is configured as `'gemini-3.8-flash'` (validated only by `/^gemini-[\w.-]+$/`), created once at boot in `src/server/start.ts:34` when `GEMINI_API_KEY` is present; if `'gemini-3.8-flash'` is unavailable on live Gemini endpoints, live API calls fail unless `GEMINI_MODEL` is overridden.

### System Wiring
- **Client → Repository Abstraction (`src/main.tsx:18-23`, `src/services/httpRepository.ts`, `src/services/memoryRepository.ts`):** At startup, `main.tsx` probes `/api/cases` (unless `VITE_STATIC_HOST=1`) via `discoverServerRepository`; when served by `src/server/start.ts`, it injects `<meta name="sherlost-server" content="1" />` and connects `httpRepository` (polling every `650ms` while processing, `4500ms` idle). Otherwise it falls back to deterministic `memoryRepository`.
- **Server → Agents (`src/server/caseApi.ts`, `src/server/caseService.ts`):** `start.ts` creates `createCaseService(gemini)` and wraps it with `createCaseApi`. Sessions use an HMAC-SHA256 signed `HttpOnly; SameSite=Strict` cookie (`sherlost-session`). Submissions return HTTP `202` and run asynchronously in a serialized promise queue (`queue`), invoking `coordinate()` (`src/agents/coordinator.ts`) when `GEMINI_API_KEY` is configured or `localCoordinator` otherwise.
- **Google Services Connections:** Only `@google/genai` (`src/services/gemini.ts` for intake/redactor/matcher/webSearch) and optional Google Maps JS + Places API (New) (`src/services/maps.ts`, `src/components/GoogleCampusMap.tsx`) exist. **Firebase (Auth, Firestore, Cloud Storage), Secret Manager, and Cloud Run deployment config/URLs are not connected.**

---

## 2. Current End-to-End Flow

- `✅ DONE` | `src/pages/ReportForm.tsx`, `src/services/httpRepository.ts:75-99`, `src/server/caseService.ts:70-135` | 3-step report wizard validates details + photo (`encodeEvidence` canvas resize <=1024px PNG), campus coordinates/route, and submits to `POST /api/cases` returning `202` while processing runs in the background queue.
- `✅ DONE` | `src/agents/coordinator.ts:15-69`, `src/services/imageRedaction.ts:48-72` | When `GEMINI_API_KEY` is set: `intake` extracts attributes -> (`redactor` on found photos paints `rgb(59,56,53)` over detected bounding boxes + box-blurs image and stores `SecretClue[]` in `clueVault`) -> `matcher` scores candidates -> `notifier` emits participant-scoped alerts.
- `⚠️ RISK` | `src/server/caseService.ts:49-52,114-118`, `src/services/recoveryWorkflow.ts:97-116` | **Broken pipeline handoff:** `clueVault` (`SecretClue[]` generated by `redactorAgent`) and `interrogatorAgent.ts` are **never connected** to `recoveryWorkflow`. Verification instead depends strictly on manual `privateEvidence` (`mark`, `detail`, `noInventoryLabel`) optionally typed by the finder in `ReportReviewStep.tsx:32-44`; found reports submitted with only a photo return `{ role, status: 'unavailable' }` during recovery.
- `✅ DONE` | `src/pages/Recovery.tsx:41-125`, `src/services/recoveryWorkflow.ts:64-93`, `src/domain/handoverToken.ts` | When `privateEvidence` matches via exact normalized strings, the claimant can issue a 256-bit hex pickup code (stored as SHA-256 digest, `15 min` TTL, single-use constant-time verify), and the finder confirms pickup to mark both reports `recovered: true`.

```mermaid
flowchart TD
  U1["Owner / Finder Browser"] -->|"3-step wizard + canvas PNG encode"| API["POST /api/cases (HTTP 202)"]
  API --> CS["caseService serialized queue"]
  CS -->|"No GEMINI_API_KEY"| LOC["localCoordinator + localIntake + localMatcher"]
  CS -->|"GEMINI_API_KEY set"| COORD["coordinator.ts"]
  COORD --> IN["1. intakeAgent (attributes + altText)"]
  IN -->|"kind == found & photo"| RED["2. redactorAgent -> blurEvidence -> image Map"]
  RED -.->|"stored in clueVault (NEVER READ)"| CV["clueVault.ts / interrogatorAgent.ts (DEAD)"]
  IN --> MAT["3. matcherAgent (cached attributes -> Gemini semantic + scoring.ts)"]
  RED --> MAT
  MAT --> NOT["4. notifierAgent (participant alerts)"]
  U2["Manual finder input on Step 3 (privateMark, privateDetail)"] -->|"stored in claimEvidence Map"| REC["recoveryWorkflow.ts (exact string match, no Gemini)"]
  REC -->|"Verified"| CODE["issue -> 15m SHA-256 hex token -> finder confirm -> recovered"]
```

---

## 3. Agents Audit

| Agent | Tag | File Path(s) | One-Line Evidence |
| --- | --- | --- | --- |
| `intakeAgent` | `✅ DONE` | `src/agents/intakeAgent.ts:18-44` | Extracts `{ category, brand, colour, distinguishingFeatures, visibleText, condition, altText }` via Gemini `responseSchema` + Zod validation and generates `descriptionTerms`. |
| `redactorAgent` | `🟡 PARTIAL` | `src/agents/redactorAgent.ts:14-41`, `src/services/imageRedaction.ts:48-72`, `src/server/caseService.ts:115` | Detects `[ymin,xmin,ymax,xmax]` boxes, converts to `[0,1]` `SecretClue[]`, blurs PNG, and stores clues in `clueVault`, **but stored clues are never read by recovery/interrogation**. |
| `matcherAgent` | `✅ DONE` | `src/agents/matcherAgent.ts:20-52`, `src/domain/scoring.ts:26-65` | Filters by category & time plausibility, sends only stored attributes (never raw images, batched up to 12) to Gemini for semantic scores, and computes weighted score (`.35/.25/.20/.20`, >= `0.60`). |
| `interrogatorAgent` | `⚠️ RISK` | `src/agents/interrogatorAgent.ts:12-28`, `src/server/clueVault.ts:16`, `src/services/recoveryWorkflow.ts:103-116` | **Orphaned code:** `interrogatorAgent.run` and `vault.forInterrogator` are never called anywhere at runtime; `recoveryWorkflow` instead asks 3 hardcoded strings in `domain/recovery.ts` and checks normalized literal equality without semantic AI grading or shuffled AI decoys. |
| `notifierAgent` | `🟡 PARTIAL` | `src/agents/notifierAgent.ts:5-14`, `src/pages/Alerts.tsx` | Creates `possible_match` alerts scoped by `recipientId`; works for match alerts (`Alerts.tsx` + topbar bell dot), **but omits `"claim verified"` and `"handover ready"` notification types**. |
| `handoverAgent` | `🟡 PARTIAL` | `src/services/recoveryWorkflow.ts:37,64-93`, `src/domain/handoverToken.ts` | Hardcodes `campusLocations.library` instead of selecting nearest campus safe spot via `domain/geo.ts`, issues 256-bit digest token with **15-minute TTL** (instead of 48h), lacks QR code rendering and "Good Samaritan" finder badge. |
| `coordinator` | `✅ DONE` | `src/agents/coordinator.ts:15-69` | Runs `intake -> (redactor) -> matcher -> notifier` in strict sequence and emits timestamped `caseEventSchema` logs (`step_started`, `step_completed`, `step_failed`). |
| `webSearchAgent` | `✅ DONE` | `src/agents/webSearchAgent.ts:15-39` | Uses Gemini Search grounding (`tools: [{ googleSearch: {} }]`), strips non-HTTPS / credentialed URLs, and gates `suggestionsMarkup` inside a sandboxed `<iframe srcDoc>`. |
| `local*` agents | `✅ DONE` | `src/agents/localCoordinator.ts`, `localIntake.ts`, `localMatcher.ts` | Provides deterministic, keyless token/histogram workflow so local browser demos and offline CI run with zero API calls. |

---

## 4. Scoring Checklist (7 Evaluator Parameters)

### A. Code Quality
- `✅ DONE` | `tsconfig.json:4-17`, `eslint.config.mjs:10-20` | Strict TypeScript (`noImplicitAny`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`), `no-explicit-any: error`, `explicit-module-boundary-types: error`, `no-console: error`.
- `✅ DONE` | `src/**/*` (`wc -l`) | Every file in `src/` stays well under 200 lines (`ReportForm.tsx` max `160` lines); JSDoc present on exports.
- `⚠️ RISK` | `src/agents/interrogatorAgent.ts`, `src/server/clueVault.ts:8,16` | **Dead code:** `interrogatorAgent.run` and `clueVault.forInterrogator` are compiled and linted but completely unreferenced by `caseService` or `recoveryWorkflow`.
- `⚠️ RISK` | `src/domain/campus.ts:2`, `eslint.config.mjs:21-22` | `domain/campus.ts` imports `../config`, violating pure dependency isolation between `domain/` and app config (even though ESLint rule only blocks `services/routes/client/pages/components/hooks`).
- `❌ MISSING` | `package.json:9-18` | No Prettier config or `npm run format:check` script.

### B. Security
- `✅ DONE` | `src/server/caseApi.ts:28-74`, `src/services/caseProjection.ts:6-37`, `src/services/caseSnapshot.ts:14-24` | Signed `HttpOnly; SameSite=Strict` participant session cookie, `Origin === origin` check on all `POST` endpoints, `Cache-Control: no-store`, strict Zod parsing (`strict()`), participant-only match/event projection, coarse campus zone names in public summaries.
- `✅ DONE` | `src/server/start.ts:68-94`, `src/server/caseApi.ts:88-90`, `src/pages/WebSearch.tsx:78-81` | Strong `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: geolocation=(self)`, sandboxed evidence `GET /api/evidence/:id` headers and `<iframe srcDoc>` sandbox.
- `✅ DONE` | `src/services/imageRedaction.ts:12-72`, `src/services/imageEvidence.ts:32-71` | Client checks magic bytes (`matchesMime`) + strips EXIF via canvas; server re-verifies PNG signature, IHDR, <=1024px edge, flattens alpha, paints out clue regions before blurring, and fails closed if redactor schema fails (`tests/agentWorkflow.test.ts:94-108`).
- `✅ DONE` | `src/domain/handoverToken.ts:19-33`, `src/services/gemini.ts:97-102` | Constant-time 64-hex XOR digest compare, atomic single-use redemption, vendor/key errors masked by `GeminiError`.
- `⚠️ RISK` | `src/domain/schemas.ts:6`, `src/services/imageEvidence.ts:64` vs `src/services/imageRedaction.ts:8` | **Upload size mismatch:** Client & Zod allow `maxImageBytes = 8 MB`, while server `decodeEvidence` hard-caps `MAX_EVIDENCE_BYTES = 5 MB` (misleading UI limit + inconsistent boundary).
- `⚠️ RISK` | `src/server/caseApi.ts:26-42`, `src/services/recoveryWorkflow.ts:34-36,56` | **Cookie-reset lockout bypass:** Because participants are identified solely by an anonymous session cookie rather than authenticated user IDs, clearing cookies or using private browsing bypasses `CLAIM_POLICY` failed-attempt lockouts and `searchLimiter` per-viewer caps; `REPORT_LIMIT = 80` in `caseService.ts:74` also opens a trivial global DoS vector (`POST /api/cases` lacks an IP/session rate limiter).
- `⚠️ RISK` | `src/domain/claimPolicy.ts:3`, `src/services/recoveryWorkflow.ts:111-116` | **Incomplete claim abuse controls:** Allows `3` attempts (vs `2` in problem spec), has no cross-item `>3 claims in 24h` suspicious-activity flagging, and logs only in-memory `CaseEvent`s without a server audit log.
- `❌ MISSING` | `firestore.rules` | Firestore security rules file does not exist (no Firestore integration).

### C. Efficiency
- `✅ DONE` | `src/agents/intakeAgent.ts:29-43`, `src/agents/matcherAgent.ts:20-52` | Gemini intake/redaction runs once at submission, caches `descriptionTerms` + color histogram, and `matcherAgent` sends only stored attribute JSON (verified by `tests/agentWorkflow.test.ts:40`).
- `✅ DONE` | `src/services/imageEvidence.ts:40-60`, `src/components/CampusMap.tsx:37` | Resizes images to `<= 1024px` client-side before upload; `CampusMap` dynamically imports `leaflet` (`149.97 kB` split chunk).
- `🟡 PARTIAL` | `src/App.tsx:1-13`, `src/services/imageEvidence.ts:54` | Pages (`PrecinctMap`, `WebSearch`, `Recovery`) are eagerly imported in the main bundle (`index-*.js` `322.95 kB`) without `React.lazy`; client encodes resized images via `toDataURL('image/png')` rather than lossy WebP/JPEG compression, inflating base64 payload sizes; `useCases()` re-renders consumers on every snapshot without component memoization (`React.memo`).

### D. Testing
- `✅ DONE` | `tests/*.test.{ts,tsx}` | `11` test files, `31` tests all passing (`typecheck` + `lint` + `test` + `build` in CI `.github/workflows/verify.yml`); solid tests for domain scoring/geo/token (`domain.test.ts`), Gemini retry/timeout/error masking (`gemini.test.ts`), redaction fail-closed (`agentWorkflow.test.ts`), session-isolated recovery & concurrent confirm (`recovery.test.ts`), forms & GPS (`reportForms.test.tsx`, `locationFlow.test.tsx`).
- `🟡 PARTIAL` | `tests/` | `interrogatorAgent.ts`, `CampusMap.tsx`, `GoogleCampusMap.tsx`, `PrecinctMap.tsx`, `Alerts.tsx`, `start.ts`, and real live-key integration have zero unit/integration test coverage.
- `❌ MISSING` | `package.json`, `e2e/` | Missing `test:coverage` script (80% coverage threshold unverified), missing Supertest HTTP tests over real Express/Node socket, and missing Playwright + `axe-core` e2e specs.

### E. Accessibility
- `✅ DONE` | `src/components/Shell.tsx:31-58`, `src/components/FormField.tsx:13-23`, `src/components/Notebook.tsx:15-19`, `src/pages/CaseFile.tsx:56-58` | Proper landmarks (`aside`, `nav`, `header`, `main`), single `h1` per page, skip-to-content link, `:focus-visible` outlines, `FormField` `aria-invalid` + `aria-describedby`, `role="status"`/`role="alert"` live regions, numeric `%` next to `<meter>`, accessible landmark list alongside canvas maps.
- `🟡 PARTIAL` | `src/responsive.css:31`, `src/services/caseSnapshot.ts:21` | `@media (prefers-reduced-motion: reduce)` covers only `.case-card { transition: none; }`; redacted image uses static generic category `alt` rather than AI-generated `altText` (`attributes.altText` stays unused server-side); `Shell.tsx` has no `<footer>`.
- `❌ MISSING` | `e2e/` | No automated `axe-core` WCAG AA contrast / keyboard audit has been run (`EVALUATION.md:18` confirms this remains open).

### F. Problem Alignment
- `✅ DONE` | `src/domain/scoring.ts`, `src/agents/coordinator.ts`, `src/components/Notebook.tsx`, `src/pages/Alerts.tsx` | Connects lost & found across visual/description/time/location scores, runs multi-agent intake/redaction/matching/notification pipeline, renders live Detective's Notebook, notifies matched participants.
- `🟡 PARTIAL` | `src/domain/recovery.ts`, `src/services/recoveryWorkflow.ts`, `src/domain/handoverToken.ts` | Ownership verification & decoy work **only** when the finder manually types 2 clue fields + checks "no campus inventory label" — **does not** generate personalized challenge/decoy questions from Gemini-redacted bounding boxes (`SecretClue[]`), **does not** use Gemini semantic grading (`"cat sticker" == "a sticker of a cat"`), **does not** render QR handover codes or a "Good Samaritan" finder badge, and expires tokens in 15m instead of 48h.
- `❌ MISSING` | `src/components/ReportIncidentStep.tsx`, `src/App.tsx` | Missing natural-language day-itinerary parser ("library at 10, canteen around 1, 4pm bus" -> Gemini stops) and missing **admin-restricted Precinct page** (Gemini weekly insight, 30-day unclaimed donation queue, suspicious claims audit queue).

### G. Google Services Usage
- `✅ DONE` | `src/services/gemini.ts`, `src/agents/*`, `src/services/maps.ts` | Clean `@google/genai` `3.8.0` structured-output (`responseSchema`) integration + Google Search grounding (`webSearchAgent.ts`) + optional Google Maps JS & Places API (New) (`GoogleCampusMap.tsx`, `maps.ts`).
- `🟡 PARTIAL` | `src/components/GoogleCampusMap.tsx:106-134`, `src/config.ts:22` | Defaults UI map to OpenStreetMap unless `VITE_MAP_PROVIDER=google` + key are built in; uses custom DOM `OverlayView` circles rather than Google Maps `HeatmapLayer` (`visualization` library).
- `❌ MISSING` | `package.json`, `src/server/` | Zero usage of **Firebase Auth** (Google Sign-In), **Cloud Firestore**, **Firebase Cloud Storage**, **Secret Manager**, or live **Cloud Run** deployment (`Dockerfile` exists, but no Cloud Run deploy URL or Firebase backend).

---

## 5. Hackathon Submission & Repo Hygiene Rules

| Check | Tag | Evidence |
| --- | --- | --- |
| Clean git working tree | `✅ DONE` | `git status --short` returned empty (clean before this `AUDIT.md` addition) |
| Repo size under reasonable limit | `✅ DONE` | `du -sh -I node_modules -I .git .` = `1.2M`; `94` tracked files, `.gitignore` excludes `node_modules/`, `dist/`, `.env*`, `coverage/` |
| Single branch discipline | `⚠️ RISK` | `git branch -a` shows both `main` (`origin/main`) and local archive branch `pre-pull-backup` |
| Secrets safety | `✅ DONE` | `grep` found zero hardcoded keys (`AIza`, `sk-`); `GEMINI_API_KEY` read only from env and never returned/logged |
| Required CI workflows | `🟡 PARTIAL` | `.github/workflows/verify.yml` runs `npm run check`, but `ci.yml`, `codeql.yml`, and `dependency-audit.yml` do not exist |
| Repo docs (`README.md`, `EVALUATION.md`, `AGENTS.md`) | `🟡 PARTIAL` | Present, clear judge walkthrough & architecture notes, **but `AGENTS.md` diverges heavily from reality** (`AGENTS.md` describes Express/Firebase/Playwright/`docs/`), and `docs/*.md` + Cloud Run URL are absent |
| `llms.txt` & `LICENSE` | `❌ MISSING` | Neither `llms.txt` nor `LICENSE` exists at repo root |

---

## 6. Estimated Score per Parameter

| Parameter | Score (/10) | Rationale |
| --- | ---: | --- |
| **Code Quality** | **8.0 / 10** | Very clean strict TypeScript, compact `<160`-line modules, 0 ESLint warnings, Zod everywhere; docked for orphaned `interrogatorAgent.ts` / `clueVault.forInterrogator`, missing Prettier, and doc-vs-code drift in `AGENTS.md`. |
| **Security** | **6.5 / 10** | Strong CSP, magic-byte/IHDR image sanitization, HMAC cookies, origin checks, constant-time token compare, and fail-closed redaction; docked for cookie-bypassable lockouts, missing global API rate limit, 8 MB vs 5 MB mismatch, missing `firestore.rules` / Auth, and lack of suspicious-claim audit logging. |
| **Efficiency** | **7.0 / 10** | Gemini attributes cached once per intake, matcher never resends images, dynamic `leaflet` import, client canvas downscaling; docked for PNG re-encoding (`toDataURL('image/png')`), eager page imports (no `React.lazy`), and unmemoized list renders. |
| **Testing** | **6.0 / 10** | `31/31` fast, realistic Vitest/RTL/HTTP-handler tests including concurrent pickup & malformed redaction; docked for missing `test:coverage`, missing Playwright + axe e2e, and zero tests for `interrogatorAgent` or map components. |
| **Accessibility** | **7.5 / 10** | Strong keyboard flow, `FormField` error association, skip link, `aria-live` updates, `%` + `<meter>`, landmark text fallback for maps; docked for missing `<footer>`, minimal `prefers-reduced-motion`, generic redacted `alt` text, and no verified `axe-core` scan. |
| **Problem Alignment** | **5.5 / 10** | Core report/redaction/matching/notebook/handover loop works, **but the signature innovation is disconnected**: `redactorAgent` secret clues are never used for dynamic/decoy/AI-graded interrogation, natural-language lost-path parsing is missing, and the admin Precinct dashboard (heatmap insights, 30-day donations, suspicious claims) is absent. |
| **Google Services** | **4.5 / 10** | Good `@google/genai` structured JSON + search grounding wrapper and optional Maps/Places code, **but zero Firebase Auth, Firestore, Cloud Storage, Secret Manager, or live Cloud Run deployment** (`gemini-3.8-flash` default string also poses a runtime risk). |
| **Weighted Total** | **45.0 / 70** | Solid connected Node/React pilot architecture (~64%); bridging the Redactor→Interrogator link, Firebase/Auth, Admin Precinct, and coverage/e2e lifts this to hackathon-winning level. |

---

## 7. Top 15 Fixes (Ordered by Score Impact)

1. **Wire `clueVault` + `interrogatorAgent` into `recoveryWorkflow`** (`src/server/caseService.ts`, `src/agents/interrogatorAgent.ts`, `src/services/recoveryWorkflow.ts`): Pass `vault.forInterrogator` to recovery, generate 2 dynamic clue questions + 1 shuffled decoy from redactor `SecretClue[]` (with manual `privateEvidence` fallback when keyless), and grade answers semantically with Gemini (`"cat sticker" == "a sticker of a cat"`). *(Impact: Problem Alignment, Code Quality)*
2. **Add Firebase Auth + Firestore + Cloud Storage adapters** (`src/services/repository.ts`, new `firestoreRepository.ts`, `storage.ts`, `firestore.rules`): Replace anonymous cookie-only identity and in-memory `Map`s (`REPORT_LIMIT = 80`) with verified Firebase ID tokens, durable Firestore persistence, private Cloud Storage originals vs public blurred images, and strict `firestore.rules`. *(Impact: Google Services, Security)*
3. **Add `Admin / Precinct` page with role guard** (`src/pages/Precinct.tsx`, `src/App.tsx`, `src/server/caseService.ts`): Implement role-restricted precinct console showing hotspot density, Gemini-generated weekly trend insight, 30-day unclaimed donation candidates, and suspicious-claims audit queue. *(Impact: Problem Alignment, Security, Google Services)*
4. **Upgrade `claimPolicy.ts` to 2-attempt lockout + 24h multi-claim anomaly flag + audit log** (`src/domain/claimPolicy.ts`, `src/services/recoveryWorkflow.ts`): Enforce 2-attempt limit, flag users claiming >3 distinct items within 24 hours, and persist an immutable server-only `auditLog` keyed by verified user ID (not resettable cookies). *(Impact: Security, Problem Alignment)*
5. **Verify/update default Gemini model ID & enable Maps by default when configured** (`src/services/gemini.ts`, `src/server/start.ts`, `.env.example`): Confirm `GEMINI_MODEL` matches a valid published Gemini Flash model ID (`gemini-2.5-flash` or current live model) and test live `@google/genai` + Google Maps JS HeatmapLayer end-to-end. *(Impact: Google Services, Code Quality)*
6. **Add natural-language itinerary parser on Report Lost** (`src/pages/ReportForm.tsx`, `src/components/ReportIncidentStep.tsx`, new Gemini parser helper): Convert plain-language day descriptions (*"library at 10, canteen around 1, 4pm bus"*) into structured `{ place, approxTime }` campus coordinates mapped on the route polyline. *(Impact: Problem Alignment, Google Services)*
7. **Upgrade handover UX: 48h TTL option, QR code display, safe-spot geo pick, and Good Samaritan badge** (`src/domain/handoverToken.ts`, `src/services/recoveryWorkflow.ts`, `src/pages/Recovery.tsx`): Select nearest safe pickup desk using `domain/geo.ts`, display handover code as an accessible QR code + copyable text, set configurable 48h TTL, and award a finder badge upon completion. *(Impact: Problem Alignment, Accessibility)*
8. **Align upload size limit (5 MB vs 8 MB) and switch client compression to JPEG/WebP** (`src/domain/schemas.ts`, `src/services/imageEvidence.ts`, `src/components/ReportDetailsStep.tsx`): Standardize `maxImageBytes = 5 * 1024 * 1024` across schema, UI copy, and server decoder; use WebP/JPEG (`0.82` quality) for smaller uploads. *(Impact: Security, Efficiency)*
9. **Add `test:coverage` (`@vitest/coverage-v8`) and `interrogatorAgent` / map tests** (`package.json`, `tests/`): Add coverage enforcement (`>= 80%` on `domain/` & `agents/`) and add tests for `interrogatorAgent`, decoy shuffling, semantic grading, and map fallback behavior. *(Impact: Testing)*
10. **Add Playwright + `@axe-core/playwright` E2E & accessibility suite** (`e2e/`, `package.json`): Automate keyboard-only flow, report -> match -> verify -> handover assertions, WCAG AA contrast, and assert secret clues never render in DOM across routes. *(Impact: Testing, Accessibility)*
11. **Add lazy route loading and React memoization** (`src/App.tsx`, `src/components/CaseCard.tsx`, `src/components/Notebook.tsx`): Lazy-load `PrecinctMap`, `WebSearch`, `Recovery`, and Admin pages via `React.lazy` + `Suspense`, and memoize card/notebook items. *(Impact: Efficiency)*
12. **Add global API rate limiting and abuse protection** (`src/server/caseApi.ts`): Rate-limit `POST /api/cases`, `POST /api/recovery`, and `GET /api/evidence/:id` alongside `searchLimiter` so unauthenticated floods cannot exhaust `REPORT_LIMIT = 80`. *(Impact: Security)*
13. **Improve accessibility polish & alt text fidelity** (`src/components/Shell.tsx`, `src/services/caseSnapshot.ts`, `src/responsive.css`): Add semantic `<footer>`, expand `prefers-reduced-motion` across all transitions/animations, and expose non-leaking AI-generated visual alt text safely alongside redacted notices. *(Impact: Accessibility)*
14. **Decouple `domain/campus.ts` from `src/config.ts` and sync `AGENTS.md` / `docs/`** (`src/domain/campus.ts`, `AGENTS.md`, `docs/`): Inject campus center/radius parameters into `domain/campus.ts` so `domain/` has zero external imports; align `AGENTS.md` & `README.md` with actual file paths and Cloud Run deployment steps. *(Impact: Code Quality)*
15. **Add repo submission hygiene files & clean local branch** (`package.json`, `.github/workflows/`, `llms.txt`, `LICENSE`): Add Prettier (`format:check`), `ci.yml`/`codeql.yml`/`dependency-audit.yml` workflows, `llms.txt`, `LICENSE`, deploy to Cloud Run, and delete the local `pre-pull-backup` branch before final push. *(Impact: Hackathon Submission Rules, Testing)*
