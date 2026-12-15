# Tasks

## 1. Board deletion

- [x] 1.1 Accept durable removal and repeated valid requests in the shared service and mock, retaining pre-commit protections.
- [x] 1.2 Schedule cleanup with existing diagnostics and bounded retries while preserving leased files and restart recovery.

## 2. Verification

- [x] 2.1 Exercise transaction failure, repeated deletion, cleanup failure, retry, leases and restart with Rust tests.
- [x] 2.2 Run mock and direct conformance, affected frontend checks, formatting, lint and strict specification validation.

## Verification

- The product-store and backend-service test suites, formatting and warnings-denied Clippy passed. Five opt-in SQLite scale benchmarks were excluded. An injected file obstruction produced a classified cleanup diagnostic after successful board removal.
- Mock and direct ride continuity, direct controller selection, 57 focused frontend tests, Svelte and conformance type checks, formatting and lint passed.
- Strict validation passed for the change and all three affected capabilities. Both native hosts use the same service without changes to bindings.
