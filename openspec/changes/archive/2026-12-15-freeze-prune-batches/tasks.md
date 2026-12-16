## 1. Durable membership

- [x] 1.1 Upgrade and document marker 103, testing supported upgrades and restart.
- [x] 1.2 Freeze preview membership and gate restart, testing exclusions, stale confirmation, cancellation and resume.

## 2. Shared operations and UI

- [x] 2.1 Bind confirmation and recovery through the contract, service, server and mock with request tests.
- [x] 2.2 Present the restart choice and handle stale previews with frontend and browser coverage.

## 3. Integration

- [x] 3.1 Verify Rust workspace, frontend and affected conformance checks, and validate OpenSpec.

## Verification

- Rust workspace tests passed, including the shared Apple FFI and Android JNI crates. Additional targeted tests passed for stale history, same-ID replacement, restart after commit and the service's first published snapshot. Workspace Clippy passed with warnings denied. Formatting passed for all affected crates. Workspace formatting also flagged an unchanged expression in connection-application-coordinator.
- Frontend Svelte checks, build, changed-file lint and 82 focused unit tests passed. Chromium and WebKit passed the interrupted-batch, cleanup and modal retry scenarios.
- Conformance type checks, all 254 harness tests and full mock and direct runs passed. The startup marker expectation in the Apple test was updated. Swift tests were unavailable on Linux. No host bindings changed.
- The change and all four affected specifications validated. Existing length warnings concern unchanged requirements.
