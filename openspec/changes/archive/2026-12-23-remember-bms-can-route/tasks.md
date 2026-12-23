## 1. Private storage

- [x] 1.1 Add marker 105 and private BMS hints, document the upgrade and test preservation, restart, invalidation and isolation in product-store.

## 2. Routing

- [x] 2.1 Verify learned identities, handle one fallback and learn on confirmed attachment with discovery and BMS service tests.
- [x] 2.2 Connect routing to resolved saved boards and test actual connection traffic, guest isolation and preference precedence.

## 3. Integration

- [x] 3.1 Check affected Rust consumers, formatting, Clippy, direct conformance and strict spec validation.

## Evidence

- All 491 tests passed across controller and auxiliary discovery, BMS telemetry, product store, connection coordinator, application runtime and backend service. Five scale benchmarks stayed ignored. Formatting and warnings-denied Clippy passed.
- The direct routing test verified request sequences across service restarts for direct and Express connections, guest isolation, movement from ID 42 to 43 and manual override. TypeScript, Prettier, direct conformance and strict OpenSpec checks passed.
- The shared store tests verified marker 105 on Linux. The Apple startup test assertion was updated but could not run here because the macOS toolchain is unavailable. No host implementation changed.
