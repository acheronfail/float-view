## Why

Saved boards repeat a full CAN scan for their BMS even when its address is stable. This can delay battery readings and queue other requests at startup.

## What Changes

- Learn a private BMS route after successful automatic attachment on a saved board.
- Verify the remembered identity on reconnect and fall back to bounded discovery when stale.
- Preserve explicit routes, complete inventory reuse, guest isolation and direct BMS behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vesc-bms-telemetry` gains verified reuse of learned BMS routes.
- `public-data-compatibility` adds a restartable catalog upgrade for private hints.

## Impact

Shared Rust discovery, telemetry, connection policy and catalog storage change. Existing wire commands, public profiles, archives, host interfaces and scheduling policy remain unchanged.
