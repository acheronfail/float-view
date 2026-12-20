## 1. Capture and review

- [x] 1.1 Gate capture on selected, attached, fresh observations and preserve controller independence.
- [x] 1.2 Record bounded numeric evidence for all supported cell counts in existing sessions and exports.
- [x] 1.3 Document the fields, mirror optionality in mock history and group independent series for review.

## 2. Verification

- [x] 2.1 Exercise missing, stale, failed, recovered, maximum-size and retained data, including export and readback.
- [x] 2.2 Check frontend, Rust consumers, canonical conformance, formatting and strict specifications.

## Evidence

- The affected Rust suites passed 552 tests across the shared runtime, coordinator, telemetry service, session reader and history, product store, loopback server, backend service and both host bindings. Coverage includes missed polls, stale and future times, overlapping names, 50 cells with 32 firmware fields, cached series continuity, portable import and CSV. Rust formatting and warnings-denied Clippy passed.
- All 802 frontend tests, Svelte checks, targeted lint, production build, conformance type checks and the direct and mock suites passed. The session chart visibility test passed in Chromium and WebKit with the additional voltage, current and grouped cell plots.
- These checks use software fixtures. No changes to Bluetooth scheduling, device commands or host interfaces. Saved readings use the latest eligible observation at each controller commit and cannot resolve every subsecond transition.
