# Proposal

## Why

Riders need a deliberate, momentary way to adjust nose angle from the live board view. Stock Refloat supports app tilt through a configured UART remote input. Float View can use the same virtual joystick state as Float Control and leave input arbitration to the board.

## What Changes

- Add a spring-centered Remote tilt control to the Live Refloat menu on compatible boards.
- Save the slider direction in the user's app settings.
- Default to 50 ms held-input refresh, preserve ride polling and discard superseded or stale control input.
- Use the stock VESC virtual joystick input on audited configurations with both motor-move paths disabled. Keep the combined Refloat Remote command out of the feature.
- Cover audited releases within the existing VESC and Refloat support matrix and prepare required Refloat settings in the app's configuration editor.

## Capabilities

### Modified Capabilities

- `refloat-live-controls` covers stock UART input eligibility and bounded dispatch.
- `live-board-dashboard` covers the Remote tilt entry and momentary interaction.
- `backend-contract` covers the saved slider direction preference.

## Impact

The change spans the shared frontend and mock, authenticated contract, shared Rust control and BLE policy, Refloat capability and conformance. It uses the current controller routes and host BLE writers. The direction preference is an additive app setting that defaults to off when absent.
