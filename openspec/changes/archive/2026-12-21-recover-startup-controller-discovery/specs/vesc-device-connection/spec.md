## MODIFIED Requirements

### Requirement: Gateway controller discovery

A valid local VESC-protocol endpoint other than a motor controller or [direct VBMS](#requirement-exact-direct-vbms-connection-classification) SHALL prove gateway capability via configured or discovered forwarded firmware probes.

#### Scenario: Automatic gateway inventory

- **WHEN** no CAN preference is configured and no private automatic hint matches
- **THEN** the backend performs bounded CAN discovery, normalizes at most 64 valid unique IDs, sorts them by CAN ID and probes firmware sequentially
- **AND** only devices with parseable VESC hardware type are retained as motor controllers

#### Scenario: One VESC among mixed CAN devices

- **WHEN** CAN discovery returns a VESC motor controller together with non-VESC nodes
- **THEN** the backend selects the sole VESC candidate and ignores the other nodes as telemetry targets

#### Scenario: No VESC controller

- **WHEN** bounded discovery and firmware probing find no VESC motor controller
- **THEN** the connection fails without choosing an unprobed or non-VESC CAN node

#### Scenario: Duplicate and invalid ping IDs

- **WHEN** a gateway returns duplicate IDs or values outside `0` through `253`
- **THEN** the backend discards invalid values, probes each valid unique ID at most once per scan, and keeps all work bounded

#### Scenario: Excessive CAN IDs

- **WHEN** discovery produces more than 64 normalized unique IDs
- **THEN** the connection fails with `too_many_can_devices`, probes no truncated subset as though it were complete, and directs the user to configure a CAN ID

#### Scenario: Generic forwarding endpoint

- **WHEN** a non-motor VESC-protocol endpoint has a name other than VESC Express but successfully forwards a configured or discovered controller firmware request
- **THEN** the backend treats it as a gateway without relying on its advertised or hardware display name

### Requirement: Bounded initial identification recovery

After BLE UART notification setup, the native backend SHALL retry a missing initial direct VESC firmware response once with the identical idempotent read in the same connection and identification generation. The recovery attempt MUST remain within the bounded overall identification deadline, MUST NOT reconnect the BLE transport, and MUST NOT retry incompatible responses, failed route verification, or mutating commands. Gateway recovery is limited to the cases below.

#### Scenario: First direct firmware response is lost

- **WHEN** BLE UART setup succeeds, the first direct firmware request receives no response within its attempt window, and the same identification generation remains active
- **THEN** the backend sends one additional direct firmware request without reconnecting and can continue to `ready` from its valid response
- **AND** a late response may satisfy the identical retry, but older generations cannot mutate the new connection

#### Scenario: Both direct firmware responses are lost

- **WHEN** neither the original nor the one recovery request receives a valid firmware response
- **THEN** identification fails within its existing overall deadline and no third firmware request or durable session is created

#### Scenario: Connection generation changes before recovery

- **WHEN** the first direct firmware request times out after disconnect, reconnect, explicit cancellation, or another identification generation has begun
- **THEN** the backend sends no recovery request and the stale callback cannot alter current state

#### Scenario: Slow notification setup

- **WHEN** UART notifications become ready within the existing Bluetooth setup deadline
- **THEN** identification gets its own bounded window starting at notification readiness, unaffected by late setup callbacks
- **AND** discovery retries cannot restart that window or extend the reconnect limit

#### Scenario: Identification budget expires on a healthy link

- **WHEN** identification runs out of time while Bluetooth is still connected
- **THEN** outstanding discovery work is cancelled and the connection stays failed with a retryable identification issue until explicit retry or disconnect
- **AND** late responses cannot cause activation or a Bluetooth reconnect

#### Scenario: Waiting for a controller choice

- **WHEN** discovery publishes multiple candidates and waits for a selection
- **THEN** the identification clock pauses until a valid choice resumes the remaining budget, while disconnect, transport failure and any existing reconnect limit remain effective

#### Scenario: Fast initial scan

- **WHEN** the first CAN scan finishes too quickly to allow a booting controller to appear
- **THEN** the recovery scan waits for a minimum interval since the first scan started, within the same deadline
- **AND** a slow scan gets no additional delay, a successful first scan needs no wait, and disconnect cancels the delayed scan

#### Scenario: Gateway starts before the motor controller

- **WHEN** an automatic or manual connection completes its first CAN scan within the startup window and finds no motor, including an empty scan or only a BMS after a learned route timed out
- **THEN** the backend stays in identification and repeats discovery once on the same connection, using only the fresh inventory for selection and applying normal route, continuity and compatibility checks
- **AND** if the controller remains absent it reports the existing failure without starting telemetry or a new session

#### Scenario: Silent configured controller

- **WHEN** a configured CAN controller does not answer its firmware read during startup
- **THEN** the backend may repeat that read at most twice on the exact configured ID without scanning or selecting another route, then reports the usual failure if still silent

#### Scenario: Gateway recovery limits

- **WHEN** a motor responds but fails route verification, firmware is unsupported, inventory is malformed or excessive, or the startup budget expires
- **THEN** no further startup retry is allowed and existing failure or selection rules apply
- **AND** cancellation or generation replacement discards pending recovery and stale responses cannot advance discovery
