## 1. Persistence and worker

- [x] 1.1 Upgrade storage, measure savings and reconcile committed progress across cancellation and restart.
- [x] 1.2 Defer recoverable cleanup with bounded retries and diagnostics. Stop on unsafe storage errors.

## 2. Presentation and checks

- [x] 2.1 Publish shared outcomes and display a dismissible summary with mock and browser coverage.
- [x] 2.2 Check affected Rust and frontend code, conformance and OpenSpec.

## Verification

- Rust workspace tests and Clippy passed, including Apple FFI and Android JNI. Rechecked the store and service after the final admission change. Tests cover interrupted publication, repeated cancellation, bounded retries, unsafe storage failures, deletion and marker 103 recovery.
- Frontend checks, production build, 85 focused unit tests, conformance type checks, mock and direct conformance and eight Chromium/WebKit cases passed.
- The change and synchronized specs validated. Existing backend contract length warnings are unchanged.
- The Swift startup marker assertion was updated. Swift host tests were unavailable on Linux.
