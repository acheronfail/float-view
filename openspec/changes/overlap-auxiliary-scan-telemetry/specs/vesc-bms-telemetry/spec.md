## MODIFIED Requirements

### Requirement: Serialized subordinate BMS polling

All discovery and polling commands SHALL use one connection-wide bounded VESC request scheduler with explicit expected-response context. While awaiting an auxiliary CAN scan after activation, it SHALL admit one direct Refloat telemetry or lighting observation at a time. All other pairs SHALL remain serialized. Controller identification and due Refloat telemetry SHALL have priority over auxiliary discovery and normally one-hertz BMS polling.

#### Scenario: Riding telemetry is due

- **WHEN** a BMS poll and riding Refloat telemetry are both eligible
- **THEN** controller telemetry is sent first and the BMS poll waits for a later free request slot

#### Scenario: Firmware probe attribution

- **WHEN** sequential controller or BMS firmware probes traverse multiple CAN routes
- **THEN** each response is attributed only to the route recorded by its matching in-flight request and never to a stale global CAN ID

#### Scenario: BMS request timeout

- **WHEN** a selected BMS values request reaches its deadline
- **THEN** the request completes as failed, the serialized queue can advance, and controller polling continues

#### Scenario: BMS recovery

- **WHEN** three consecutive BMS polls time out or return malformed responses and a later poll returns a valid complete response
- **THEN** status first becomes `unavailable` while retaining the last snapshot and then recovers to `attached` with the newer snapshot

#### Scenario: Sustained read failures

- **WHEN** a selected direct or CAN BMS reaches three consecutive failed reads
- **THEN** the next delay is two seconds and doubles after each further failure, capped at 30 seconds, with a single pending retry
- **AND** a valid response or a new generation resets the delay

#### Scenario: A scan takes several poll intervals

- **WHEN** an auxiliary scan is outstanding and direct telemetry becomes due behind a queued configuration request
- **THEN** direct observations continue during discovery and the configuration request waits for both outstanding replies or their deadlines
- **AND** forwarded reads, controls, configuration transactions, other discovery and duplicate observations cannot join the scan
