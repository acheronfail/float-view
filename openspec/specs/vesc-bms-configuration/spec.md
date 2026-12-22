# VESC BMS configuration

## Purpose

Let users read and edit the firmware-defined settings of a directly connected standalone VESC BMS.

## Requirements

### Requirement: Standalone configuration entry point

Float View SHALL offer **Configuration** in **BMS actions** and **Configure BMS** below the telemetry for a ready standalone BMS with eligible direct firmware, in either saved or guest mode. Both controls SHALL open the same editor and load settings on demand. The [auxiliary BMS overlay](../live-board-dashboard/spec.md#requirement-auxiliary-bms-overlay) on board connections with a selected supported BMS SHALL end with guidance to connect directly to edit settings.

#### Scenario: Open configuration on a standalone BMS

- **WHEN** a user opens **Configuration** from **BMS actions** or selects **Configure BMS** below the telemetry on an eligible direct BMS
- **THEN** Float View loads settings for that same connection and shows its firmware-defined editor after admission

#### Scenario: Board with an attached BMS

- **WHEN** a board connection has a supported BMS on CAN
- **THEN** the overlay shows the direct-connection guidance without a configuration control, and configuration requests for the BMS are rejected without BMS configuration traffic

### Requirement: Firmware and live schema admission

Configuration SHALL require a matching direct firmware identity, advertised custom configuration slot `0`, and exact source-derived schema identity. Profiles SHALL cover stock VESC BMS 6.00, VBMS32 6.06 and each exact [ENNOID release](../vesc-bms-telemetry/spec.md#requirement-audited-auxiliary-node-compatibility-discovery) with its own audited schema. Float View SHALL validate the bounded live schema before accepting values or writes.

#### Scenario: Supported firmware and schema

- **WHEN** an eligible direct BMS returns the complete matching schema in command-92 chunks
- **THEN** Float View enables configuration for the schema's serialized fields in that connection generation

#### Scenario: Unrecognized or invalid schema

- **WHEN** the firmware, slot, schema fingerprint, or wire signature is unsupported, or the schema is malformed, incomplete, or oversized
- **THEN** no configuration values or writes are accepted and the editor reports unavailability if it was opened

#### Scenario: Direct ENNOID configuration

- **WHEN** a supported ENNOID returns its release-specific schema
- **THEN** the existing editor SHALL offer current and default reads, complete reviewed writes and verified readback for all serialized fields
- **AND** a refused or unacknowledged write SHALL never trigger an unlock attempt or automatic retry

#### Scenario: Review ENNOID settings

- **WHEN** the ENNOID firmware names eight temperature sensor bits
- **THEN** the editor SHALL offer independent switches and show selected names in the diff, including when reviewing firmware defaults

#### Scenario: Incorrect schema for the selected release

- **WHEN** the ENNOID device returns a different release's schema or a stock schema for the same version
- **THEN** the backend rejects configuration before requesting values or sending writes

### Requirement: Complete firmware-defined editor

Float View SHALL use its shared configuration editor to present the schema's groups, field types, labels, units, editor limits, and help. Every serialized field SHALL be visible and editable, including network and Bluetooth settings. Command-93 and command-94 responses SHALL contain complete values prefixed with the active schema's wire signature.

#### Scenario: Read current or default settings

- **WHEN** the editor opens with a supported schema, or the user chooses **Read current** or **Read defaults**
- **THEN** it loads the requested complete value set into the draft without changing the BMS

#### Scenario: Edit a communications setting

- **WHEN** the schema includes Wi-Fi credentials, a Bluetooth PIN, or CAN settings
- **THEN** the editor handles them with the same field behavior as other values of their schema types

### Requirement: Explicit full configuration write

Float View SHALL present a diff in its shared write confirmation. On confirmation it SHALL send one direct command 95 with the active schema signature and every serialized field in firmware order. Float View SHALL enforce schema and wire constraints without imposing additional field or pack-state policies.

#### Scenario: Write a complete edited draft

- **WHEN** a user confirms a complete valid draft based on current values or device defaults
- **THEN** Float View sends one complete payload, preserves unchanged fields, and reads back the device's current values after acknowledgement

#### Scenario: Cancel write review

- **WHEN** the user closes the confirmation without confirming
- **THEN** the editor retains the draft without sending a write

#### Scenario: Readback reports different values

- **WHEN** acknowledged configuration reads back with differences from the encoded draft
- **THEN** the editor shows what the BMS reports and which values differ from the submitted configuration

#### Scenario: Malformed or stale draft

- **WHEN** the draft has a missing, extra, invalid, or unencodable value, or belongs to another schema or connection generation
- **THEN** Float View rejects the draft before sending command 95

#### Scenario: Write outcome is uncertain

- **WHEN** a write was sent and acknowledgement or valid readback cannot be obtained
- **THEN** Float View reports that the result could not be confirmed and sends no automatic write retry

### Requirement: Connection-scoped configuration lifecycle

Configuration requests SHALL share the connection's serialized scheduler with telemetry. Configuration state SHALL be transient and invalidated on generation replacement. Old requests and replies MUST NOT affect the new connection. Subsequent editing SHALL require a complete read in the current generation.

#### Scenario: Reconnect with the editor open

- **WHEN** a BMS disconnects or is replaced during configuration
- **THEN** the old draft loses write eligibility and reading the admitted BMS establishes a new editor session
