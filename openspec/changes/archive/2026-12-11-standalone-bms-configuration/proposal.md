# Proposal

## Why

Float View can display a standalone BMS's live readings. Its actions menu can also offer the firmware-defined configuration that users currently open in VESC Tool.

## What Changes

- Offer on-demand configuration from **BMS actions** and below the telemetry for saved and guest connections to a supported standalone BMS. The board-connected BMS sheet explains how to access configuration.
- Start with the stock VESC BMS 6.00 and VBMS32 6.06 firmware and schema pairs derived from the repository's upstream sources.
- Reuse Float View's configuration overlay and editor for grouping, search, reads, defaults, help, and write review. Every serialized setting is editable, including Wi-Fi credentials and the Bluetooth PIN.
- Write the complete configuration after confirmation, then read back the values the BMS applied. Show any differences in the editor.
- Replace the blanket BMS configuration ban with an explicit standalone configuration capability. Board-attached BMS access stays within the telemetry capability.

## Capabilities

### New Capabilities

- `vesc-bms-configuration` — Direct, firmware-defined configuration for a standalone VESC BMS.

### Modified Capabilities

- `vesc-bms-telemetry` — Describe the boundary between polling and explicit standalone configuration.
- `backend-contract` — Add connection-scoped BMS configuration availability and authenticated operations.
- `backend-conformance` — Exercise standalone settings alongside telemetry-only connection scenarios.
- `native-core-migration` — Scope standalone activation isolation to startup and controller-owned work.

## Impact

Shared Rust and the shared frontend reuse the existing VESC packet codec, scheduler, schema parsing, and editor controls. The additive loopback contract is shared by both native hosts and the mock. Configuration and drafts are connection-scoped. XML import/export, saved presets, firmware updates, and live BMS controls are out of scope.
