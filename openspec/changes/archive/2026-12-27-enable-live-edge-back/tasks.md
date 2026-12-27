# Tasks

## 1. Live edge dismissal

- [x] 1.1 Enable the host gesture for Board actions and their views. Test eligibility, dismissal, repeated opening and stale Back in the dashboard browser test.
- [x] 1.2 Acknowledge successful dismissal after the top surface closes. Verify guarded saves and ordinary Back in the navigation browser test.

## 2. Integration

- [x] 2.1 Run focused unit tests, frontend checks and build, conformance TypeScript, affected Chromium and WebKit tests, and strict OpenSpec validation.

## Evidence

- All 14 focused host Back and menu swipe tests passed. Svelte checks, frontend build, affected lint and formatting checks, and conformance TypeScript passed.
- Chromium and WebKit passed live-menu-swipe, navigation, controller-selection, motion and navigation-restoration. These exercised the host message and completion callback in a browser. The existing UIKit recognizer and animation were unchanged and were not run on iOS.
- Strict change and app-navigation validation and the repository spec checks passed.
