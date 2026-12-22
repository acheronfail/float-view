# Tasks

## 1. Board deadlines

- [x] 1.1 Consolidate scheduler reply limits and check existing protocol behavior.
- [x] 1.2 Align service, loopback and client waits for reads, controls, verified writes, calibration and bulk schema transfer.

## 2. Verification

- [x] 2.1 Cover timing relationships, bounded failures and delayed success with software tests.
- [x] 2.2 Run affected Rust and frontend checks, mock and direct conformance and strict spec validation.

## Evidence

- The Rust service checks queueing allowance and required phases. The diagnostics test checks that the duration matches the timeout returned to loopback.
- A simulated BMS 6.06 open through the Rust loopback server delayed each configuration response by 1.9 seconds. The client received the expected schema fingerprint after 34.3 seconds with zero writes.
- The frontend client and state suites passed 60 tests. Type checks, lint, build, Rust formatting, Clippy with warnings denied and direct and mock conformance passed.
- All 417 tests across nine Rust crates and 16 Chromium and WebKit scenarios passed. After resolving simulator teardown during an active relay batch and rerunning without build contention, all 39 direct scenarios passed together.
