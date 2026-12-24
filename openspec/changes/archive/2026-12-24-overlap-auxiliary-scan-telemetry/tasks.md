# Tasks

## 1. Shared scheduling

- [x] 1.1 Restrict concurrent requests to an auxiliary scan and one direct observation. Test eligibility, deadlines, both reply orders, cancellation and generation changes.
- [x] 1.2 Match the correct request in the coordinator. Exercise telemetry, discovery and queued configuration with a delayed scan.

## 2. Verification

- [x] 2.1 Run focused Rust and consumer tests, formatting, lint, direct conformance and strict spec checks.
- [x] 2.2 Close physical verification of auxiliary scan overlap using the maintainer’s multi-board testing and the coverage limits below.

## Software evidence

- Scheduler and coordinator tests covered both reply orders, independent expiration, cancellation and generation replacement. A queued Tune waited for the scan and telemetry, then sent command 95 once and verified command 93.
- The direct simulator delayed the auxiliary scan by 2.6 seconds. Multiple live samples advanced before the reply, the BMS attached and the configuration remained readable. Slow verified writes and direct conformance passed.
- Affected Rust tests, warnings-denied Clippy, formatting, conformance TypeScript and strict OpenSpec checks passed.

## Physical evidence

On 2026-12-24 the maintainer reported successful testing on multiple boards and accepted the scan overlap change (`fae1c275`) for archival. The report did not identify the tested builds or Apple and Android hosts, or separately confirm live and background polling, BLE ordering, BMS attachment or reconnect during a deliberately delayed scan. The 2.6-second delay above was simulated.
