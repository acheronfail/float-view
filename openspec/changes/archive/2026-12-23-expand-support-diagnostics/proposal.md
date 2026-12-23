## Why

Reports lose the identity of the Bluetooth device being diagnosed, the exception and stack explaining a UI failure, and the saved values needed to compare a Tune with the board.

## What Changes

- Keep Bluetooth identifiers and advertised names for troubleshooting, bounded error messages and available stacks, and saved Tune values.
- Preserve location and credential protections, bounded collection, manual sharing and public attachment warnings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `support-diagnostics` — expand evidence in the diagnostic ZIP and explain what it contains.
- `backend-contract` — accept bounded exception details through `diagnostics.uiError`.

## Impact

Shared Rust service and Tune reader, loopback dispatch shared by both hosts, frontend, mock, conformance and privacy disclosures. No new OS permission, automatic upload or change to ride exports.
