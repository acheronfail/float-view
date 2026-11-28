# Tasks

## 1. Catalog

- [x] 1.1 Add the source-backed RS50 profile and version to the shared catalog and mock fixture.
- [x] 1.2 Verify curve knots, reserve remapping, and manual profile selection through the live service.

## 2. Verification

- [x] 2.1 Run affected Rust tests, warnings-denied Clippy, mock conformance, and focused direct RS50 conformance.
- [x] 2.2 Build the frontend and verify RS50 setup in Chromium and WebKit.

The full direct suite stopped before battery coverage because the base Remote Tilt snapshot includes a field missing from the suite's expected key list. The focused check exercised the published catalog, profile save and readback, and estimated state on the same direct Rust target. The separate battery display test passed in Chromium and timed out during dialog navigation in WebKit before selecting a profile. The RS50 setup scenario passed in both engines.
