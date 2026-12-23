## 1. Catalogue and configuration

- [x] 1.1 Replace the compact decoder catalogue, verify every release and reject conflicts during generation and automated tests.
- [x] 1.2 Add scoped two-probe resolution, deferred unknown fallback and tests for admission, cache, failures, retries and fresh values.

## 2. User experience and integration

- [x] 2.1 Publish download progress through shared snapshots and update mock, client and conformance.
- [x] 2.2 Show loading and determinate progress on both surfaces and test interaction and recovery.

## 3. Verification

- [x] 3.1 Run release audit, Rust and frontend checks, browser and affected mock/direct conformance.
- [x] 3.2 Check the integrated read path on the ESP32 fixture. Record measured limits and any remaining physical verification.

## Evidence

- The source audit verified 60 tags, 38 full schemas and 23 wire layouts. The app build runs the pinned Rust checks and a separate scheduled workflow compares upstream tags daily. Both workflows were parsed locally. GitHub execution remains unobserved.
- 355 Rust tests passed across the affected crates including the host, Apple FFI and Android JNI. Clippy and formatting passed. Frontend type checks, lint, build, 78 focused unit tests, conformance type checks, mock and direct suites, 54 direct scenarios and 16 Chromium and WebKit tests passed.
- On a working tree based on `fae13703`, the shared backend over Linux BlueZ and the ESP32 byte bridge opened stock Refloat 1.2.1 in 541 ms including fresh current values. Repacked XML took 27.05 seconds with 65 progress updates. Both returned the expected fingerprint and 167 values with zero startup schema requests. Radio and fixture restoration were verified. These read-only trials used a simulated controller and BMS. Real board and mobile timing remain unmeasured.
