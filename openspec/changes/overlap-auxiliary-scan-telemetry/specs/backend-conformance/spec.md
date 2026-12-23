## MODIFIED Requirements

### Requirement: Detailed telemetry compatibility matrix

Software conformance SHALL exercise complete detailed telemetry for every retained stable legacy and dynamic Refloat fixture over direct and CAN routes with each VESC version in the [connection compatibility matrix](#requirement-exhaustive-connection-compatibility-coverage). It SHALL verify required fields, route wrapping, normalization, nullability and bounded extensions.

#### Scenario: Audited route and package combinations

- **WHEN** the detailed telemetry matrix runs
- **THEN** each audited stable VESC/controller-package pair through direct and CAN routing produces its exact protocol profiles and equivalent normalized semantic values where the source carries them
- **AND** checks cover exact command 1 fixture compatibility, command 10 detail levels and metres/second conversion, command 31/32 bytes and native kilometres/hour values, applicable active state and tails, and bounded command-35 alert reads
- **AND** neither backend requests data-recorder commands or unsupported writes

#### Scenario: Compatibility rejection

- **WHEN** conformance supplies an unknown version with unusable public reads or an audited dynamic layout missing a required semantic ID
- **THEN** Apple and Android reject it before ready with the same unsupported-Refloat outcome
- **AND** a valid unknown version with a proven public core exchange instead becomes limited without inheriting other controls or alert history

#### Scenario: Slow compact polling

- **WHEN** a dynamic package is configured to expose slow compact values
- **THEN** conformance verifies one route-correct detail-level-4 command 10 becomes due each second, overlaps only an eligible auxiliary scan, does not retry immediately after timeout, and merges into later realtime samples with its own `slowObservedAt`
