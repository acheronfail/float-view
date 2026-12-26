# Proposal

## Why

Android riders can see Refloat status on the ride notification but must open the dashboard to change balancing. The shared service already decides when the iOS Live Activity may offer that action.

## What Changes

- Add authenticated Enable and two-step Disable to the existing Android notification. Keep riding telemetry and shorten Stop and disconnect to Disconnect.
- Revoke stale interactions on timeout, dismissal, loss of eligibility or reconnect.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains Android notification actions for Refloat.

## Impact

Android host and native tests only. Replace the long disconnect label and reuse the foreground service. No new dependencies, custom notification layout, changes to promotion policy, BLE protocol, public API, Apple hosts or persistence.
