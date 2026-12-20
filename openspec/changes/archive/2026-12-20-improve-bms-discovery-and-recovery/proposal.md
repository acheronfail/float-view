# Proposal

## Why

A board can report a BMS whose firmware Float View cannot read. Riders need an explanation, and an unresponsive selected BMS should consume less connection time.

## What Changes

- Show recognized unsupported CAN BMS identities and troubleshooting steps. Remove misleading waiting and configuration prompts.
- Slow read retries during outages and restore normal polling on recovery.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vesc-bms-telemetry` differentiates recognition from admission and backs off failed reads.
- `backend-contract` publishes unsupported status using the existing candidate shape.
- `live-board-dashboard` explains absent, unsupported and unavailable readings.
- `vesc-bms-configuration` scopes guidance to supported routes.

## Impact

Shared Rust discovery, polling and projection, TypeScript contract, mock, conformance and UI on both hosts. No storage, native ABI or dependency changes. No new telemetry families, configuration permissions, automatic rescans or controller cache fallback.
