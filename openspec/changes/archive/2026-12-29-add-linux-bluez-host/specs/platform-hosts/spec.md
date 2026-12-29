## ADDED Requirements

### Requirement: Linux browser host

The Linux backend SHALL serve the shared frontend with browser downloads from an authenticated OS-assigned loopback endpoint. One shared process SHALL own supported user storage and continue Bluetooth and recording across browser reloads. Stopping the host SHALL release its discovery, link and storage resources.

#### Scenario: Browser reconnects

- **WHEN** a browser reloads during a ride
- **THEN** it receives the current snapshot from the same running service

#### Scenario: Local restart

- **WHEN** the user stops and restarts the backend
- **THEN** saved data remains available and a fresh endpoint is issued without printing the launch token

### Requirement: Linux BlueZ transport

The Linux host SHALL use the system BlueZ service for BLE discovery, GATT setup, notifications and ordered writes under the shared BLE transport policy. It SHALL surface unavailable or disabled Bluetooth without changing system radio power or requiring a particular adapter number.

#### Scenario: Bluetooth becomes available

- **WHEN** a powered adapter becomes available after launch
- **THEN** the user can scan without restarting the backend

#### Scenario: UART connection

- **WHEN** an eligible guest or saved peripheral connects
- **THEN** the host reports its UART capabilities, requires a working notification subscription and distinguishes acknowledged writes from local command submission

#### Scenario: Link loss and replacement

- **WHEN** a link drops or a setup or write fails
- **THEN** shared policy decides recovery and stale data or completions cannot advance a replacement connection
