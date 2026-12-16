## 1. Shared definitions

- [x] 1.1 Align numeric recording and reconnect settings and test parity.
- [x] 1.2 Share dashboard choices and ranges and reject coerced types.
- [x] 1.3 Derive session field admission, reads and chart names from their owners.
- [x] 1.4 Load the pinned cell curves once and verify independent estimates.
- [x] 1.5 Share board colours, style choices and defaults.
- [x] 1.6 Derive accent choices for startup, storage and UI.
- [x] 1.7 Unify firmware code mappings within production and separately within the simulator.
- [x] 1.8 Include catalog changes in native incremental build inputs.
- [x] 1.9 Run canonical mock and direct scenarios on pull requests.

## 2. Verification

- [x] 2.1 Verify affected crates, frontend, browser, mock and direct conformance, CI and specs.

### Evidence

- Rust library tests passed across the affected store, service, session and telemetry crates. Focused storage and startup HTML tests, warnings-denied Clippy, formatting and the ownership audit also passed.
- Frontend type checks, unit tests, the production build and Chromium/WebKit checks passed for settings, startup appearance, board styling, battery selection and dashboard editing.
- Conformance type checks, simulator byte fixtures, canonical mock and direct runs and session battery and field checks passed. The session checks used a prebuilt direct host after a cold compile exceeded the test timeout.
- Android's offline Gradle input audit and host runtime build passed with JDK 21. Local workflow lint passed with existing runner labels accepted. Hosted workflows were not run.
- Changed files passed lint and formatting checks. The broader checks flagged an unrelated reactive Map in Refloat configuration and existing formatting differences in local artifacts and other documents.
