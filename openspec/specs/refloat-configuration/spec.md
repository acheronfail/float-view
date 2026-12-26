# Refloat Configuration Specification

## Purpose

Define bounded, exact-version discovery, editing, persistence, and verification of Refloat custom configuration.

## Requirements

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

### Requirement: Exact signed value codec

The native backends and simulator SHALL decode current command 93 and default command 94 responses only against the active normalized schema. Each accepted response MUST contain the exact CRC32C configuration signature, one complete value in serialization order using the declared VESC wire encoding, and no remainder. Writes SHALL serialize the same signature followed by a complete validated value set.

#### Scenario: Current value authority

- **WHEN** issuing or accepting command 93
- **THEN** only authoritative normal mode permits the read, and entering flywheel invalidates current values and bars revision advances and editable or saved use of late responses

#### Scenario: Typed write validation

- **WHEN** preparing a write
- **THEN** numbers must be finite, in bounds and encodable, and integers, enums, booleans, bitfields and strings must meet exact types and bounds
- **AND** unknown, missing, duplicate, stale or extra values fail before transmission

#### Scenario: Current values

- **WHEN** command 93 returns a complete payload matching the active schema signature
- **THEN** the backend returns one typed current value for every serialized field and advances the connection-local current revision

#### Scenario: Package defaults

- **WHEN** command 94 returns a complete payload matching the active schema signature
- **THEN** the backend returns one typed default value for every serialized field without changing the device or current-value revision

#### Scenario: Current values requested during flywheel

- **WHEN** authoritative package mode is flywheel and current configuration is requested or a late command-93 response arrives
- **THEN** the backend returns `invalid_state` or discards the response, keeps current values unloaded, and sends or accepts no command-93 current snapshot

#### Scenario: Defaults requested during flywheel

- **WHEN** authoritative package mode is flywheel and package defaults are requested
- **THEN** command 94 may return validated immutable defaults without creating current write authority
- **AND** schema reads may also continue because neither read serializes temporary in-memory calibration

#### Scenario: Signature mismatch

- **WHEN** a values response or proposed write identifies a different schema signature
- **THEN** the operation fails closed without partially decoding, updating authoritative values, or sending a write

#### Scenario: Invalid proposed value

- **WHEN** a draft contains a non-finite number, out-of-range value, invalid enum, oversized string, missing serialized field, or unknown field
- **THEN** the complete write is rejected as invalid without board traffic

### Requirement: Safe persistent write with mandatory readback

A Refloat configuration write SHALL require the active ready read/write connection generation, selected route, exact supported package version, matching schema signature, latest normal-mode current-value base revision, authoritatively normal package mode, exactly idle ride state, and no competing Refloat mutation. Success SHALL be returned only after a complete match. Timeout, rejection, disconnect, route or generation replacement, malformed readback, or mismatch MUST NOT return success.

#### Scenario: Verify every write

- **WHEN** the backend submits a validated complete serialized draft through the connection-wide request scheduler using command 95
- **THEN** the acknowledgement is non-authoritative and the backend rereads command 93 to compare every canonical value after documented firmware normalization

#### Scenario: Flywheel exclusion

- **WHEN** flywheel mode is active
- **THEN** centralized mutation authority rejects command 95 and Tune apply before scheduling and permits only eligible semantic command 22 to disable flywheel

#### Scenario: Verified direct write

- **WHEN** an eligible direct controller acknowledges a valid full configuration and command 93 reads back the expected canonical values
- **THEN** the request succeeds, publishes the newer complete current values, and reports no pending operation

#### Scenario: Verified CAN write

- **WHEN** an eligible selected CAN controller receives the same operation
- **THEN** commands 95 and 93 are wrapped exactly once for the selected CAN ID and only matching-route readback can complete the write

#### Scenario: Acknowledged but rejected write

- **WHEN** command 95 is acknowledged but Refloat rejects or ignores the configuration
- **THEN** the required readback mismatch returns a bounded failure and Float View replaces any stale current values with the newly observed device state

#### Scenario: Idle write with footpad contact

- **WHEN** a configuration write is requested with idle ride state, ready package state, normal mode, and all other write conditions satisfied
- **THEN** the backend permits the write regardless of pressed, unknown, or missing footpad readings and reports success only after verified readback

#### Scenario: Unsafe board state

- **WHEN** a write is requested while riding, package mode is flywheel or otherwise not normal, firmware is read-only, or another Refloat mutation is pending
- **THEN** the backend returns `invalid_state`, sends no command 95, and preserves current values

#### Scenario: Indeterminate interruption

- **WHEN** the device disconnects after command 95 but before verified readback
- **THEN** the request fails without claiming success and a fresh current read is required before any later write

### Requirement: Saved configurations and Tune application

Native persistence SHALL store bounded revisioned named Tunes with opaque ID, optional description, package name, Tune-family version, full-schema fingerprint, wire signature, typed portable values and timestamps. Filtered listing, apply and overwrite SHALL follow [Tune family compatibility](#requirement-bounded-tune-family-compatibility). Unfiltered listing SHALL include incompatible Tunes. Create/update/delete SHALL retain revision-conflict rules.

#### Scenario: Apply Tune while riding

- **WHEN** a supported Refloat 1.1.0 or later board is running in normal mode with a known riding state and a valid fresh-base Tune application is requested
- **THEN** the shared service permits the write with engaged footpads and reports success only after verified readback

#### Scenario: Older Refloat retains disengaged application

- **WHEN** Tune application is requested on Refloat 1.0.0 or 1.0.1 while riding
- **THEN** the shared service rejects the request before scheduler submission

#### Scenario: Save current configuration

- **WHEN** a user saves a complete validated Refloat 1.3.0 value set under a bounded name
- **THEN** native storage creates one revisioned record keyed to exact version 1.3.0, its full schema fingerprint, and wire signature

#### Scenario: Compatible Tune list

- **WHEN** the service lists Tunes filtered for Refloat 1.1.2
- **THEN** applicable results contain bounded compatible records from stable 1.1.x with the active signature

#### Scenario: Package upgrade

- **WHEN** a board changes from Refloat 1.2.3 to 1.3.0
- **THEN** 1.2.3 configurations are not applied, migrated, or shown as compatible with 1.3.0

#### Scenario: Revision conflict

- **WHEN** a saved configuration update supplies a stale record revision
- **THEN** the backend returns `conflict` and leaves the durable record unchanged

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

### Requirement: Review Tune application before writing

Activating a compatible saved Tune SHALL open a confirmation before any application request. The confirmation SHALL show only changed tunable settings from a fresh current board read to the saved values, with readable labels, units and enum choices. Long differences SHALL scroll with keyboard and touch while the title and actions remain visible. Matching tunes SHALL show no differences and SHALL NOT cause a write.

#### Scenario: Confirm while idle

- **WHEN** the user activates a compatible Tune while the board is idle
- **THEN** the UI shows current and saved values and sends no application request until explicit confirmation

#### Scenario: Confirm while riding

- **WHEN** an eligible riding user opens the confirmation
- **THEN** the modal includes the momentary-cutout warning and retains authoritative live safety gating

#### Scenario: Cancel or matching tune

- **WHEN** the user cancels by button, backdrop, Escape or native Back, or inspects a matching Tune
- **THEN** no application occurs and dismissal restores focus to the activating control
- **AND** a matching Tune shows that it is already active, offers only Done and omits Apply, Cancel and mutation warnings

### Requirement: Preserve reviewed Tune application state

Tune application SHALL retain the reviewed saved revision and refresh current board values before confirming. Changed tunable values SHALL refresh the comparison and require explicit review again. Read or apply failure SHALL retain the modal with actionable error feedback and no automatic retry. Connection or identity changes SHALL NOT authorize application using the old preview. Confirmation state SHALL remain transient across frontend recreation.

#### Scenario: Values change during review

- **WHEN** current tunable values change before confirmation
- **THEN** the updated comparison is displayed without an application request and the user must confirm again

#### Scenario: Failed operation

- **WHEN** the current read or application fails
- **THEN** the confirmation remains open with an error and allows dismissal or an explicit retry when eligible

#### Scenario: Connection changes

- **WHEN** the board disconnects or its exact configuration identity changes during review
- **THEN** confirmation cannot apply the old preview to the replacement connection or identity

#### Scenario: Frontend recreation

- **WHEN** the frontend is recreated with an open confirmation
- **THEN** it restores no pending confirmation or application request

### Requirement: Resolve uncertain Tune application

Confirmation SHALL tolerate either ordering of the fresh read reply and its settled state update. It SHALL remain busy for a bounded wait and apply at most once after all existing review and write checks pass. Loss of current values SHALL suppress Active status and offer a read-only check separately from connection replacement.

#### Scenario: Refresh still pending

- **WHEN** the fresh read succeeds before its pending indication clears
- **THEN** confirmation waits for settlement and rechecks eligibility or explains a timeout without writing
- **AND** leaving the view or changing connection, route or configuration identity prevents a deferred write

#### Scenario: Unconfirmed write

- **WHEN** application cannot be confirmed
- **THEN** the review clears stale Active status and automatically requests one fresh read if the same board, route and configuration identity remain ready with no competing operation
- **AND** a fresh read marks the requested or previous Tune Active only if it matches, or neither if both differ

#### Scenario: Recover without writing

- **WHEN** a preview, confirmation or recovery read fails
- **THEN** a retry only reads and shows the current comparison or a confirmed match
- **AND** any further write requires a new explicit confirmation

#### Scenario: Automatic recovery outcome

- **WHEN** the read confirms the target, the pre-write settings or different settings
- **THEN** a target match closes the review and reports the active Tune, an unchanged board is identified, and any mismatch presents the fresh differences for explicit confirmation
- **AND** a failed or unavailable check leaves Check board available in the review and after dismissal when eligible

#### Scenario: Interrupted recovery

- **WHEN** the review closes or the connection, route or configuration identity changes
- **THEN** no automatic retry follows, late results cannot restore Active status and reconnect requires a manual check of the same board

### Requirement: Refloat write deadline and recovery ordering

The service SHALL withdraw a queued Refloat configuration write, including a Tune, at its operation deadline. Expiry SHALL NOT replay a write or interrupt verification of an already dispatched write. An unconfirmed Tune SHALL allow a bounded wait for its own pending write indication to clear before the automatic recovery read.

#### Scenario: Discovery blocks a write

- **WHEN** a write reaches its deadline before dispatch and discovery subsequently completes
- **THEN** no expired write reaches the board and later operations can proceed

#### Scenario: Failure precedes the settled snapshot

- **WHEN** the failure reply arrives while the review still sees its write pending and it clears within the wait
- **THEN** the same eligible review requests a single fresh read without sending another write

#### Scenario: Settlement cannot be established

- **WHEN** the wait expires, competing work intervenes, the review closes or its target changes
- **THEN** no delayed automatic check runs and further writes require explicit confirmation

### Requirement: Authoritative edited-write readiness reason

Every configuration summary SHALL include nullable `writeBlockReason`, identifying the highest-priority backend condition blocking an edited configuration write. Reasons SHALL be bounded closed codes shared across hosts. Existing capability-level `writable` and supported riding Tune admission SHALL retain their meanings.

#### Scenario: Actionable blocked state

- **WHEN** schema availability, connection readiness, read-only firmware, competing work, flywheel, motion, unknown telemetry, package state, package mode, or missing current values blocks an edited write
- **THEN** the frontend uses the reason from the complete snapshot for guidance. Neither generic writability nor stale telemetry can override an [IMU-timeout blocker](../refloat-live-controls/spec.md#requirement-imu-timeout-mutation-safety)

#### Scenario: Ready state and recovery

- **WHEN** all backend edited-write preconditions are satisfied
- **THEN** the reason is null and subsequent snapshots update it atomically as readiness changes without sending a write

#### Scenario: Riding Tune compatibility

- **WHEN** riding blocks a general configuration write on a release supporting riding Tune application
- **THEN** the edited-write reason identifies riding without changing eligibility for that Tune application

#### Scenario: Readable unverified firmware

- **WHEN** a limited connection has readable configuration but lacks verified mutation semantics
- **THEN** the summary reports `unverifiedFirmware` when not superseded by discovery/loading/unavailable conditions, and the UI does not infer write or Tune permission from a successful read

### Requirement: Visible persistent configuration write feedback

The editor SHALL show actionable write-block guidance in its fixed footer and open confirmation. Failed-write feedback SHALL remain visible in the footer after dismissal until a successful write or explicit read replaces it. Feedback SHALL preserve edits, scroll position, focus behavior, and guarded pointer/keyboard activation, without automatic mutation retries.

#### Scenario: Scrolled blocked editor

- **WHEN** writing is blocked while the user is scrolled through fields
- **THEN** the reason and disabled write action remain visible together without scrolling to the start

#### Scenario: Readiness changes inside confirmation

- **WHEN** a backend blocker appears while confirmation is open
- **THEN** the confirmation displays its actionable reason beside the disabled confirm action and remains dismissible

#### Scenario: Failed write dismissed

- **WHEN** a write cannot be confirmed and the user closes its confirmation
- **THEN** the footer retains the failure and recovery guidance without claiming that the write did not reach the board or clearing the draft

#### Scenario: Successful recovery

- **WHEN** a subsequent write succeeds or an explicit read succeeds
- **THEN** the previous failed-write feedback clears without being replayed as a mutation

### Requirement: Exact beta3 configuration support

Exact Refloat 1.3.1-beta3 SHALL use its selected shared schema-admission profile and the normal bounded codec, cache, verified-write and Tune policies. Beta2, beta3 and stable 1.3.1 SHALL retain their shared `1.3.1` Tune identity and audited stable-minor Tune compatibility. Supported stored data SHALL remain readable.

#### Scenario: Beta3 schema and verified writes

- **WHEN** beta3 supplies its audited 172-field schema and complete current/default values
- **THEN** configuration becomes available with beta3 identity; eligible edited writes and same-version portable Tune application require fresh authority and complete verified readback

#### Scenario: Matching schema does not authorize another release's Tune

- **WHEN** beta3 is connected and a saved 1.3.1-beta4 Tune has the same schema fingerprint and wire signature
- **THEN** that Tune remains retained but is not offered or applied as compatible with beta3

#### Scenario: Audited beta and stable Tunes are interchangeable

- **WHEN** beta3 is connected and a saved beta2 Tune has the same schema fingerprint and wire signature
- **THEN** that Tune is presented as `1.3.1` and may be applied with normal confirmation, fresh authority and verified readback

#### Scenario: Reconnect invalidates current authority

- **WHEN** beta3 disconnects and reconnects
- **THEN** old revisions cannot authorize writes and fresh current-generation identity, timeout evidence and current values are required

### Requirement: Stable Refloat 1.3.1 configuration

Exact stable 1.3.1 SHALL use the audited beta3 schema fingerprint, wire signature and bounded configuration lifecycle. Its cache and configuration drafts SHALL retain exact observed versions. Tunes for audited beta2, beta3 and stable SHALL share canonical version `1.3.1`, while matching package, wire signature and audited schema equivalence across stable 1.3.x.

#### Scenario: Stable schema and Tune

- **WHEN** stable 1.3.1 supplies the audited 172-field schema
- **THEN** current/default reads, safe writes, verified readback and compatible-family Tunes are available
- **AND** existing beta Tunes remain readable, listable, editable and applicable on all three audited versions without data migration

### Requirement: Bounded Tune family compatibility

Stable patches within each verified minor SHALL share Tunes across audited schemas with equal wire signatures. Only `1.3.1-beta2` and `1.3.1-beta3` among prereleases SHALL join the stable 1.3.x Tune family. Stored stable versions and fingerprints SHALL remain unchanged; existing beta public-version normalization SHALL remain. Filtering and pagination SHALL use the same compatibility policy as apply and overwrite. Complete portable values MUST validate against the target schema before mutation.

#### Scenario: Compatibility label on Tune cards

- **WHEN** a saved Tune belongs to a supported stable minor family, including after overwrite from another patch
- **THEN** its card displays the compatible range, such as Refloat 1.3.x, while its stored source identity remains unchanged
- **AND** versions outside these families retain their exact label
- **AND** matching labels alone do not establish compatibility. The [Tune library](../live-board-dashboard/spec.md#requirement-saved-tune-library) uses the backend's filtered results for the connected board

#### Scenario: Existing beta Tune on stable

- **WHEN** a supported stored beta2 or beta3 Tune is listed, read, updated or applied on stable 1.3.1
- **THEN** its public Tune version is `1.3.1` and family matching succeeds only with matching wire signature and audited schema equivalence
- **AND** fresh current revision, confirmation, mutation safety and verified readback remain required

#### Scenario: Incompatible neighbor

- **WHEN** beta1, beta4, another minor, an unknown mismatched schema or a mismatched signature is supplied
- **THEN** the Tune remains incompatible without a device write

### Requirement: Fresh saved-Tune capture

Creating or updating a Tune from current board values SHALL require the latest authoritative normal-mode current revision, including eligible read-only startup settings, and reject stale or flywheel-temporary values. Complete typed portable values SHALL remain bounded and schema-validated. Family equivalence SHALL NOT relax revision, value or mode validation.

#### Scenario: Stale source

- **WHEN** a caller saves current values from an old revision or flywheel mode
- **THEN** the request fails without modifying the saved Tune

### Requirement: Portable Tune application safety

Portable Tune apply SHALL retain fresh-base, read/write, exclusive-mutation and verified-readback rules in normal mode. Audited releases at or above 1.1.0 MAY apply with known idle/riding state and ready/running package; 1.0.0/1.0.1 SHALL require idle/ready. Footpad readings SHALL NOT restrict application or configuration writes. General edited writes SHALL retain idle/ready rules.

#### Scenario: Shared family keeps write gates

- **WHEN** a compatible-family Tune is applied
- **THEN** the shared mutation authority uses the target board's exact version and existing safety checks, with success only after complete mandatory readback

### Requirement: Source-correct numeric editor presentation

Numeric configuration fields SHALL use the active schema's VESC Tool editor units, decimal precision and increment steps. Percentage editors SHALL use whole percentages of the declared maximum absolute bound. Edited inputs SHALL normalize at editor precision before conversion to canonical firmware units. Untouched values, stored Tunes, draft values, schema fingerprints and wire signatures MUST retain their meaning. Existing overflow rejection and mutation eligibility SHALL remain enforced.

#### Scenario: Scaled percentage field

- **WHEN** brightness has canonical value 0.5, editor scale 100 and step 5
- **THEN** the editor and review display 50 percent, accept 50 as canonical 0.5 and increment by five displayed percentage points

#### Scenario: Editor decimal precision

- **WHEN** a user enters 18.19 for a one-decimal current field
- **THEN** the draft uses canonical 18.2 and the settled editor and confirmation display 18.2

#### Scenario: Percentage editor

- **WHEN** the duty tiltback field uses upstream percentage editing
- **THEN** its editor displays whole percentages and converts them to the corresponding canonical fraction

#### Scenario: Restored canonical draft

- **WHEN** an existing saved draft or Tune contains canonical fractions and numeric input text
- **THEN** the editor converts their presentation without reinterpreting stored fractions as percentages or changing untouched values

#### Scenario: Invalid or incomplete input

- **WHEN** numeric input is incomplete, non-finite or outside the declared bounds
- **THEN** the editor retains actionable validation and does not enable a write using a previously valid value

### Requirement: Actionable numeric encoding limits

Configuration schemas SHALL expose canonical numeric encoding bounds. The editor SHALL reject values beyond those bounds before writing, identify each affected field and show a usable limit in editor units and precision. Input controls SHALL respect encoding limits as well as schema bounds. Invalid restored drafts MUST remain visible and correctable without board traffic. Backend validation MUST remain authoritative.

#### Scenario: Unsigned integer overflow

- **WHEN** a field allows 100000 in its schema but its encoding stores at most 65535
- **THEN** the editor identifies that field, explains the controller limit of 65535 and blocks writing until corrected

#### Scenario: Decimal limit and editor precision

- **WHEN** a field stores at most 0.32767 and its editor uses three decimal places
- **THEN** overflow feedback offers 0.327 or lower as a usable correction and never recommends a value that rounds to an overflowing encoding

#### Scenario: Restored overflow

- **WHEN** an existing draft contains an overflowing value
- **THEN** opening the editor retains the value, displays field-specific guidance and disables writing without sending a mutation

### Requirement: Actionable configuration error presentation

Configuration operations SHALL present generic backend error responses as understandable recovery guidance for the attempted action, preserving stable error codes and original error envelopes for diagnostics. Useful specific messages SHALL remain intact. Write failures MUST retain edits, avoid automatic retries and preserve uncertainty when a write may have reached the controller.

#### Scenario: Generic state rejection

- **WHEN** an eligible-looking configuration write receives a generic invalid-state error
- **THEN** the user sees guidance to check connection and board readiness and reread current values, without backend-state terminology

#### Scenario: Specific rejection

- **WHEN** the backend supplies a specific actionable rejection
- **THEN** that explanation remains visible rather than being replaced by generic recovery copy

#### Scenario: Indeterminate write

- **WHEN** write confirmation times out or the controller becomes unavailable
- **THEN** feedback preserves the possibility that the write reached the controller and asks for a fresh current read before retrying

### Requirement: Per-field firmware defaults

Every configuration field SHALL offer a Default action immediately before its Help action. Default SHALL read the active controller's default values and replace only the selected draft value, clearing that field's invalid input while preserving other edits and the current-value write base. No default action SHALL write to the board. Loading, failure and connection replacement MUST preserve draft integrity and allow recovery.

#### Scenario: Default one field

- **WHEN** a user activates a field's Default action
- **THEN** its firmware default replaces only that draft field and normal explicit write confirmation remains required

#### Scenario: Touch and keyboard activation

- **WHEN** the default action is activated by primary pointer release or keyboard
- **THEN** it runs once; non-primary, cancelled and disabled activations do nothing

#### Scenario: Default read fails or connection changes

- **WHEN** the default response fails or belongs to a replaced connection
- **THEN** existing edits remain unchanged and actionable feedback permits an explicit retry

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

### Requirement: Profile-based cosmetic matching for audited writes

For a verified non-legacy connection, audited write eligibility SHALL compare a known shared profile key that excludes only contents of text-only `ConfigParams/Params/<parameter>/longName` and `description` leaves. All other expanded XML bytes SHALL remain protected. The full fingerprint and wire signature SHALL remain the active schema identity. A match SHALL require a verified protocol profile for the schema’s supported minor.

#### Scenario: Published beta with different limits

- **WHEN** Refloat 1.3.2-beta1 supplies its published schema and complete signed values
- **THEN** normal verified write and compatible Tune policy apply using its own limits and full identity
- **AND** the shared wire signature does not make its schema interchangeable with the 1.3.1 Tune family

#### Scenario: Label or help edit

- **WHEN** a usable connection supplies a valid schema differing from its applicable profile only in those parameter text values
- **THEN** configuration reads and, on verified releases only, eligible writes remain available and publish the actual new labels/help and full fingerprint without requiring another full-fingerprint catalogue entry

#### Scenario: Same CRC with changed semantics

- **WHEN** a schema changes a field identity/order, type/encoding, scale, bounds, default, step, precision, units, enum choices, grouping, an ignored codec property such as `maxLen`, or any other protected XML byte
- **THEN** it cannot qualify as a cosmetic match for that profile even if the wire signature is unchanged. Valid runtime schema and value reads remain available

#### Scenario: Excluded text still validates

- **WHEN** a proposed label/help edit exceeds limits, introduces prohibited XML or uses a nested-element shape instead of a supported text-only leaf
- **THEN** the schema fails validation before any value load or write; matching the protected remainder cannot bypass validation

#### Scenario: Lookalike elements stay protected

- **WHEN** XML changes a `description` or `longName` outside the specified parameter-leaf paths, changes an attribute/tag, or inserts/deletes an element
- **THEN** the change is not hidden by the cosmetic exception and fails the existing selected-profile match

#### Scenario: Full identity still isolates saved work

- **WHEN** an accepted cosmetic variant has the same release and wire signature but a different full fingerprint
- **THEN** saved Tunes and editor drafts for the previous full identity remain preserved but cannot be automatically applied, migrated or treated as current

#### Scenario: Configuration rejection remains local

- **WHEN** an admitted controller has a valid INFO/telemetry profile but its schema fails validation or legacy identity resolution
- **THEN** configuration remains unavailable without values or configuration-write traffic while independently admitted telemetry and controls retain their existing policy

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
