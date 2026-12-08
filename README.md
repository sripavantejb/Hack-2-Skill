# Sherlost — The Lost & Found Detective

Sherlost connects campus lost and found reports. The case desk starts with six found items and four lost reports on the fictional Westbridge Campus. A report opens a case file with its investigation timeline and ranked matches. Matched participants can verify ownership and confirm pickup with an expiring code.

## Judge walkthrough

1. Start the demo and select **Try the sample case** on the case desk.
2. Open **Verify ownership** and expand **Sample answers for the demo**.
3. Verify ownership, get a pickup code, then enter it under **Confirm pickup**.
4. Open the recovered case and review its investigation notebook.

See [EVALUATION.md](EVALUATION.md) for the rubric, test evidence, and known limits.

## Run the demo

Use Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
```

The browser-local demo needs no credentials. It compares local photo colour profiles and item descriptions. It keeps original photos off case listings and resets when the page reloads. Use `VITE_STATIC_HOST=1 npm run build` for a static host without history-route rewrites.

## Run the connected pilot

The connected pilot can accept reports across browser sessions without a Gemini key. To enable Gemini analysis, photo redaction, and in-app web search, set `GEMINI_API_KEY` privately in the server environment or an untracked `.env` file. The default model is `gemini-3.8-flash` and can be changed with `GEMINI_MODEL`. The keyless server uses the local matching agents and keeps uploaded photos off public listings.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4173. Use two separate browser sessions to try a lost report and a matching found report. The server assigns a signed participant session to each browser. The case file shows each completed or failed agent step as the browser fetches updates.

The Dockerfile packages the same Node server and UI. For an HTTPS deployment, configure the exact external origin via `SHERLOST_ORIGIN` and provide the Gemini key through the host's secrets configuration. Keep the pilot behind an authenticated access boundary. Its reports, original-image processing jobs, private clues, and participant sessions are process-local. Restarting the server clears that state. Use a single instance for this pilot.

Gemini, Firebase Auth, Firestore, Cloud Storage, and Google Maps are separate integration points. This pilot connects Gemini and uses its own session isolation and in-memory case store. A production campus rollout still needs durable storage, campus authentication, managed retention, and production traffic controls. The connected recovery flow uses private details provided by the finder, independent of the Gemini image pipeline. The finder confirms that the item has no campus inventory label before enabling the decoy question. The claimant answers all three questions and can issue a 15-minute pickup code after verification. Only the matched finder can redeem it. The server stores the code digest and marks both reports recovered after confirmation.

To reproduce the connected flow, use two browser profiles. File a lost report in one and a found report in the other. Use matching item names, descriptions, categories, and campus locations. Set the found timestamp shortly after the loss window. Add two known private details and confirm the absent inventory label on the found form. In the owner profile open **Verify ownership**, answer both details and enter **No label**. Issue the code, then open **Manage pickup** in the finder profile and confirm it.

## OpenStreetMap and live location

OpenStreetMap is the default map provider and requires no API key. Campus Map shows aggregated lost-and-found locations, a density overlay, and a text directory. Reporters can select a campus landmark, drop a map pin, pick a search result, or tap **Use current location** for a one-time, campus-checked position fix. The reporting wizard shows the chosen place and time for review before filing. Lost reports accept an exact time or a time range and can include multiple ordered stops. The dashed line previews the entered route. Walking directions open in OpenStreetMap from the first stop to the final stop.

Device location works on HTTPS or localhost after permission is granted. The campus map displays GPS accuracy and follows the device while its live-location control is active. The report form takes a single position reading and shows the estimated accuracy next to the selected place. A report can save a fresh, accurate GPS fix after the reporter selects it. The server independently checks the campus boundary. Public cases show the nearest named campus landmark instead of the exact location. Walking directions use the origin and destination after the user opens the external link.

Place search uses Photon with campus bounds, explicit submission, and an in-tab cache. The public [OpenStreetMap tile service](https://operations.osmfoundation.org/policies/tiles/) and [Photon demo](https://github.com/komoot/photon#demo-server) are configured for a low-volume pilot. For a campus rollout, set `VITE_OSM_TILE_URL` and `VITE_OSM_SEARCH_URL` before building and set the matching `SHERLOST_MAP_TILE_ORIGIN` and `SHERLOST_MAP_SEARCH_ORIGIN` in the Node environment.

Google Maps is optional. Set `VITE_MAP_PROVIDER=google`, a referrer-restricted `VITE_GOOGLE_MAPS_API_KEY`, and a map ID before building. Enable Maps JavaScript API and Places API (New) on that key's project. Google place results stay on the Google map.

## Web search

The separate Web Search page accepts a query entered by the user. A Gemini-enabled server returns a Google Search-grounded summary and source links. The server validates payloads and applies per-session and global search limits. A keyless setup offers a direct Google results link. Private case records and GPS fixes are kept out of the search request.

## Agent workflow

| Agent | Responsibility |
| --- | --- |
| Intake | Extracts and caches category, brand, colour, features, visible text, condition, and model-generated alt text |
| Redactor | Detects identifying features on found photos, removes their pixels, and saves clue descriptions separately |
| Matcher | Filters candidates by category and chronology, sends stored attributes for semantic scores, and applies the weighted domain rules |
| Notifier | Creates participant-scoped in-app alerts for qualifying pairs |
| Coordinator | Executes the workflow in order, publishing timestamped case activity as each stage runs |
| Interrogator and handover | Verify finder-entered private details and an absent-label question, then enforce role-specific pickup codes and record completion |

The matcher uses visual similarity (35%), semantic description similarity (25%), campus location or route proximity (20%), and time plausibility (20%). The cutoff is 60%. Photos are never sent to the matcher. It uses the cached colour profile. Intake and redaction read the normalized evidence image during their respective initial steps.

The case API never returns originals, model responses, claim answers, private descriptions, or representations of the secret clues. It publishes only the redacted PNG and a category-level alt label. The model-generated alt text stays private in case it names an identifying detail. A malformed redaction result fails the investigation and leaves the image unpublished.

## Repository checks

[AGENTS.md](AGENTS.md) records the engineering rules and target architecture. The
current release uses the Node HTTP server and an in-memory repository. Express,
Firebase Auth, Firestore, Cloud Storage, and the Cloud Run deployment are target
integrations. The current automated checks use Vitest and React Testing Library
with direct HTTP-handler tests. The formatter, coverage gate, and Playwright
plus axe commands are still pending.

## Verify

```sh
npm run check
```

Tests cover the report forms, domain policies, Gemini response validation and retry, agent sequencing, participant isolation, and the redaction failure path. Gemini tests use an injected transport so they do not require a key or spend API quota.

### Runtime flow

```mermaid
flowchart TD
  R["Filed report"] --> M["Analyze and rank matches"]
  M --> A["Notify matched participants"]
  A --> C["Verify ownership"]
  C --> P["Issue a pickup code"]
  P --> F["Finder confirms return"]
  F --> D["Both cases marked recovered"]
```
