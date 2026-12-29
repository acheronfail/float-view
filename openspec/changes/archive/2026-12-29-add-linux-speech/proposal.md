# Proposal

## Why

The Linux host currently returns unavailable for every speech request. Riders should be able to use installed offline speech without making a synthesizer mandatory for the Linux build.

## What Changes

- Use the system Speech Dispatcher for automatic alerts and previews with a compatible offline English voice.
- Replace the unavailable and ignored speech effects with bounded playback, cancellation, completion and readiness refresh in both Linux host modes.
- Keep the shared admission policy, wording, timing and volume. No bundled models, cloud synthesis, new settings, audio mixer changes or packaging work.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ride-announcements` gains Linux desktop speech compatibility and isolation.

## Impact

Linux OS adapter, typed phrase rendering and local tests and setup instructions. No storage, protocol or public API changes.
