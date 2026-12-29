# Proposal

## Why

Linux users need a local Float View backend that works with ordinary distribution Bluetooth packages and VESC UART peripherals.

## What Changes

- Serve the existing browser UI from a Linux process using the shared Rust runtime and BlueZ system D-Bus.
- Add a reproducible ESP32 checkpoint using the existing physical runner.

Non-goals include packaging, a native window, location, speech, desktop notifications, serial transport and changes to supported firmware. No existing host or research probe is superseded.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains a Linux browser host and BlueZ adapter.
- `native-development-loop` adds Linux to the hot-reload command.

## Impact

Linux-only host dependencies, launch tooling, OS observations and conformance. Reuse browser download behavior, the existing public API and the baseline storage layout. No migration or mobile behavior change.
