# Tasks

## 1. Settings and presentation

- [x] 1.1 Update the shared store, public contract, mock, and conformance for mixed units and supported settings compatibility.
- [x] 1.2 Add the Units settings category and apply each preference to frontend measurements.
- [x] 1.3 Apply speed to speech and distance and temperature to native ride summaries on both hosts.

## 2. Verification

- [x] 2.1 Verify the frontend, public conformance, shared Rust persistence and projections, and Chromium interaction. Capture the settings screenshots.
- [ ] 2.2 Run the focused WebKit checks and verify the affected Apple and Android native presentation.

## Evidence

- Frontend type checks and build passed. All 748 frontend tests and seven focused Chromium cases passed, including mixed units, keyboard and touch input, and narrow layouts. Captured the Settings landing page and the Units page.
- Affected product-store, backend-service and loopback-server tests passed, including legacy settings expansion, mixed backup round trips and independent native projection flags. Formatting, Clippy, and mock and direct conformance passed.
- WebKit could not launch because its installed runtime requires ICU 76. The Linux host has no Apple SDK, and Android Gradle could not start because Java is unavailable. Native presentation remains unverified.
