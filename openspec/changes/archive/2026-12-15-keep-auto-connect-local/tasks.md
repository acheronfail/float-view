# Tasks

## 1. Local selection

- [x] 1.1 Omit preference references from Rust and mock exports and preserve destination settings on import.
- [x] 1.2 Cover version 1 compatibility, invalid references and selected and unselected destinations with and without preferences.
- [x] 1.3 Explain local auto-connect on the backup and restore screens and verify both browser engines.

## 2. Verification

- [x] 2.1 Run store archive tests, frontend mock checks and software app transfer conformance.
- [x] 2.2 Sync both capabilities and validate the change, canonical specs and archive.

## Evidence

- The product-store test suite passed, including 25 archive tests. The focused backend-service app transfer test passed.
- The 50 focused mock and auto-connect tests, frontend build, type checks, lint and formatting passed.
- Direct Rust and mock app-transfer scenarios passed. Chromium and WebKit passed the backup, merge, clear and restore flow. WebKit used temporary links to locally installed runtime libraries.
- Both canonical specs match the deltas and validate without warnings.
