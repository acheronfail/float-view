# Tasks

## 1. Software

- [x] 1.1 Apply the shared write cap, preserve native capabilities, and check segmentation, queue limits, completion ordering and disconnection.
- [x] 1.2 Preserve write mode and progress in diagnostics and verify read-only Tune recovery after reconnect.
- [x] 1.3 Run affected Rust, host, frontend, simulator and browser checks including long writes under delayed completion.

### Software evidence

- A simulated peer advertising 512 bytes and disconnecting on writes over 20 bytes stopped the previous implementation at its first 244-byte submission. The new implementation sent the same 284-byte frame as fourteen 20-byte chunks and one 4-byte chunk. One command reached the simulator and verified readback matched. This tests the failure hypothesis only.
- Slow Refloat writes and wheel calibration passed in the direct simulator. Calibration tolerated 60 ms of added delay on each of 24 full chunks.
- All 15 simulated remote tilt cases passed. A separate transport test verified that a CAN-sized 20-byte control frame fits in one write and is rejected when the platform supports only 19 bytes.
- Backend service and loopback tests, Clippy, Android unit tests, frontend checks and build, fixture tests, direct and mock conformance, and all eight Tune browser tests passed. WebKit and Chromium exercised read-only recovery with the dialog open and dismissed.
- Apple host tests passed except the macOS startup artwork tint assertion in `MacThemeTests.swift`, which also failed when run serially. The shared server tests passed.

## 2. Physical verification

- [x] 2.1 Close physical verification of segmented writes using the maintainer’s multi-board testing and the coverage limits below.

On 2026-12-24 the maintainer reported successful testing on multiple boards and accepted the BLE write limit change (`fae1f4f3`) for archival. The report did not identify the tested builds, Apple and Android hosts or write modes. It did not document a fixture run, chunk sizes, long-write timing, restoration, telemetry, controls, reconnect or background continuity individually. The chunk counts and timing above come from software tests.
