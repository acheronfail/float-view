## MODIFIED Requirements

### Requirement: Stable minor configuration admission

Patches verified by the [Refloat compatibility policy](../vesc-device-connection/spec.md#requirement-stable-refloat-minor-compatibility) SHALL retain their minor's audited write profiles and may qualify unfamiliar schemas for stationary edits. Valid runtime schemas SHALL remain readable without a matching write profile. Configuration and cache identities SHALL preserve exact observed patches or fingerprint-selected source identity for legacy INFO 1.0. Tune matching remains independent.

#### Scenario: Later patch reuses known schema

- **WHEN** stable 1.2.255, stable 1.3.2 or a supported prerelease supplies an audited schema from its minor
- **THEN** configuration reads and guarded writes are available with the observed patch version and unchanged full fingerprint/signature
- **AND** reconnect and cached-schema validation apply the same policy

#### Scenario: Schema validation remains local and strict

- **WHEN** a verified patch supplies a valid runtime schema outside the write profiles for its minor, or the XML is malformed
- **THEN** a valid runtime schema may be read with complete signature-checked values and needs independent runtime qualification for editor writes. Invalid XML remains unavailable

#### Scenario: Tune identity remains exact

- **WHEN** a stable patch uses a saved Tune from another patch of its supported minor
- **THEN** the Tune retains its exact saved version and fingerprint while compatibility follows the audited stable-minor family

#### Scenario: Cross-patch Tune application

- **WHEN** a 1.3.0 Tune is opened on 1.3.1 or a later supported stable 1.3.x board with an audited schema and equal wire signature, or the direction is reversed
- **THEN** it is available for review, confirmed application and overwrite without rewriting its saved identity
- **AND** the target's exact configuration identity authorizes a complete target-schema write with fresh-base checks and mandatory readback

#### Scenario: Preserved data and bounded pagination

- **WHEN** existing patch-labelled Tunes are listed in small pages, overwritten or exported and imported
- **THEN** compatible records are neither omitted nor duplicated and IDs, source identities, values and timestamps remain intact except for explicit user edits

#### Scenario: Invalid portable values

- **WHEN** a compatible-family Tune has missing, extra, mistyped or out-of-range target fields
- **THEN** apply and overwrite reject it without device traffic or a partial saved update

### Requirement: Limited configuration authority

A limited connection SHALL expose validated runtime schema metadata and signed values without a release audit. Configuration writes and idle Tune apply SHALL require independently qualified protocol and runtime safety evidence, exact schema identity and current revision, and complete signed readback.

#### Scenario: Unknown version with a supported wire family

- **WHEN** an unknown version has validated public telemetry and a valid runtime schema
- **THEN** schema and signed default reads become available and signed current reads require fresh authoritative normal mode
- **AND** limited writes require the Refloat 1.x release line from the introduction of the IMU timeout alert and either a matching audited layout or runtime editor qualification. A clear alert mask on a build predating that alert cannot grant write authority
- **AND** writes require a writable controller in fresh normal, idle and ready state, a fresh inactive result from the bounded active-only exchange, and values within the board’s schema constraints
- **AND** compatible limited Tunes with the previously recognized 1.3 wire signature may apply while idle with the same guards and readback

#### Scenario: Unknown or flywheel mode

- **WHEN** a limited connection has unknown or flywheel package mode
- **THEN** current reads cannot advance an authoritative revision or supply saved-current values, while validated schema/default availability may remain usable

#### Scenario: Configuration is incompatible

- **WHEN** a limited connection has usable core telemetry but its schema cannot be fetched or admitted, or its value payload is invalid
- **THEN** no invalid configuration result or write authority is published and core telemetry/recording continue independently

#### Scenario: Cache is not permission

- **WHEN** cached XML matches a limited connection's exact cache identity and passes validation
- **THEN** read compatibility is recomputed and no cached verified-release decision or previous generation's write authority is reused

#### Scenario: Saved identity remains exact

- **WHEN** configuration is read or saved from a limited version or cosmetic full-fingerprint variant
- **THEN** exact identity and fresh-current rules govern app-local data operations, and schema admission grants no new Tune schema equivalence

## ADDED Requirements

### Requirement: Stationary edits using runtime serialization evidence

For an unfamiliar supported schema on a verified or independently eligible limited connection, ordinary editor writes SHALL require a byte-exact re-encoding of the complete unchanged signed current values. Evidence SHALL belong only to that connection, route, schema and current revision. It SHALL NOT extend Tune, riding, other control or BMS permissions.

#### Scenario: Added setting

- **WHEN** the board adds a serialized unsigned 16-bit half-switch delay and its current bytes round trip exactly
- **THEN** an idle user may set 1000 ms using a validated full write preserving every unrelated field, with success only after complete matching readback under existing normalization
- **AND** controller access, fresh normal idle and ready state, applicable inactive IMU timeout, revision, route, concurrency and submission checks remain mandatory

#### Scenario: Wrong family

- **WHEN** a profile belongs to a known but incompatible firmware family
- **THEN** reproducing its payload cannot override that incompatibility

#### Scenario: Missing or invalid evidence

- **WHEN** current bytes have an incorrect signature or extent, cannot be validated or reproduced exactly, or the layout has unsupported bounds
- **THEN** no write is issued and independently valid reads remain available

#### Scenario: Evidence lifecycle

- **WHEN** current values are replaced by another read or readback, invalidated by mode or failure, or the connection changes
- **THEN** old evidence cannot authorize another write. Only a newly qualifying current revision can do so, never defaults or cached schema bytes
