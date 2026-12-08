# Accessibility

Sherlost targets WCAG 2.1 AA on the campus pages. `e2e/accessibility.spec.ts` fails the build when axe reports a serious or critical violation, and it completes a claim with the keyboard only.

| Criterion | Implementation | Check |
| --- | --- | --- |
| 1.1.1 Non-text content | Evidence images use the agent alt text. The pickup QR has the name “One-time pickup verification QR code”. Decorative icons are `aria-hidden`. | `e2e/report-found.spec.ts`, `e2e/handover.spec.ts` |
| 1.3.1 Info and relationships | Desk counts are a `dl` whose `div` children contain only `dt` and `dd`. Inputs use `FormField` labels. | `e2e/accessibility.spec.ts` |
| 1.4.3 Contrast | Campus colours live in `src/styles.css` and `src/polish.css`. Axe contrast failures are serious and fail the e2e spec. | `e2e/accessibility.spec.ts` |
| 2.1.1 Keyboard | The claim form is reachable by Tab. Focus uses a visible outline. | `e2e/accessibility.spec.ts` |
| 2.4.1 Bypass blocks | “Skip to content” moves focus to `#main-content`. | `src/components/Shell.tsx` |
| 2.4.2 Page titled | The document title stays “Sherlost · Campus Lost & Found”. Each route has one `h1`. | Page components under `src/pages` |
| 2.4.3 Focus order | Route changes focus the main element. | `src/components/Shell.tsx` |
| 2.4.6 Headings and labels | Visible text is the accessible name. Links and cards do not override that name with a shorter `aria-label`. | `e2e/accessibility.spec.ts` |
| 3.3.1 Error identification | Form errors use `role="alert"`. | `src/pages/ReportForm.tsx`, `src/pages/Recovery.tsx` |
| 4.1.3 Status messages | The notebook live region announces the latest agent step. Claim results and the Good Samaritan badge use `role="status"`. | `src/components/Notebook.tsx`, `e2e/real-claim.spec.ts` |

The campus map has a landmark list beside it (`src/pages/PrecinctMap.tsx`) so the pins are not the only way to read locations.
