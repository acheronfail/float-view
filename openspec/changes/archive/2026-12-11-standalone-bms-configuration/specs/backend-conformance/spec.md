# Backend conformance delta

## MODIFIED Requirements

### Requirement: Canonical VBMS simulation ownership

`conformance/` SHALL own source-faithful local and CAN-routed stock VESC BMS 6.00 and VESC Express VBMS32 6.06 identity, values encoding, topology composition, request classification, timeouts, malformed responses, and deterministic scenario behavior. The programmable ESP32 firmware MUST remain a bounded byte and event bridge and MUST NOT interpret BMS state or choose responses.

#### Scenario: Source-faithful VBMS fixtures

- **WHEN** software or physical conformance answers VBMS firmware and values requests
- **THEN** it uses immutable payload fixtures derived from pinned `vesc_bms_fw` and `vesc_express` encoders and validates shared Rust and simulator decoding against the same bytes

#### Scenario: Routed BMS request

- **WHEN** a scenario places a VBMS at CAN ID `42`
- **THEN** conformance responds only to a command-96 request forwarded exactly once to ID `42` and records other routes as bounded unexpected requests

#### Scenario: Unsafe BMS command

- **WHEN** a backend sends a BMS command outside the scenario's telemetry or explicitly enabled standalone configuration exchange
- **THEN** canonical conformance fails the scenario and the fixture performs no mutation

### Requirement: Standalone BMS negative-work verification

The canonical suite SHALL verify Apple and Android BMS-only connections against the same source-faithful direct VBMS fixture. It SHALL reject CAN discovery, forwarding, controller, Refloat, and durable-session work on that connection, and configuration or mutation traffic outside explicit admitted BMS configuration actions.

#### Scenario: Direct BMS request sequence

- **WHEN** software conformance connects to the standalone VBMS scenario and does not open configuration
- **THEN** its bounded request transcript contains only direct firmware identification and direct read-only BMS values requests

#### Scenario: BMS-only generation cancellation

- **WHEN** standalone BMS polling completes after explicit disconnect or a replacement generation begins
- **THEN** conformance observes no stale BMS snapshot, session, or navigation-driving device kind from the cancelled generation

## ADDED Requirements

### Requirement: Standalone BMS configuration conformance

Canonical conformance SHALL verify direct BMS configuration on both native hosts and mock behavior using source-derived schema, current, default, write, and acknowledgement fixtures. It SHALL cover the firmware admission boundary, the complete editor and payload, failure and reconnect, and absence of attached-BMS configuration traffic.

#### Scenario: Complete direct round trip

- **WHEN** each admitted firmware fixture is connected directly and a user reads, edits, and writes its settings
- **THEN** conformance verifies commands 92–95 use the direct route and actual schema, all fields survive the full write, and readback returns the fixture's resulting configuration

#### Scenario: Shared configuration editor

- **WHEN** the user opens the configuration editor from **BMS actions** or **Configure BMS** below standalone telemetry
- **THEN** browser conformance verifies the shared section and search controls, current and defaults actions, field editors and help, write diff and confirmation, and editability of all fields, including communications settings

#### Scenario: Attached BMS configuration guidance

- **WHEN** the user opens BMS details on a board connection
- **THEN** browser conformance verifies the sheet ends with guidance to connect directly and offers no configuration control

#### Scenario: Board, malformed response, or unconfirmed write

- **WHEN** configuration is requested for a CAN-attached BMS, schema or value validation fails, or a write acknowledgement or readback is missing
- **THEN** conformance verifies the relevant error, the absence of unexpected writes or retries, and rejection of stale work after reconnect

#### Scenario: Readback differs from the submitted draft

- **WHEN** the fixture reports a changed or unapplied value after acknowledging a write
- **THEN** conformance verifies that the editor surfaces the resulting values and differences without issuing another write
