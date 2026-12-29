# Proposal

## Why

Closing the only Linux window currently shuts down an active ride. Riders need to be able to reopen the app without reconnecting or losing samples.

## What Changes

- Replace the window-owned event loop with one native application per desktop session. Close releases the frontend, relaunch reopens it and Quit shuts down the application.
- Offer optional tray status and Open and Quit actions, with independent controls on desktops without a tray.
- Request suspend inhibition during active recording only. No autostart, daemon, login persistence, packaging changes or idle screen inhibition.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains Linux background operation, desktop controls and recording power management.

## Impact

Linux GTK host, fixture verification and development instructions. Reuse existing GTK, GIO and D-Bus dependencies. No public API, persistence, shared policy or other host changes.
