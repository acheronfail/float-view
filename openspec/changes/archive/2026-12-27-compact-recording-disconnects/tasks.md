# Tasks

## 1. Session charts

- [x] 1.1 Update the shared time mapping and verify mixed breaks and a long early disconnect in recording-time unit tests.
- [x] 1.2 Label separators and verify the full view, accessibility, inspection, zoom, pan and filtering with session-recording-breaks browser coverage.

## 2. Integration

- [x] 2.1 Verify frontend checks, formatting, lint, build, conformance TypeScript and strict OpenSpec validation.

## Verification

- 30 focused frontend tests passed across recording time, geometry, trends and markers. Threshold cases cover all three reasons at 59,999, 60,000 and 60,001 ms.
- All 12 session-recording-breaks browser cases passed in Chromium and WebKit with mouse and touch. WebKit used temporary Debian runtime libraries.
- Frontend check, production build, affected formatting and lint, conformance TypeScript and strict change validation passed.
