# Proposal

## Why

An app backup can select a board without a Bluetooth association on the receiving installation. The resulting preference cannot connect and its switch is disabled.

## What Changes

- Omit auto-connect from app exports and retain the destination preference on every import.
- Accept and validate older version 1 transfers without applying their board selection.
- Remove the history-to-local-ID mapping built solely for this preference.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-data-transfer` excludes auto-connect from portable preferences.
- `saved-board-auto-connect` keeps the selection local across all archive types.

## Impact

The shared Rust store and mock change transfer behavior across platforms. Archive numbering, owned data, API contracts and dependencies stay unchanged. Existing installations keep their current settings. Changing discovery, introducing pending selections and changing the board editor are out of scope.
