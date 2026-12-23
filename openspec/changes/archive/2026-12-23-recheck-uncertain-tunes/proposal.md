# Proposal

## Why

An uncertain Tune result leaves the rider guessing whether a second write is necessary. A routine CAN scan can also trigger an unrelated incident that obscures later write evidence.

## What Changes

- Replace manual-only recovery on an unchanged eligible board with one automatic fresh read. Preserve manual checking on failure and after reconnect.
- Keep bounded transmission, verification and recovery evidence together and distinguish normal CAN scan latency from failures.
- No repeated writes, broader write permissions, altered deadlines or Bluetooth policy changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `refloat-configuration` resolves uncertainty with a read and a fresh comparison.
- `support-diagnostics` preserves Tune evidence during incident coalescing.

## Impact

Reuse the shared frontend review and existing service diagnostics on all platforms. No new dependencies, public methods, persistent data layout or host changes.
