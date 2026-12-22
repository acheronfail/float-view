## MODIFIED Requirements

### Requirement: Rust VESC firmware identity behavior

The `backends/core` workspace SHALL contain one safe Rust firmware identity component dedicated to structurally decoding bounded VESC `COMM_FW_VERSION` payloads.

#### Scenario: Decode complete identity

- **WHEN** a bounded firmware identity payload is decoded
- **THEN** it SHALL expose major and minor versions, a hardware name of at most 64 input bytes, the 12-byte hardware UUID, test-version marker, hardware type, custom-configuration count, an optional firmware name of at most 64 input bytes, and an optional big-endian four-byte hardware-configuration CRC. The decoder SHALL consume the pairing and capability bytes without exposing them.
- **AND** the decoder SHALL accept the existing audited motor and custom-module tail, SHALL accept direct hardware type `1` only for the [audited BMS catalog](../vesc-bms-telemetry/spec.md#requirement-audited-auxiliary-node-compatibility-discovery) with no trailing bytes and retain other structurally valid type 1 CAN identities for display, and SHALL fail closed with typed unsupported-command or structural/truncation errors for every malformed prefix, missing or overlong terminator, incomplete capability tail, malformed BMS identity, invalid CRC-tail length, or unexpected trailing byte. Invalid UTF-8 in a bounded terminated name SHALL use replacement decoding.

#### Scenario: Decode an audited motor identity

- **WHEN** the Rust component receives a source-derived THOR300 or VESC Express firmware payload with the established motor/custom-module tail
- **THEN** each decoded field matches the corresponding [firmware fixture](../../../../../../backends/fixtures/vesc/) for that device and release, including all 12 UUID bytes

#### Scenario: Decode an audited BMS identity

- **WHEN** the component receives exact stock VBMS 6.00 or VBMS32 6.06 source-derived payload evidence
- **THEN** it preserves the structural distinction between the exact stock-BMS tail and the custom-module tail without applying higher-level BMS compatibility policy

#### Scenario: Reject malformed identity input

- **WHEN** input has the wrong command, any truncated common field, no bounded terminator, an invalid stock-BMS version or tail, incomplete extended fields, an invalid optional CRC length, or trailing bytes
- **THEN** the component returns the matching bounded typed failure and exposes no partial identity

#### Scenario: Preserve discovery evidence

- **WHEN** a firmware identity payload is decoded or rejected
- **THEN** the decoder emits no logs and its errors omit payloads, names, UUIDs, addresses, tokens and full identities
- **AND** packet capture and export follow the [diagnostics policy for classified discovery payloads](../../../../../specs/support-diagnostics/spec.md#requirement-privacy-by-construction)

### Requirement: Rust auxiliary-node discovery behavior

The repository SHALL provide one safe bounded Rust component for the auxiliary VBMS discovery decision state machine. The component SHALL directly compose the safe controller-discovery route and inventory model to own exact BMS admission, direct/preferred/automatic route selection, inventory reuse, bounded fallback enumeration, availability, observation retention, reset, and stable failure decisions without host execution.

#### Scenario: Select an exact direct BMS

- **WHEN** the local routed identity matches the [audited BMS catalog](../vesc-bms-telemetry/spec.md#requirement-audited-auxiliary-node-compatibility-discovery)
- **THEN** the component SHALL select the direct route and request values without CAN discovery

#### Scenario: Reject an unaudited identity

- **WHEN** a local or CAN identity has another hardware type, hardware name, version, or malformed route attribution
- **THEN** the component SHALL NOT select or poll it as a BMS and SHALL expose no private identity field

#### Scenario: Reuse a complete controller inventory

- **WHEN** current controller discovery supplies a complete routed inventory containing zero, one, or multiple exact BMS identities
- **THEN** the component SHALL classify that inventory without another CAN ping or firmware probe and resolve not-found, unique selection, or ambiguity deterministically

#### Scenario: Enumerate an incomplete inventory

- **WHEN** no complete reusable inventory exists and no direct BMS is selected
- **THEN** the component SHALL request one CAN ping, normalize at most 64 unique IDs in `0...253`, and probe each route sequentially at most once

#### Scenario: Honor an exact preferred route

- **WHEN** a valid preferred BMS CAN ID is configured
- **THEN** the component SHALL use a matching complete-inventory identity or probe that exact route directly, select it only when compatible, and fail unavailable without falling back when it is missing, incompatible, or timed out

#### Scenario: Enforce discovery bounds

- **WHEN** normalized discovery exceeds 64 CAN IDs or classification finds a seventeenth exact BMS
- **THEN** the component SHALL become unavailable with a stable bounded issue, select no partial route, and retain no unbounded raw input

#### Scenario: Retain and recover observation state

- **WHEN** a selected route receives a valid current observation, becomes unavailable, and later receives another valid current observation
- **THEN** it SHALL become attached, retain the prior observation as stale while unavailable, and replace it while recovering without inspecting or logging the observation payload

#### Scenario: Isolate generations and reset

- **WHEN** begins, CAN results, firmware results, timeouts, observations, failures, and resets are repeated, reordered, stale, invalid, or reach counter rollover
- **THEN** every public transition SHALL remain deterministic and panic-free, stale work SHALL NOT alter current state, and reset SHALL clear all auxiliary state while invalidating old work
