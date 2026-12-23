# Tasks

## 1. Shared scheduling

- [x] 1.1 Restrict concurrent requests to an auxiliary scan and one direct observation. Test eligibility, deadlines, both reply orders, cancellation and generation changes.
- [x] 1.2 Match the correct request in the coordinator. Exercise telemetry, discovery and queued configuration with a delayed scan.

## 2. Verification

- [x] 2.1 Run focused Rust and consumer tests, formatting, lint, direct conformance and strict spec checks.
- [ ] 2.2 Verify live and background polling, BLE ordering, BMS attachment and reconnect during a slow scan on relevant Apple and Android hardware.

## Software evidence

- Scheduler and coordinator tests covered both reply orders, independent expiration, cancellation and generation replacement. A queued Tune waited for the scan and telemetry, then sent command 95 once and verified command 93.
- The direct simulator delayed the auxiliary scan by 2.6 seconds. Multiple live samples advanced before the reply, the BMS attached and the configuration remained readable. Slow verified writes and direct conformance passed.
- Affected Rust tests, warnings-denied Clippy, formatting, conformance TypeScript and strict OpenSpec checks passed.
- Physical verification is outstanding. The Linux workspace had no attached BLE fixture or Apple or Android test target.
