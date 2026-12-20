## MODIFIED Requirements

### Requirement: Audited custom configuration exception

The existing Refloat read and product-control allowlists SHALL additionally permit only VESC custom-configuration commands 92–95 for Refloat configuration index `0` under the audited and runtime schema and write protocol policies in `refloat-configuration`. Refloat app-data tuning, Handtest, remote, RC-move, motor-control, recording, history, unknown custom indexes, malformed custom payloads, and every other mutation SHALL remain unsupported.

#### Scenario: Allowed schema and values read

- **WHEN** an audited controller or validated limited controller with applicable schema and mode evidence receives a valid route-correct command 92, 93, or 94 for index `0`
- **THEN** the simulator returns only the actual connection schema chunk or complete signed value payload

#### Scenario: Allowed verified write

- **WHEN** an audited or eligible runtime-qualified writable idle controller in authoritatively normal package mode receives a complete valid command 95 payload through the specified configuration lifecycle
- **THEN** the simulator updates disposable configuration state for later command-93 verification

#### Scenario: Flywheel mutation remains rejected

- **WHEN** flywheel mode is active and a peer attempts command 95 or another mutation other than eligible flywheel disable
- **THEN** no success is simulated, no values change, and one bounded diagnostic is recorded

#### Scenario: Arbitrary mutation remains rejected

- **WHEN** a peer sends an unknown custom index, partial value payload, runtime tune app-data command, or other non-allowlisted mutation
- **THEN** no success is simulated, semantic board state is unchanged, and one bounded diagnostic is recorded
