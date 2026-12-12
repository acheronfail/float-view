## Implementation

- [x] Serve the bounded riding clock from snapshot-pinned retained samples and mirror it in the mock.
- [x] Add the session menu toggle and shared tooltip formatting.

## Verification

- [x] Verify sample and interruption accounting plus public contract behavior in the Rust and conformance suites.
- [x] Verify frontend checks and chart interactions in Chromium and WebKit.

## Evidence

- The SQLite, backend service, loopback server, Apple FFI and Android JNI tests passed. Clippy passed with warnings denied for the changed Rust crates.
- Mock and direct conformance passed, including reads pinned to earlier published snapshots.
- The frontend and conformance type checks, frontend build and 32 focused frontend tests passed.
- All 24 Chromium and WebKit checks passed across tooltip inspection, the time toggle, recording breaks and map filtering.
