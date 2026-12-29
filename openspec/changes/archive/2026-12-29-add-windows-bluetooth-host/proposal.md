# Proposal

## Why

Windows needs a host for the existing service and frontend so users can discover and connect to boards without a second protocol implementation. Linux development needs a repeatable Windows build before interactive testing.

## What Changes

- Add an x86-64 Windows browser host with process-owned storage and the existing authenticated loopback interface.
- Map Windows Bluetooth LE discovery and GATT operations to shared transport facts and effects.
- Support Windows storage and cross-compilation and document native verification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-hosts` gains Windows browser and native Bluetooth requirements.

## Impact

Rust workspace, local build instructions, locked Windows dependencies and host tests. Preserve baseline 100 and the wire contract. Use a local VM for native verification. Defer the desktop shell, other native services, packaging and publication.
