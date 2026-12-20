# Proposal

## Why

A custom Refloat 1.3.2 schema adds a switch delay that Float View can read but cannot edit. A complete current payload can establish whether the existing codec preserves every setting.

## What Changes

- Allow stationary editor writes on unfamiliar validated layouts when the unchanged signed payload round trips exactly and independent protocol and safety checks pass.
- Replace the blanket catalogue restriction for editor writes. Keep existing Tune, control, BMS and audited behavior. No new firmware family, commands or persistent data.
- Distinguish Tune application from editor availability in the shared summary.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `refloat-configuration` governs runtime evidence and write eligibility.
- `refloat-telemetry-pipeline` covers permitted configuration traffic.
- `backend-contract` distinguishes Tune application from ordinary writes.

## Impact

Shared Rust admission, coordinator and projection, TypeScript contract, mock, editor, and direct conformance. Both hosts pass through the shared summary. No new dependencies.
