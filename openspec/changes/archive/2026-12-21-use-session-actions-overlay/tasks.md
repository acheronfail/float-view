## 1. Review controls

- [x] 1.1 Reuse the action overlay and preserve display, export and management behaviour.
- [x] 1.2 Remove the navigator, add review marker visibility and retain direct grouped selection.

## 2. Verification

- [x] 2.1 Update interaction coverage and check the frontend, conformance types, browser behaviour and screenshots.

## Evidence

Svelte check, frontend build, seven focused Vitest tests, changed-file lint and formatting, and conformance TypeScript passed. Chromium and WebKit passed 36 checks across session, chart, map, modal and header tests. The ten checks covering the overlay, marker interaction, touch timeline and shared controls passed again after large-text adjustments. Reviewed mobile and wide mock screenshots including 200% text.
