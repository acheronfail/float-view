# Tasks

## 1. Settings and presentation

- [x] 1.1 Update the shared store, public contract, mock, and conformance for mixed units and supported settings compatibility.
- [x] 1.2 Add the Units settings category and apply each preference to frontend measurements.
- [x] 1.3 Apply speed to speech and distance and temperature to native ride summaries on both hosts.

## 2. Verification

- [x] 2.1 Verify the frontend, public conformance, shared Rust persistence and projections, and Chromium interaction. Capture the settings screenshots.
- [x] 2.2 Run the focused WebKit checks and verify the affected Apple and Android native presentation.

## Evidence

- Frontend type checks and build passed. All 748 frontend tests and seven focused Chromium cases passed, including mixed units, keyboard and touch input, and narrow layouts. Captured the Settings landing page and the Units page.
- Affected product-store, backend-service and loopback-server tests passed, including legacy settings expansion, mixed backup round trips and independent native projection flags. Formatting, Clippy, and mock and direct conformance passed.
- All seven focused WebKit cases passed on macOS, covering Settings navigation, mixed unit selections, live and session measurements, and announcements.
- The focused Swift Live Activity state and speech tests passed. The production Live Activity formatter ran on the iOS 26 simulator and produced the expected text for miles with Celsius and kilometres with Fahrenheit.
- All 16 focused Android JVM tests passed, including mixed distance and temperature in the ride notification model and the imperial speed announcement phrase. All five notification-builder instrumentation tests also passed on the API 36 emulator via the Android instrumentation runner.
