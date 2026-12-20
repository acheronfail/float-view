## 1. Charging behaviour

- [x] 1.1 Qualify brief above-full observations in the shared service and test timing, context and immediate bypasses.
- [x] 1.2 Show stable charge activity across live views and average cell voltage with tests for freshness, priorities and unchanged estimates.

## 2. Verification

- [x] 2.1 Run service tests, formatting, Clippy and direct conformance including charging transitions.
- [x] 2.2 Run frontend and harness checks, build and verify browser captures in Chromium and WebKit.

## Evidence

- Service and loopback tests passed, along with Rust formatting and warnings-denied Clippy. Direct conformance passed. Simulated 1.0.0 charging and 1.2.3 BMS-only balancing both passed the 84.1 → 83.4 → 84.1 V sequence and sustained excess check.
- 33 focused frontend tests, lint, type checks, formatting and build passed. Chromium and WebKit passed the battery warning and live electrical scenarios including activity transitions, expiry and reduced motion. Preview images use simulated data.
- The voltage sequence comes from the reported readings. Durations are synthetic and do not establish a physical cause or a safe charging voltage.
