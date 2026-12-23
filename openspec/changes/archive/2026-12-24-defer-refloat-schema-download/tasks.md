## 1. Implementation

- [x] 1.1 Generate and audit all tagged layouts, sharing the production codec.
- [x] 1.2 Feed checked observations to Live only, preserving fallback, mode restrictions, history and invalidation.
- [x] 1.3 Support bounded on-demand admission through shared dispatch, contract and both Live entry points.

## 2. Verification

- [x] 2.1 Run release, Rust, frontend and conformance checks covering both startup and first use.
- [x] 2.2 Compare baseline and candidate cold starts over the ESP32 BLE fixture, verify settings access and record limits.

## Evidence

- The offline release audit verified 60 tags, 38 original XML schemas and 23 compact layouts. Rust tests checked signed values, real current fixtures, fallback, cache admission, mode changes, forwarded requests and generation changes.
- The affected Rust crates and runtime host passed tests and warnings-denied Clippy. Frontend and conformance type checks, the frontend build, focused unit tests, direct and mock conformance, and Chromium and WebKit scenarios passed. A reconnect regression exposed the raw INFO numeric suffix. Battery warnings now use the normalized version.
- Compared cold starts against `fae1e08a` over the ESP32 byte bridge using the shared service and Linux BlueZ. With Refloat 1.2.1 and a delayed simulated CAN reply, startup schema requests fell from 65 to zero. Median time from the first firmware request to BMS attachment fell from 31.0 to 4.2 seconds. First editor use took 26.7 seconds and returned 167 values. The fixture and radio were restored. Results cover this fixture route only. Mobile host and real controller timing remain unmeasured.
