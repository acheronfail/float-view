# Tasks

## 1. Dashboard input

- [x] 1.1 Implement direction locking and release gating with unit tests for drift, reversal and cancellation.
- [x] 1.2 Connect the themed preview, feedback and header menu. Verify both edges, views, scroll, widgets and editing with browser tests.

## 2. Integration

- [x] 2.1 Run affected frontend checks, build and menu regression coverage. Record results and validate specs.

## Evidence

- All 843 frontend tests, production build, Svelte check, affected lint and formatting, and conformance TypeScript passed.
- Chromium and WebKit passed live-menu-swipe, live-menu, custom-dashboard, navigation and last-live-view after fixes and focused reruns. Chromium exercised touch scrolling. WebKit replayed pointer events. The feedback bridge was stubbed.
- The unmodified dashboard also requested the current tune on startup. The chart test allows one such read. The restoration test waits for enabled controls before checking selection.
