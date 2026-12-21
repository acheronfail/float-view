# Tasks

## 1. Shared discovery

- [x] 1.1 Implement one recovery scan and bounded configured reads. Test exhaustion, verified routes, rejected proof, continuity and generation reset.
- [x] 1.2 Bound additional requests in the coordinator. Replay the delayed gateway, learned timeout and BMS-only inventory, then verify activation, cancellation and deadline behavior in coordinator tests.
- [x] 1.3 Separate setup and identification timing. Test delayed notification readiness and a stale setup timer in the service.
- [x] 1.4 Separate transport timeout from identification failure. Check silent discovery, late replies and genuine link loss.
- [x] 1.5 Suspend the identification deadline during selection. Test a long wait, invalid choices and resuming the remaining time.
- [x] 1.6 Pace fast recovery scans. Test slow and fast inventories, cancellation and generation replacement.

## 2. Integration

- [x] 2.1 Reproduce all three cases through the direct service and run affected Rust tests, formatting, Clippy, direct conformance and strict spec checks.
- [x] 2.2 Verify cold-start timing on the affected board with the installed build and check foreground auto-connect and immediate manual Connect through the shared service.

## Evidence

- Local changes on `fae183ae` passed 409 Rust tests across discovery, coordination, runtime, service, loopback and host consumers, including Apple FFI and Android JNI. Formatting and warnings-denied Clippy passed.
- The synthetic timing replay failed at the BMS-only scan before the change and reached ready in the original generation afterward. The service test also covered slow notification setup and a late setup callback.
- `cd conformance && node --strip-types --test test/startup-discovery.direct.ts` reproduced all three regressions before the fixes. Afterward, both manual and foreground startup spaced the scans, silent inventory held a stable timeout, and selection stayed available beyond the original deadline and reached ready on the same link.
- Coordinator tests exercised the exact scan interval, cancellation, late responses, expired saved-route probes, invalid selections and resuming only the unused time. Transport tests retained reconnect behavior on actual link loss and stalled writes.
- TypeScript, Prettier and `just conformance direct` passed. Strict validation passed for this change and both affected specifications.
- The user installed the changes based on `fae183ae` and confirmed successful connection during controller cold start. The direct tests cover manual and automatic connection separately.
