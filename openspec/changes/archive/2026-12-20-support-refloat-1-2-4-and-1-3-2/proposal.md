# Proposal

## Why

Stable Refloat 1.2.4 and 1.3.2 already match supported minor families. Remote tilt requires a separate source audit for each release, and the configuration fixtures need to cover the revised 1.3.2 limits.

## What Changes

- Pin Refloat to v1.3.2 and admit both audited releases for guarded UART tilt.
- Extend the existing release corpus and software conformance fixtures. Remove the need for a separate mirror of the beta tags.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `refloat-live-controls` covers both exact releases under the existing UART safety checks.

## Impact

Shared Rust compatibility, fixture generation, frontend mock Tune matching and conformance only. No public API, persistence, host or dependency changes. Runtime tuning and wider prerelease admission are out of scope.
