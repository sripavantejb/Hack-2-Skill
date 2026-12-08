# Google services

Sherlost does not use Firebase Authentication. There is no Google sign-in, no ID token, and no admin custom claim.

| Service | Use |
| --- | --- |
| Cloud Run | Hosts the Express server and the built client. |
| Firestore | Production case, clue, and handover records when `STORE=firestore`. |
| Cloud Storage | Private original photos and signed redacted URLs. |
| Secret Manager | `GEMINI_API_KEY`, `SESSION_SECRET`, and `ADMIN_KEY`. |
| Gemini API | Intake, redaction, matching, interrogation, itinerary, precinct insight, and grounded web search. |
| Maps JavaScript, Places, Geocoding | Optional. `GET /api/client-config` may return a browser key. Otherwise the map is OpenStreetMap. |
| Cloud Logging and Error Reporting | Runtime logs from Cloud Run. |

Firebase Admin is used for Firestore and Cloud Storage only. App Check, FCM, and Firebase Authentication are not configured. The app still works when those products are absent: alerts stay in the app, and the map falls back to OpenStreetMap.
