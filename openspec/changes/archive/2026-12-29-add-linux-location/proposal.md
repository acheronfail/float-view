# Proposal

## Why

The Linux host ignores location effects even when GeoClue and the desktop location portal are installed. Riders need optional route recording with the same eligibility and storage policy as the other hosts.

## What Changes

- Replace ignored Linux location effects with a process-owned XDG Location portal adapter. Surface permission recovery, disabled services and provider loss through existing facts.
- Forward validated, capture-scoped position and speed measurements. Stop promptly on cancellation, replacement and shutdown.
- Check the desktop integration without exposing coordinates. Browser geolocation, synthesizing speed uncertainty, changing OS settings in the app, and new persistence formats are out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains Linux positioning, consent and cancellation requirements.

## Impact

Linux host, permission projection where required, tests and development instructions. Reuse existing D-Bus bindings, public API, shared service and storage.
