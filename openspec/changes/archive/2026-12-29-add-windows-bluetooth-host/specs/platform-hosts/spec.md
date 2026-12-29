# Spec Delta

## ADDED Requirements

### Requirement: Windows browser host

The Windows host SHALL serve the existing frontend and downloads on an authenticated OS-assigned loopback endpoint. One backend SHALL own the per-user storage root and remain active across browser reloads. Storage SHALL preserve the supported layout, exclusive ownership, path checks, free space checks and durable publication of recordings.

#### Scenario: Reload and restart

- **WHEN** the user reloads a Windows browser session during a ride
- **THEN** the same backend and recording remain active
- **AND** stopping and starting the host preserves saved data and issues fresh credentials

#### Scenario: Storage unavailable

- **WHEN** the storage root is already owned or contains an unsafe entry
- **THEN** Windows startup fails without resetting supported data

### Requirement: Windows Bluetooth transport

The Windows host SHALL report Bluetooth availability, discover BLE boards and perform GATT operations using the `shared-ble-transport-policy` requirements. It SHALL preserve ordering and match callbacks to the active scan, generation and operation. It SHALL bound pending work, surface failures and release registrations and connections on replacement or shutdown.

#### Scenario: UART connection

- **WHEN** a discovered board exposes a compatible UART service
- **THEN** the host reports actual write capabilities and enables notifications before traffic
- **AND** only a confirmed write reports remote acknowledgement

#### Scenario: Failure or reconnection

- **WHEN** access is denied, the radio disappears, a connection fails or incoming data exceeds capacity
- **THEN** the service receives the failure and retains ownership of reconnect decisions
- **AND** stale callbacks cannot change the replacement connection or replay a write
