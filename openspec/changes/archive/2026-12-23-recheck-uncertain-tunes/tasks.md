# Tasks

## 1. Recovery and evidence

- [x] 1.1 Automatically read eligible unchanged targets once. Show matched, unchanged, divergent, failed and interrupted outcomes without replay.
- [x] 1.2 Preserve transmission and recovery evidence across coalescing and clipping. Exempt routine scan duration while retaining failures.

## 2. Verification

- [x] 2.1 Test recovery, manual fallback and reconnect in both browser engines. Run frontend checks and build.
- [x] 2.2 Run focused Rust diagnostic and consumer checks, lint, formatting and strict OpenSpec validation.

## Evidence

- Chromium and WebKit passed all eight Tune browser tests. Lost replies before and after a simulated write covered automatic matches, unchanged and divergent values, failed reads, busy state, manual input and connection replacement. Each submission required explicit confirmation.
- The full incident test preserved 15 BLE starts, submission and acknowledgement for each chunk, configuration acknowledgement, verification timeout and the recovery result. The scan timing test retained timeouts while exempting ordinary discovery.
- The frontend check, 12 Tune unit tests, production build, focused lint and formatting, conformance TypeScript, Rust service and consumer tests, Clippy, direct and diagnostics conformance and strict OpenSpec validation passed.
