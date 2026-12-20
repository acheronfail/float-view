## MODIFIED Requirements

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
