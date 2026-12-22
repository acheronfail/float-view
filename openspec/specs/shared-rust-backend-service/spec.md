# Shared Rust Backend Service

## Purpose

Define the portable production service shared by native hosts supplying only OS capabilities.

Original cutover requirements and evidence remain in [archived changes](../../changes/archive/).
Ongoing checks follow the [verification policy](../../../AGENTS.md#verification).
The capability identifier remains stable for historical references.

## Requirements

### Requirement: One portable backend service per process

Each native backend process SHALL use one shared service for product state, persistence and application policy. The service SHALL own one [application runtime](../unified-rust-runtime/spec.md#requirement-one-portable-application-runtime-owner) and provide the [shared frontend API](../shared-rust-loopback-server/spec.md#requirement-one-complete-frontend-api-implementation). Its lifetime SHALL be independent of views and listeners.

#### Scenario: Construct another host

- **WHEN** a host supplies the required OS capabilities and storage root
- **THEN** the service owns portable validation, identity, product CRUD, SQL, archive formats, reconnect policy, recording eligibility and state projection. Sessions use the runtime’s [publication](../unified-rust-runtime/spec.md#requirement-commit-telemetry-before-publication) and [history and pruning](../unified-rust-runtime/spec.md#requirement-reuse-bounded-historical-and-prune-ownership) guarantees

#### Scenario: Replace a frontend or listener

- **WHEN** a WebView is replaced or the listener stops and restarts during permitted recording
- **THEN** the service retains the same runtime, durable session, revisions and launch context without replaying accepted mutations

### Requirement: Hosts execute OS capabilities only

Hosts SHALL exchange a closed set of bounded OS facts, effects and correlated completions with the service. They SHALL handle Bluetooth, clocks, timers, lifecycle and background work, permissions, location acquisition, protected storage-root setup, external file access and presentation, theme and UI integration. Adapters SHALL NOT depend on frontend method names or duplicate domain records or snapshots.

#### Scenario: Complete a native effect

- **WHEN** the shared service needs a permission prompt, BLE operation or native file presentation
- **THEN** the host executes only that OS effect and returns its correlated outcome without making product decisions

#### Scenario: Stale or repeated completion

- **WHEN** an OS completion is duplicated or arrives after its service lifetime or operation has ended
- **THEN** it cannot produce another result, mutate current state or affect a replacement service

#### Scenario: Unavailable platform capability

- **WHEN** an OS capability is denied or unavailable
- **THEN** shared policy returns the canonical platform-appropriate state/error without fallback product logic in the host

### Requirement: Shared product persistence preserves semantics

The shared service SHALL own settings, saved boards, profiles, private routing associations, schema caches and Tunes. It SHALL preserve canonical validation/defaults, optimistic revisions, identity compatibility, bounded pagination, cache integrity and eviction, immutable session snapshots and separation of private local identifiers from portable board identity. Invalid updates MUST fail atomically with the existing error semantics.

#### Scenario: Conflicting settings or profile update

- **WHEN** two clients update the same product record using its old revision
- **THEN** only the first valid update commits and the other receives the canonical conflict without lost fields or extra revision advancement

#### Scenario: Save and apply a Tune

- **WHEN** a Tune is created, changed or applied
- **THEN** shared code validates its exact package/schema/wire identity, complete values and current revisions before persistence or any board mutation

#### Scenario: Corrupt schema cache

- **WHEN** cached data has the wrong identity, digest or size
- **THEN** the service rejects that cache entry and follows the existing bounded discovery behavior without treating it as authoritative configuration

#### Scenario: Portable board association

- **WHEN** an archive introduces a known board identity without a local Bluetooth association
- **THEN** its history and profile are available while connecting still requires a valid locally discovered association

#### Scenario: Preserve supported storage

- **WHEN** the service opens existing product storage
- **THEN** it preserves baseline 100 and subsequent supported data, using explicit crash-safe upgrades for incompatible supported transitions; only recognised pre-baseline markers and validated owned layouts permit bounded restartable development reset
- **AND** unknown/newer/malformed markers, missing markers on nonempty roots, corruption and I/O failure preserve files and fail actionably; exports remain outside resets and no pre-baseline readers or identity aliases are retained

### Requirement: Shared session catalog and recovery

The shared service SHALL own session creation, catalog summaries, keyset queries, close/retention, recovery, pending deletion and persisted maintenance coordination. The session commit marker SHALL remain authoritative across catalog/session failures. Recovery SHALL preserve supported schemas and formats; ordinary interruption MUST NOT invoke incompatible-schema deletion. Recovery SHALL be bounded, restartable and complete required reconciliation before exposing affected sessions.

#### Scenario: Catalog update fails after session commit

- **WHEN** a sample commits but the catalog summary update fails
- **THEN** no uncommitted boundary is published and the next permitted read or append reconciles the catalog from the durable marker without duplicating the sample

#### Scenario: Recover interrupted application work

- **WHEN** the process restarts with active-session metadata, a pending deletion or interrupted maintenance work
- **THEN** the service applies the existing recovery and retention rules using bounded scans, preserves committed history and resumes or terminates the persisted work deterministically

#### Scenario: Forget an active board

- **WHEN** a request attempts to forget the actively connected board
- **THEN** it fails without deleting its board, profile, routing metadata or session history

#### Scenario: Delete during a reader or export

- **WHEN** deletion races with a historical reader, export or maintenance lease
- **THEN** an exclusive maintenance lease blocks deletion. Otherwise the service durably hides the session, refreshes board totals immediately and lets existing readers and exports finish. The service automatically removes the files and catalog row after the last lease closes or on recovery, without a second visible deletion

### Requirement: Shared portable lifecycle policy

The shared service SHALL decide discovery expiry, saved/guest activation, board identity, reconnect timing, session attach/close/retention and location capture eligibility from ordered OS facts. Native code SHALL execute the resulting effects. Guest connections MUST NOT create durable session/catalog entries, and saved activation MUST await successful storage preparation.

#### Scenario: Reconnect with stale timers

- **WHEN** a board disconnects unexpectedly and an old reconnect timer fires after reset or replacement
- **THEN** shared policy enforces the configured retry/backoff budget and the old timer performs no connect, session close or state mutation

#### Scenario: Activate a supported controller

- **WHEN** discovery identifies a supported controller
- **THEN** the service exposes the selected controller facts and authorizes activation only for the current generation after required catalog and session preparation
- **AND** telemetry, attached BMS work, recording and ready publication wait for that activation. Controller activation for a stale, reset, failed, standalone-BMS or already active generation starts no work and leaves state unchanged apart from a bounded error or diagnostic

#### Scenario: Storage preparation fails

- **WHEN** saved activation cannot create or reconcile its durable session
- **THEN** no ready publication or recording begins and the canonical failure is reported without a partially activated runtime

#### Scenario: Background location eligibility

- **WHEN** ride state, settings, permissions or OS background capability change
- **THEN** shared policy starts or stops permitted capture, rejects stale observations, assigns the session clock and publishes accepted locations only after durable commit

### Requirement: Shared archive and export behavior

The shared service SHALL own archive validation/import, manifest generation, CSV export, staging and cleanup. It SHALL preserve archive formats, board identity, session metadata, GPS export policy, CSV columns and matching rules. Native code SHALL only acquire authorized external file access or present service-issued files. File bytes MUST remain bounded streams rather than control envelopes, and client input MUST NOT authorize arbitrary filesystem paths.

#### Scenario: Import a large valid archive

- **WHEN** an authorized archive within the existing 128 MiB bound exceeds the control envelope size
- **THEN** bounded streaming validates and attaches it with the existing local-session and portable-board identity semantics without allocating an archive-sized buffer

#### Scenario: Reject hostile archive input

- **WHEN** an archive has malformed SQLite/schema/metadata, a path escape, or a stale or foreign transfer handle
- **THEN** validation fails without altering existing product records or accessing files outside the authorized root and partial staging is reclaimed

#### Scenario: Export while frontend disconnects

- **WHEN** an OS save/share presentation still owns a generated export and the frontend disconnects
- **THEN** the file remains valid for that presentation and is reclaimed after completion or bounded abandonment without retaining unlimited staging

#### Scenario: Preserve location export policy

- **WHEN** a completed session is exported with GPS export disabled or enabled
- **THEN** shared encoding preserves the existing privacy policy, column shape and nearest-location matching behavior on every host

### Requirement: Bounded shared execution and failure

Every command queue, effect batch, waiter, worker pool, collection, cache, transfer and shutdown wait SHALL have a documented numeric bound enforced before admission or allocation. Existing stricter public limits SHALL remain unchanged. History, archive, recovery and maintenance work MUST NOT wait on UI or obstruct permitted recording through long service locks. Cancellation SHALL release resources only when work has actually ended, and cleanup SHALL remain possible under saturated admission.

#### Scenario: Saturated service

- **WHEN** clients fill command or worker capacity during recording
- **THEN** additional work fails boundedly before side effects, recording continues within its existing guarantees and cancellation/cleanup still progresses

#### Scenario: Stop under contention

- **WHEN** listener stop or service shutdown races with storage locks, an OS completion or archive work
- **THEN** each obeys its documented bound, accepted connected requests receive at most one terminal response and no late completion reaches freed state

#### Scenario: Storage exhaustion

- **WHEN** available storage crosses the existing stop threshold or a write fails
- **THEN** shared policy exposes the canonical failure and preserves already committed data without a host-specific retention decision

### Requirement: Bounded board operations across callers

The service SHALL bound a board operation separately from individual replies. Service waits SHALL allow for scheduling around ordinary reads and control confirmation. Verified writes SHALL allow all required phases plus scheduling time. Opening BMS settings SHALL bound each schema chunk and the whole wait. Loopback and default client waits SHALL allow time to return the service result. One-way acceptance SHALL remain distinct from board confirmation.

#### Scenario: Slow valid replies

- **WHEN** a queued read or a verified write completes within its scheduling allowance and individual reply limits
- **THEN** the caller receives its result even when the total elapsed time exceeds one reply limit

#### Scenario: Slow schema download

- **WHEN** a BMS schema download takes longer than the ordinary connection I/O timeout while staying inside its chunk and total limits
- **THEN** the caller receives the complete schema summary

#### Scenario: Missing verification or connection loss

- **WHEN** verification expires or a replacement connection invalidates the request
- **THEN** the caller cannot receive verified success from a late reply and the service never automatically repeats the write

### Requirement: Existing hosts preserve complete portable ownership

Apple, Android and the direct Rust test host SHALL use the same service. Each production host SHALL use only its [Apple C](../apple-unified-runtime-cutover/spec.md) or [Android JNI](../android-unified-runtime-cutover/spec.md) binding, without per-protocol bridges, duplicate portable implementations or native fallbacks. The direct host SHALL implement only synthetic OS capabilities.

#### Scenario: Inspect a test host’s responsibilities

- **WHEN** the direct host runs canonical product and lifecycle scenarios
- **THEN** it provides no settings/profile/Tune/session CRUD, catalog SQL, archive encoding, identity derivation, reconnect policy or product snapshot implementation

#### Scenario: Inspect selected native packages

- **WHEN** source, symbols, dependencies and affected host packages are audited
- **THEN** each host selects its platform binding without superseded protocol build targets, parallel product stores, duplicate dispatch or state projection

### Requirement: Dated session export filenames

Archive and CSV export filenames SHALL use `<board-name>-<ride-start-UTC>` with `.floatview` and `.csv.zip` extensions respectively. The ride start SHALL be formatted as `YYYY-MM-DD_HH-MM-SSZ`, using the session start rather than the export time. Timestamps outside the supported calendar range SHALL use `unix-ms-<milliseconds>` instead.

#### Scenario: Use the configured board name

- **WHEN** a ride is exported after the board has been renamed
- **THEN** the prefix uses the current configured name, falling back to the advertised name when unconfigured, lowercases ASCII letters, replaces runs outside ASCII letters and digits with one underscore, removes edge underscores, caps the prefix at 64 characters, and uses `board` if nothing usable remains

#### Scenario: Export the same ride repeatedly

- **WHEN** a completed ride is exported more than once or concurrently
- **THEN** suggested filenames use the same ride start without a UUID, each export retains independent staging, and the CSV entry matches the ZIP filename with only `.zip` removed

### Requirement: Compressed CSV exports

CSV export SHALL produce a ZIP containing exactly one DEFLATE-compressed CSV by default on every platform. The CSV SHALL preserve existing telemetry content and GPS opt-in behavior. Download and save/share filenames SHALL end in `.csv.zip`; HTTP downloads SHALL use `application/zip`. Export SHALL retain existing byte bounds, cancellation and staging cleanup without buffering the complete CSV.

#### Scenario: Save or share a ride CSV

- **WHEN** a completed ride is exported as CSV through a browser or native host
- **THEN** the result is a ZIP with one safely named CSV whose name matches the ZIP filename with only the final `.zip` removed and whose extracted rows and columns match the existing CSV encoding

#### Scenario: Cancel or exceed the export limit

- **WHEN** CSV generation is cancelled or exceeds the existing uncompressed or final file byte bound
- **THEN** export fails and partial staging is reclaimed without presenting a successful file
