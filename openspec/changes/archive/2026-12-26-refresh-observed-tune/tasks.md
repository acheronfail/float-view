# Tasks

## 1. Current-only refresh

- [x] 1.1 Add a guarded single current read through Rust service, shared loopback contract and mock.
- [x] 1.2 Separate Refresh and retry from editor admission in Tunes.

## 2. Verification

- [x] 2.1 Verify current-only traffic, failures, matching and explicit review in service, conformance and browser tests.

## Verification evidence

- 337 Rust tests passed across affected crates including the Apple and Android boundaries. Clippy and formatting passed.
- Direct and mock conformance passed. Simulated board checks verified one current read, no schema or write traffic, a changed match and recovery after a malformed reply.
- 154 focused frontend tests and 14 Chromium and WebKit tests passed, including keyboard retry, touch refresh and explicit configuration admission. Frontend build, Svelte checks and conformance type checks passed.
