# Proposal

## Why

A recognized standalone VBMS opens its live view in either tracking mode, but Save and connect does not remember it. This forces the same choice on every connection.

## What Changes

- Remember a standalone BMS after successful identification in saved mode. Keep guest mode unsaved.
- Rename a saved BMS from its live view. Show its name there and on the Connect tab, where selecting it again bypasses the first-time prompt.
- Keep the BMS read-only and separate from board setup and ride history. No firmware, CAN-admission, or BMS telemetry storage changes.

## Capabilities

### Modified Capabilities

- `vesc-bms-telemetry`: Remember and rename standalone BMS devices.

## Impact

Shared Rust activation and device catalog, the additive saved-device kind in snapshots, and the shared Connect and BMS views. Existing storage and archive shapes and native host bindings remain unchanged.
