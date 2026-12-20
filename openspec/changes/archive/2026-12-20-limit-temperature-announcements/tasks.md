# Tasks

## 1. Temperature timing

- [x] 1.1 Require active riding and test idle, unknown and resumed riding. Enforce the longer interval in the shared service and test exact boundaries, changing sources and mixed speech.
- [x] 1.2 Explain the riding requirement and gap in Settings and verify the announcement screen with frontend checks and the browser suite.

## 2. Integration

- [x] 2.1 Run affected Rust crate tests, formatting, Clippy, direct conformance and strict spec checks.

## Verification

- All 213 Rust tests across backend-service, application-runtime-host and loopback-server passed, along with formatting and warnings-denied Clippy. Tests cover the exact minute boundary, a 90-second interval, mixed speech and ride transitions.
- All four direct announcement tests and the announcements scenario of `just conformance direct` passed. The simulated board stayed silent while idle and announced the hot motor on entering cruise. TypeScript and formatting passed.
- The Settings screen passed in Chromium and WebKit. The frontend build, Svelte checks, focused lint and formatting, and 84 related frontend tests passed.
- Strict validation passed for the change and canonical specs.
