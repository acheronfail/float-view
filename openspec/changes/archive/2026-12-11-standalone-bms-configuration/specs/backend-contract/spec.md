# Backend contract delta

## ADDED Requirements

### Requirement: Standalone BMS configuration contract

Complete active connection snapshots SHALL expose nullable `bmsConfiguration` with availability, admitted schema identity, and pending operation. The authenticated `bms.configuration.open`, `.schema`, `.read`, and `.write` methods SHALL expose bounded schema pages, complete typed reads, and write verification results scoped to the current direct BMS generation.

#### Scenario: Authoritative availability

- **WHEN** a ready standalone BMS advertises eligible firmware and a custom configuration slot
- **THEN** the snapshot offers configuration and publishes its operation state without including its configuration values

#### Scenario: Complete typed access

- **WHEN** the schema is admitted and the client requests current or default values
- **THEN** the method returns a complete typed set with an editor revision for the active schema and connection, including all serialized settings

#### Scenario: Write and verify

- **WHEN** the client writes a complete draft with its current configuration identity and editor revision
- **THEN** after the device acknowledges the write, the method returns the complete current readback and indicates whether it matches the submitted values

#### Scenario: Unavailable, stale, or competing operation

- **WHEN** a client calls a BMS configuration method for a board, an unsupported BMS, a stale generation, or an incompatible pending operation
- **THEN** the service rejects the request with the existing stable error vocabulary and sends no packet for the rejected operation
