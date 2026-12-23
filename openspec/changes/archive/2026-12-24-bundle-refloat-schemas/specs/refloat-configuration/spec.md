## MODIFIED Requirements

### Requirement: Bounded runtime custom-configuration schema

The backend and simulator SHALL validate bounded Qt-compressed schemas at index `0` from cache, identified release bundles or command 92. Verified and limited connections with concrete observed versions SHALL expose valid schemas without requiring a known profile. Current and default values SHALL require complete signature-checked decoding. Legacy INFO `1.0` SHALL require a full-fingerprint match to 1.0.0 or 1.0.1.

#### Scenario: Valid Refloat 1.3.0 schema

- **WHEN** a supported Refloat 1.3.0 controller supplies the complete source-derived compressed schema with fingerprint `62681208dc609eb19420c89df65105f018499aa9f5741f295f00d62ea5a1bceb` and wire signature `0x191a6c1b` in sequential chunks
- **THEN** the backend publishes the exact 172 serialized fields with their ordered groups, defaults, constraints, encodings, and computed identity

#### Scenario: Exact Refloat 1.3.1-beta2 schema

- **WHEN** audited 1.3.1-beta2 supplies its complete source-derived schema with fingerprint `6bc6bfa433f8205519bc931723e39252aa71c9f538a0ed7c200d688486c63e73` and wire signature `0x191a6c1b`
- **THEN** the backend exposes its 172 serialized fields, current and default values, and normal verified-write lifecycle without substituting the 1.3.0 metadata

#### Scenario: Same-version beta2 Tune

- **WHEN** a Tune saved against the exact beta2 configuration identity is applied to a beta2 board with current revision and all safety conditions satisfied
- **THEN** the existing confirmation, complete target-schema write, and mandatory readback rules apply; only Tunes outside its audited compatible family remain unavailable

#### Scenario: Valid dynamic schema

- **WHEN** a supported Refloat 1.1.x or 1.2.x controller supplies its complete audited source-derived compressed schema
- **THEN** the backend publishes that release's unchanged normalized schema and exact identity without substituting 1.3.0 fields

#### Scenario: Valid legacy schema

- **WHEN** a supported Refloat 1.0.x controller supplies its smaller source-derived schema
- **THEN** the schema fingerprint resolves exact source version 1.0.0 or 1.0.1 and the same owner normalizes only that release's fields without fabricating later parameters

#### Scenario: Legacy wire signature collision

- **WHEN** Refloat 1.0.0 and 1.0.1 have the same serialization signature but distinct audited full-schema metadata
- **THEN** their schema fingerprints remain distinct while audited stable-minor Tunes may be shared with target-schema validation

#### Scenario: Malicious expanded document

- **WHEN** a schema exceeds a compressed or expanded bound, declares a DTD/entity, exceeds structural limits, or contains invalid references
- **THEN** schema loading becomes unavailable before values or writes; bounded diagnostics disclose no raw document
- **AND** compressed/expanded bytes, chunks, retries, XML depth/elements, parameters, groups/subgroups, enum choices, names, descriptions and serialized fields remain bounded; DTDs/entities, duplicate fields/order entries, invalid references, unsupported types/encodings, invalid metadata/numbers and trailing data are rejected

#### Scenario: Unsupported package

- **WHEN** an unknown package has not passed public read admission
- **THEN** configuration remains unavailable; parsing alone grants neither connection support nor write authority

#### Scenario: Preserve the actual normalized metadata

- **WHEN** a schema passes validation and its applicable admission policy
- **THEN** its identity contains the exact source package version, SHA-256 of complete validated expanded XML and computed wire signature
- **AND** its serialized fields retain order, names, labels, types, encodings, defaults, bounds, step, precision, scale, suffix, enum choices and sanitized descriptions, with actual General group/subgroup ordering

### Requirement: Configuration lifecycle and schema cache

Configuration state SHALL remain generation-scoped and independent of WebView lifetime. Cached raw schema bytes SHALL pass the same validation and identity resolution as downloaded bytes. Cache keys/envelopes SHALL retain exact firmware, hardware, package, custom index and nonzero hardware-configuration CRC. Cache reuse SHALL NOT replace actual full-fingerprint identity or establish current-value/write authority.

#### Scenario: Frontend recreation

- **WHEN** the WebView is recreated while the native connection and loaded schema remain valid
- **THEN** the frontend can reopen the same normalized schema and current revision without owning protocol state

#### Scenario: Valid cache hit

- **WHEN** an exact connection identity and nonzero hardware CRC match a previously validated cached schema
- **THEN** the backend revalidates its bytes, recomputes full fingerprint, admission key and wire signature, checks applicable write eligibility and connection support mode, and reads current values under the connection mode rules. Limited support waits for fresh authoritative normal mode

#### Scenario: Corrupt cache

- **WHEN** cached bytes fail decompression, XML validation, signature reconstruction or legacy identity resolution
- **THEN** that entry is discarded and the backend uses on-demand schema resolution without enabling writes from the cache

#### Scenario: Refloat replacement

- **WHEN** reconnect identifies a different exact package version, full schema fingerprint or wire signature
- **THEN** the previous draft, values, schema pages, and pending operation cannot be used for the replacement connection

#### Scenario: Flywheel lifecycle

- **WHEN** telemetry enters flywheel mode and later confirms return to normal mode
- **THEN** loaded current values and their write authority are invalidated on entry and remain unavailable after exit until a fresh normal-mode command-93 read succeeds

#### Scenario: Missing or changed cache identity

- **WHEN** the CRC is absent/zero or any cache identity component changes, is invalid or has no matching entry
- **THEN** the backend uses on-demand schema resolution and grants no authority from the previous cached schema

#### Scenario: Cosmetic schema change has a new full identity

- **WHEN** a cosmetic schema variant passes admission after a cache miss or replacement
- **THEN** its current labels/help and full fingerprint become authoritative; old schema pages, draft bases, pending operations and Tunes cannot authorize writes under the previous identity

### Requirement: Read-only startup observations

On a cache miss the backend SHALL support reading current values without first downloading XML for all layouts in the audited release corpus. It SHALL require a known reported version and signature pair, exact decoding and normal current-read eligibility. These observations SHALL support existing voltage warnings, Remote Tilt checks and saved Tune history without establishing a schema fingerprint or granting mutation authority.

#### Scenario: Recognized layout

- **WHEN** a cold connection returns complete matching values on a direct or forwarded route
- **THEN** Live can use them without command 92 and no editor revision or Tune permission is granted

#### Scenario: Unknown or unusable layout

- **WHEN** the version, signature or complete values cannot establish a safe observation
- **THEN** the backend defers schema acquisition until Tunes or settings opens and withholds unavailable observations and permissions

#### Scenario: New generation or prohibited mode

- **WHEN** the connection changes or current values are prohibited
- **THEN** prior observations cannot authorize or supply readings for the new state

#### Scenario: Release coverage

- **WHEN** a tagged release is added or changes
- **THEN** the audit checks the decoder against source fields, scaling, Tune presentation and complete signed values and rejects incompatible reuse

## ADDED Requirements

### Requirement: On-demand bundled Refloat schemas

On an uncached open the backend SHALL use a bundled full schema only for a unique audited match on reported version, observed current signature, compressed and expanded lengths and XML checksum. It SHALL validate the local fingerprint, retain normal admission and fresh current-read rules and keep inferred matches out of the board download cache.

#### Scenario: Known release

- **WHEN** a complete startup observation identifies candidates
- **THEN** two bounded schema reads check the header and trailer on that connection and route before using a matching bundle without full transfer

#### Scenario: Unknown or changed release

- **WHEN** candidates are missing or valid probe data fails unique matching
- **THEN** opening Tunes or settings obtains the complete schema through normal bounded paging, without granting any new write eligibility

#### Scenario: Invalid probe

- **WHEN** a probe times out, has an invalid envelope or belongs to an old operation
- **THEN** it cannot authorize a bundle or make stale values writable and an interrupted open remains retryable on the active connection

#### Scenario: Release audit

- **WHEN** the app test suite checks the pinned release inventory or maintainers refresh it from upstream
- **THEN** missing versions, conflicting probe identities, damaged XML and incompatible shared Live layouts fail the checks
