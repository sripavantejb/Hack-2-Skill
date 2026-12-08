# Hackathon evaluation

## Start here

Run `npm ci` followed by `npm run check`. This type-checks the project, runs the complete suite, and builds the browser bundle. The checks use deterministic fixtures and injected provider responses. They require no credentials or network calls after dependencies are installed.

For a judge walkthrough, run `npm run dev`. Open **Try the sample case**, choose **Verify ownership**, and open **Sample answers for the demo**. Verify the case, issue a pickup code, and confirm the pickup. The demonstration uses a fictional pair of reports and lets one browser try both participant roles. A connected pilot enforces distinct owner and finder sessions.

## Evidence and assessment

This is a self-assessment against the criteria below. Event organizers may use a different rubric.

| Criterion | Score | Evidence | Remaining validation |
| --- | ---: | --- | --- |
| Report-to-recovery completeness | 22/25 | `tests/judgeDemo.test.tsx` exercises the browser workflow and `tests/recovery.test.ts` exercises separate API participants. | The connected pilot needs durable storage and campus identity before production use. |
| AI integration and usefulness | 16/20 | `tests/agentWorkflow.test.ts` covers intake, redaction, matching, notifications, and failure handling. `tests/webSearch.test.ts` covers structured grounding and source validation. | A live Gemini call requires credentials. Recovery grades finder-entered details deterministically. |
| Privacy and abuse resistance | 16/20 | `tests/recovery.test.ts` covers participant authorization, failed-attempt lockout, expired codes, rotation, and concurrent confirmation. `tests/agentWorkflow.test.ts` checks that secrets and original pixels stay private. | Pilot cookies identify a session rather than a campus account. Moderation and retention are outside this release. |
| Usability and accessibility | 12/15 | `tests/judgeDemo.test.tsx`, `tests/reportForms.test.tsx`, and `tests/locationFlow.test.tsx` verify labeled controls, status changes, and task completion. | A physical-device walkthrough and a full accessibility audit remain open. |
| Mapping and external services | 8/10 | `tests/locationFlow.test.tsx` verifies permission, accuracy, selection, and cleanup. `tests/osmPlaces.test.ts` verifies geofencing and cache reuse. | Public map tiles, GPS on a physical phone, and live provider responses require a hosted or local browser run. |
| Reproducibility and documentation | 9/10 | `npm run check`, the lockfile, the Dockerfile, the included GitHub Actions workflow, and the sample data. | The GitHub workflow runs once these files are committed to a repository. |
| **Total** | **83/100** | Local project assessment. | No organizer score or deployment is implied. |

## Code landmarks

- `src/server/caseService.ts` owns report processing and private evidence storage.
- `src/agents/coordinator.ts` runs the Gemini investigation workflow. `src/agents/localCoordinator.ts` supports setup without keys.
- `src/domain/scoring.ts` defines weights, the category gate, and reasons shown to the owner.
- `src/services/recoveryWorkflow.ts` owns claim attempts, approval, role checks, code rotation, and atomic in-process pickup confirmation.
- `src/server/caseApi.ts` enforces same-origin writes, signed sessions, and request limits.
- `src/services/caseProjection.ts` controls which cases, matches, and events each participant sees.
- `src/hooks/useLiveLocation.ts` controls the device watcher. `src/services/caseSnapshot.ts` replaces exact coordinates with a campus landmark in listings.
