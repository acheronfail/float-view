# Tasks

## 1. Capture

- [x] 1.1 Add local preview and revision-checked capture to the shared service, contract and mock.
- [x] 1.2 Bind Save and Overwrite to the observed library and preserve comparisons.

## 2. Verification

- [x] 2.1 Check traffic, rejection paths, UI, both host boundaries and conformance.

## Verification evidence

- Direct and mock conformance passed. The guest board simulation recorded only the startup current read through preview and Save. Overwrite used the explicit refresh result without adding a configuration command. Superseded observations, failed reads and revision conflicts were rejected.
- Six direct tests verified compatible patch overwrites from verified write readbacks.
- 337 Rust tests passed including the Apple and Android boundaries. Formatting and Clippy passed.
- 115 focused frontend tests and 14 Chromium and WebKit tests passed. Save and Overwrite kept configuration deferred until application review. Frontend checks, lint, build and conformance type checks passed.
