# Tasks

## 1. Live board menu

- [x] 1.1 Implement the approved card layout and actions, preserving existing interaction and controller gates.
- [x] 1.2 Update focused browser coverage for the layout, fault states, navigation and paused-ride finalization.
- [x] 1.3 Verify frontend checks and affected browser flows, then sync and archive the change.

## Verification

- The frontend production build, Svelte checks, focused lint and formatting, conformance TypeScript checks, and 40 unit tests passed.
- Chromium and WebKit passed focused menu layout and activation, selector outline, lighting and Refloat controls, ride continuity, location, navigation and editor flows. Browser coverage includes the full Disable Refloat label at 320 and 390 CSS pixels.
- The change and canonical dashboard spec validated. The canonical spec retains 13 existing editorial warnings and has no new warnings.
