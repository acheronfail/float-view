# Backend Contract Specification

## Purpose

Define the complete platform-neutral contract implemented by every supported native backend and consumed by the shared frontend.

## Requirements

### Requirement: Complete mandatory contract

Every supported backend SHALL implement the mandatory control and session-data contract. Session-group methods and `session.getDiagnostics` SHALL be absent. Exact retained historical reads use `samples`. Clients SHALL use mandatory capability fields without platform detection or optional method negotiation.

#### Scenario: Supported backend

- **WHEN** Android, iOS, or macOS is declared supported
- **THEN** every mandatory control method and session-data request kind is available with the same request, result, event, and error semantics
- **AND** the mandatory WebSocket methods are all keys of [`BackendMethods`](../../../frontend/src/lib/backend/contract.ts). Authenticated session-data requests support every [`SessionDataKind`](../../../frontend/src/lib/backend/session-data.ts)

#### Scenario: Unsupported method

- **WHEN** a request names a method or session-data kind outside the mandatory contract
- **THEN** the backend returns an `invalid_request` error

### Requirement: Authenticated loopback transport

The backend SHALL bind only to loopback and expose `/`, `/api/bootstrap`, `/api/ws`, and the session-data URL identified by bootstrap. Bootstrap SHALL provide the WebSocket URL, session-data URL, and one random per-launch token. The WebSocket SHALL validate the token and expected Origin. Browser development SHALL use the authenticated development origin for both data transports.

#### Scenario: Authenticated session data

- **WHEN** a client requests session data
- **THEN** the backend requires POST, the exact expected Origin and the same token in `X-Float-View-Token` before reading the bounded body or resolving a session
- **AND** it returns `Cache-Control: no-store` and keeps the token out of URLs, responses, errors and logs

#### Scenario: Valid frontend connection

- **WHEN** the bundled frontend uses the current bootstrap token and application Origin
- **THEN** the backend accepts its WebSocket and bounded session-data requests

#### Scenario: Invalid authentication

- **WHEN** a WebSocket or session-data request omits or supplies an incorrect token or Origin
- **THEN** the backend rejects it before body parsing or session lookup and discloses neither session existence nor private data

#### Scenario: Recreated frontend

- **WHEN** the frontend is recreated during the same native launch
- **THEN** bootstrap provides the current authenticated control-plane and session-data endpoints without exposing durable state through an unauthenticated route

### Requirement: Bounded request protocol

WebSocket requests SHALL use `{ id, method, params }`, successes `{ id, result }` and failures `{ id, error }`. Every accepted WebSocket request ID and every accepted HTTP request MUST receive exactly one terminal result unless its client connection is cancelled, and IDs, messages, bodies, decoded responses, queues, timeouts, retries, cursors, and collections MUST be bounded.

#### Scenario: Session-data envelopes

- **WHEN** a client posts a session-data query
- **THEN** the request and result follow the [session-data protocol](#requirement-bounded-compressed-session-data-protocol) for that kind and bounded errors use the [shared error codes](#requirement-stable-errors)

#### Scenario: Successful request

- **WHEN** a valid control or session-data request is processed
- **THEN** exactly one corresponding bounded result is returned

#### Scenario: Failed request

- **WHEN** a request cannot be completed
- **THEN** exactly one structured bounded error is returned without partial success data

#### Scenario: Oversized message

- **WHEN** a client exceeds the documented WebSocket, HTTP body, decoded response, field, point, page, or cursor bound
- **THEN** the backend rejects the request or connection before unbounded allocation or storage work

### Requirement: Stable errors

The contract SHALL use only `invalid_request`, `invalid_state`, `permission_required`, `not_found`, `conflict`, `unavailable`, and `internal` as frontend-visible error codes.

#### Scenario: Permission required

- **WHEN** scanning requires an unresolved OS permission
- **THEN** `bluetooth.scan` fails with `permission_required`

#### Scenario: Revision conflict

- **WHEN** settings, a saved-device custom name, or a Board Profile is updated with a stale expected revision
- **THEN** the request fails with `conflict` and persisted data is unchanged

### Requirement: Authoritative application state

`state.get` SHALL return a bounded `AppState` with a monotonic revision and separate monotonic `sessionCatalogRevision`, Bluetooth and device state, active connection details when present and settings. Session summaries SHALL be listed separately via board-scoped `session.list`. Historical series, private controller UUIDs, raw VESC firmware identifiers, and diagnostic windows MUST NOT be included.

#### Scenario: Active connection snapshot

- **WHEN** the backend publishes an active connection
- **THEN** it includes `trackingMode` (`saved` or `guest`), nullable saved-device identity, connection state, detected direct or CAN route, bounded candidates during selection, a bounded issue on failure, firmware and complete bounded controller actions
- **AND** complete live-only Refloat controls appear once discovery begins
- **AND** saved mode includes any active session summary and latest successfully persisted sample, while guest mode includes only its bounded ephemeral sample when known

#### Scenario: Initial state

- **WHEN** the frontend requests `state.get` after connecting
- **THEN** it receives all bounded state needed to render the main application, including saved-board matches, tracking mode, and current Refloat control availability when active, with no session-summary or session-group collection
- **AND** discovered devices identify known saved matches and saved devices include stable opaque logical identity, resolved identity and optional local platform association

#### Scenario: Guest state

- **WHEN** a guest connection publishes a live sample
- **THEN** the authoritative snapshot may expose that bounded ephemeral sample and live-only Refloat controls for LiveView while active, but exposes no saved-device identity, active durable session, or catalog entry for it

#### Scenario: Catalog revision is independent

- **WHEN** a persisted saved-mode telemetry sample or confirmed Refloat control publishes a newer complete state snapshot without changing session catalog membership or summary visibility
- **THEN** the global state revision advances while `sessionCatalogRevision` remains unchanged

#### Scenario: Recreated frontend during reconnect

- **WHEN** a disposable frontend reconnects while a saved or guest board is reconnecting
- **THEN** initial authoritative state contains the current tracking mode, connection state, detected route when known, pending candidates or connection issue when applicable, the latest permitted sample when one exists, Refloat controls in a non-actionable loading state when discovery had begun, and the current session catalog revision

### Requirement: Authoritative state events

Every frontend-visible coarse state change, every successfully persisted saved-mode active-session sample, and every bounded guest live-sample update intended for LiveView SHALL increment the state revision and publish `{ event: "state.changed", data: AppState }`. The backend SHALL conflate pending state events to the newest complete snapshot rather than allowing an unbounded queue or preserving an older pending snapshot.

#### Scenario: Connection transition

- **WHEN** an active saved or guest connection changes state
- **THEN** the frontend receives a newer complete `AppState`

#### Scenario: Persisted saved live sample

- **WHEN** the native persistence gate selects a saved-mode telemetry sample and its durable append succeeds
- **THEN** the frontend receives a newer complete state containing that sample and resulting active-session aggregates
- **AND** publication follows the phase-appropriate configured persistence cadence

#### Scenario: Ephemeral guest sample

- **WHEN** a guest telemetry sample is available for live display
- **THEN** the frontend receives a bounded state update containing it without a durable session append or catalog revision change
- **AND** guest publication uses the same bounded live update cadence

#### Scenario: Skipped probe

- **WHEN** a decoded telemetry probe is not selected for saved persistence or guest live publication
- **THEN** that probe does not cause a frontend state event

#### Scenario: Event ordering

- **WHEN** multiple changes occur while an event is pending
- **THEN** the eventual event contains the newest authoritative revision and stale revisions do not replace newer frontend state

#### Scenario: Slow frontend

- **WHEN** frontend consumption is slower than native sample production
- **THEN** pending delivery converges on the newest complete snapshot without delaying durable saved-mode persistence or growing an unbounded queue

### Requirement: Backend-owned Bluetooth operations

The backend SHALL own permission resolution, bounded scanning, saved-board matching, stable logical identity derivation, explicit saved-or-guest connection intent, BLE stream setup, connection, controller identification and selection validation, reconnect, disconnection, protocol polling, and firmware discovery. Exactly zero or one BLE device MAY be active. A connection generation SHALL retain its tracking mode for retries and lifecycle recovery.

#### Scenario: Connection entry points

- **WHEN** starting Bluetooth work
- **THEN** explicit connections originate from Home discovery results and saved-board history and configuration routes never initiate Bluetooth work
- **AND** bounded foreground auto-connect can use a matching saved-mode discovery result independently of the displayed route

#### Scenario: Bounded scan

- **WHEN** the frontend requests `bluetooth.scan`
- **THEN** the backend starts discovery, stops it within the contract bound, and publishes discovered devices with exact saved-board match information when available

#### Scenario: Competing connection

- **WHEN** a second device is requested while another device is active
- **THEN** the backend returns `invalid_state` and preserves the existing connection

#### Scenario: Known saved connection

- **WHEN** `device.connect` requests a discovered device that matches a saved board in saved mode
- **THEN** the backend accepts the saved connection and does not require a second save decision

#### Scenario: Unknown guest connection

- **WHEN** `device.connect` requests an unknown device in guest mode
- **THEN** the backend accepts the bounded connection without creating a saved-device record or reading a Board Profile as a durable write source

#### Scenario: Retry failed device

- **WHEN** `device.connect` names the same active device while its state is `failed`
- **THEN** the backend accepts a new bounded connection generation using the retained tracking mode, using the latest Board Profile only for saved mode

#### Scenario: WebView recreation

- **WHEN** the frontend WebView is destroyed and recreated
- **THEN** the native connection, tracking mode, identification, pending controller selection, and backend jobs continue where the OS permits and the new frontend recovers them through `state.get`

#### Scenario: Automatic saved connection away from Home

- **WHEN** a current discovery result matches the preferred saved board during an eligible foreground opportunity while a non-Home route is displayed
- **THEN** the backend admits one saved-mode connection through the ordinary connection and identification path without requiring a frontend connection request

### Requirement: Backend-owned durable sessions

A ready saved-mode connection SHALL automatically resume an eligible paused ride or create one provisional durable session, and all saved-mode live display, review data reads, and persistence SHALL derive from one sequenced native sample pipeline. A ready guest connection SHALL create no durable session and SHALL use a bounded in-memory live sample path.

#### Scenario: Final retention decision

- **WHEN** a saved session closes or is recovered without eligible continuity
- **THEN** the backend retains it if a committed sample entered `riding` and accumulated session distance reaches the current `minimumSessionDistance`
- **AND** the backend also retains the session regardless of riding or distance if it contains a committed ride marker, firmware fault, IMU timeout stop or fatal error latch activation
- **AND** committed firmware fault history or IMU timeout history also qualifies, even when the fault has cleared
- **AND** otherwise the backend deletes the catalog entry and session files. Guest samples, locations, summaries and connection metadata never qualify a ride for retention

#### Scenario: Ready saved board

- **WHEN** a supported saved-mode board becomes ready
- **THEN** the backend resumes an eligible paused ride or starts a provisional durable session without a frontend logging command

#### Scenario: Ready guest board

- **WHEN** a supported guest-mode board becomes ready
- **THEN** the backend starts live telemetry without creating a session, saved-device record, catalog row, or durable ride log

#### Scenario: Ordinary short or idle session

- **WHEN** a session without a qualifying marker or fault event closes below the minimum distance or with only idle samples
- **THEN** it is discarded even if idle telemetry accumulated distance

#### Scenario: Live sample ordering

- **WHEN** a saved-mode telemetry sample is selected for persistence
- **THEN** only a successful append allows the state revision to expose that same sample as the latest reading and update the session summary

#### Scenario: Guest sample ordering

- **WHEN** a guest telemetry sample is selected for live publication
- **THEN** the state update exposes only the bounded ephemeral sample and no durable append, location write, catalog revision, or session summary is produced

#### Scenario: Unexpected disconnect

- **WHEN** a saved or guest BLE connection ends unexpectedly
- **THEN** saved mode retains the last persisted live sample while reconnecting and closes or recovers the session deterministically, while guest mode retains only bounded in-memory live state and reconnects without creating history

#### Scenario: Active connection removed

- **WHEN** the backend removes or replaces the active connection
- **THEN** its retained live sample, tracking mode, and active-session association are cleared; no guest state is promoted to saved history

### Requirement: Current frontend product operations

The contract SHALL support revision-checked saved-device custom-name updates, persisted settings including nullable `historyGapThresholdSeconds`, local versioned Board Profiles, bounded cursor-paginated standalone session summaries, small session metadata retrieval, authenticated bounded historical-data queries, native export presentation, irreversible ride pruning, and deletion with platform-neutral semantics. Session groups, automatic linking, linked rides and group mutations SHALL be absent.

#### Scenario: Published historical fields

- **WHEN** the frontend requests historical data
- **THEN** `session.get` SHALL return the requested summary, ordered available numeric-field descriptors, event count, recorded/stored sample counts, prune metadata, and one published snapshot containing history revision, committed sample sequence, committed event sequence, and committed elapsed boundary, but SHALL NOT contain historical numeric points or transition collections. Clients SHALL use the [session-data endpoint](#requirement-authenticated-loopback-transport) to query history at that snapshot.
- **AND** available numeric-field descriptors SHALL include only fields with at least one non-null saved value at or before the returned committed sample sequence. Zero SHALL count as a recorded value. Availability SHALL describe the whole published session independently of map or time filters, and SHALL NOT be inferred from firmware version or current settings. See [chart availability](../session-telemetry-review/spec.md#scenario-missing-or-unavailable-field) for presentation.

#### Scenario: Firmware does not publish a metric

- **WHEN** a session contains no saved ATR acceleration difference or ATR speed boost values
- **THEN** session metadata omits those descriptors

#### Scenario: Recorded zero and filtered range

- **WHEN** a field has a saved zero value within the published boundary but no readings in the selected map or time range
- **THEN** metadata retains the descriptor and the filtered response contains no readings for that field

#### Scenario: Saved board rename

- **WHEN** the frontend supplies a valid custom display name or clears the override at the current saved-device revision
- **THEN** the backend persists it and returns saved-device state with a newer revision and newly resolved display name

#### Scenario: Session review metadata

- **WHEN** the frontend requests `session.get`
- **THEN** the backend returns bounded metadata and one published snapshot in a message no larger than 65,536 UTF-8 bytes without embedding historical series or events

#### Scenario: Session catalog page

- **WHEN** the frontend requests a valid standalone session-list page with a bounded limit and optional cursor
- **THEN** the backend returns summaries ordered by `startedAt` descending with `sessionId` descending tie-breaking, plus an opaque continuation cursor when more rows remain

#### Scenario: Grouping is absent

- **WHEN** the frontend requests state, settings, or supported control methods
- **THEN** no session-group collection, automatic-linking option, linked-ride operation, or group persistence result is exposed

#### Scenario: Historical data review

- **WHEN** the frontend submits a valid authenticated session-data query for the returned snapshot
- **THEN** the backend returns bounded committed history with the platform-neutral names, units, nullability and ordering defined for that kind

#### Scenario: Configure history gaps

- **WHEN** the frontend persists a valid history-gap threshold in seconds or clears it to null
- **THEN** complete application state reports that value and subsequent series requests use the configured threshold or the defined derived default without platform branching
- **AND** numeric thresholds SHALL be finite and from 0.1 through 3,600 seconds. Null or absence SHALL select the derived default

#### Scenario: Diagnostic review

- **WHEN** the frontend submits a samples request for an exact bounded window around a valid elapsed time
- **THEN** the session-data endpoint returns exact pageable retained source samples without creating a separate logging or WebSocket method, equal to the original lossless stream only when the ride has not been pruned

#### Scenario: Native export

- **WHEN** the frontend requests a supported session export
- **THEN** the backend creates the export and invokes the host platform save or share presentation without frontend platform branching, disclosing any pruning policy and recorded-versus-stored counts

#### Scenario: Confirm session deletion

- **WHEN** the backend accepts `session.delete` for a completed session
- **THEN** deletion is final. The next session list, board summary and session storage total exclude it immediately, and new reads and exports cannot open it
- **AND** repeated deletion is harmless. Existing readers and exports may finish. Physical space can be released later, without exposing a cancellation operation

#### Scenario: Cleanup after committed deletion

- **WHEN** file or catalog cleanup fails after a session or its board has been removed
- **THEN** deletion remains successful, the backend records a diagnostic and retries pending cleanup with bounded frequency, including recovery after restart

#### Scenario: Cancel pending deletion

- **WHEN** a client attempts to cancel an accepted deletion while an export finishes
- **THEN** the request fails with `invalid_request` and the session remains deleted

### Requirement: Supported current storage schema

The shared service SHALL use canonical SQLite schemas, WAL recovery and integrity handling while preserving baseline 100 and subsequent supported data. Incompatible supported transitions require incremented storage markers and explicit crash-safe tested upgrades. Only recognised pre-baseline markers and validated owned layouts permit bounded restartable development reset; unsupported or damaged storage fails without deletion.

#### Scenario: Persist complete session evidence

- **WHEN** the service commits telemetry or updates session history
- **THEN** it retains dedicated nullable stable numeric columns, bounded negotiated extension JSON and write-time field presence, ordered source-linked transition rows, elapsed indexes, incremental auto-vacuum, session-captured riding/idle intervals and history/prune metadata
- **AND** one atomic authoritative marker records sample/event boundaries, recorded/stored counts, history revision, elapsed coverage and the bounded riding/distance/maximum/source-sequence/last-value projection needed for catalog recovery; the catalog retains bounded prune-job progress
- **AND** denormalized catalog metadata is reconciled from that marker before an interrupted or dirty session is published or appended again

#### Scenario: Storage admission

- **WHEN** existing storage is opened
- **THEN** baseline and subsequent supported data are preserved; unknown/newer/malformed markers, missing markers on nonempty roots, corruption and operational failures preserve files and fail actionably
- **AND** any recognized pre-baseline reset is limited to validated owned development files, excludes exports and never introduces legacy readers, backfill or identity aliases solely to recover development data

#### Scenario: Interrupted session recovery

- **WHEN** the backend starts with an interrupted active session whose session marker is newer than its catalog row
- **THEN** it performs bounded integrity recovery, reconciles published boundaries and counts from the session database, and only then exposes the recovered result

#### Scenario: Catalog update fails after session commit

- **WHEN** a session transaction commits but its denormalized catalog update fails in the running process
- **THEN** the backend marks that session dirty, publishes no newer boundary, and reconciles from the marker before accepting another append or metadata read

#### Scenario: Late extension field

- **WHEN** a valid extension field first appears after the first 2,000 committed samples
- **THEN** snapshot metadata includes it through write-time field presence without scanning or sampling the ride

### Requirement: Complete persisted settings shape

`Settings` SHALL contain `revision`, `idleProbeIntervalMs`, `idlePersistIntervalMs`, `ridingPersistIntervalMs`, `postRideTailMs`, `reconnectDurationMs`, `minimumSessionDistance`, `themePreference`, and `unitPreferences`. `minimumSessionDistance` SHALL use meters and default to `100`. `themePreference` SHALL be `system`, `light`, or `dark`. `automaticSessionLinkingEnabled`, `sessionLinkWindowMs`, and `rawPacketCaptureEnabled` MUST NOT appear in the contract or stored settings.

#### Scenario: Default settings

- **WHEN** a backend creates current default settings
- **THEN** it returns the existing timing defaults with `minimumSessionDistance` equal to `100`, `themePreference` equal to `system`, all unit preferences equal to `metric`, and no linking or raw-packet fields

#### Scenario: Settings round trip

- **WHEN** the frontend updates a valid appearance, units, timing, or distance field at the current revision
- **THEN** every supported backend persists and returns the same complete settings shape at a newer revision

#### Scenario: Removed linking option

- **WHEN** a settings patch contains `automaticSessionLinkingEnabled` or `sessionLinkWindowMs`
- **THEN** every supported backend rejects the patch and leaves persisted settings unchanged

#### Scenario: Unknown settings field

- **WHEN** a settings patch contains `rawPacketCaptureEnabled` or another field outside the complete shape
- **THEN** every supported backend rejects the patch and leaves persisted settings unchanged

### Requirement: Complete unit preferences

`unitPreferences` SHALL contain exactly `speed`, `distance`, `elevation`, and `temperature`, each set to `metric` or `imperial`. New settings SHALL default to metric for all four. A patch containing this field SHALL provide all four choices.

#### Scenario: Preserve prior settings

- **WHEN** the backend reads supported stored or backed-up settings with the previous global unit preference
- **THEN** every measurement initially inherits that preference and authoritative state exposes the complete new shape

#### Scenario: Mixed unit settings round trip

- **WHEN** a current-revision patch supplies four valid unit choices
- **THEN** all four choices are persisted and exposed in authoritative snapshots across reopen or backup round trips

#### Scenario: Invalid unit update

- **WHEN** a patch uses the former global field or submits a missing, unknown or invalid unit choice
- **THEN** the backend rejects the entire patch and leaves settings unchanged

### Requirement: Saved Remote tilt direction

The complete settings object SHALL include the boolean `remoteTiltDirectionReversed`. The value SHALL default to false when absent from existing settings and SHALL use revision-checked settings updates.

#### Scenario: Save slider direction

- **WHEN** the client submits a valid slider direction preference with the current settings revision
- **THEN** the backend persists the choice and publishes it in the complete settings snapshot

### Requirement: Remote tilt request validation

The authenticated `refloat.remoteTilt.input` operation SHALL require a lowercase UUID gesture identifier. Begin and update SHALL accept an integer UART input from -100 through 100, with positive input representing nose down under standard board configuration. End SHALL carry only the phase and gesture identifier. The backend SHALL reject malformed requests with `invalid_request` and valid requests on unsupported links with `invalid_state`.

#### Scenario: Request on an unsupported setup

- **WHEN** the client submits a valid tilt request on a link without verified stock UART tilt eligibility
- **THEN** the backend returns `invalid_state` without enqueueing a write

### Requirement: Explicit live sample shape

The contract SHALL define one bounded latest live sample with sequence, elapsed time, ride state, board state, footpad state, pack voltage, duty cycle, controller temperature, motor temperature, motor current, battery current, eRPM, and speed. Every field SHALL have fixed platform-neutral semantics and the contract MUST NOT expose an unbounded or catch-all live field map.

#### Scenario: Complete supported telemetry

- **WHEN** either native backend serializes a successfully persisted telemetry sample
- **THEN** it supplies the same complete named live sample shape with unavailable nullable readings represented as null

#### Scenario: New telemetry

- **WHEN** support for another live telemetry field is introduced
- **THEN** the TypeScript contract, both native backends, persistence where applicable, conformance, and frontend placement change together

### Requirement: Consistent saved-board identity

Saved-device state SHALL distinguish a nullable custom display-name override, advertised Bluetooth name, optional local platform Bluetooth identifier, stable opaque logical board identity (`deviceHistoryId`), resolved display name, and mutation revision. `savedDeviceId` identifies a local record. `deviceHistoryId` SHALL remain stable across archives and associate imported sessions with their board.

#### Scenario: Local and logical identity

- **WHEN** creating a local board identity
- **THEN** native code derives `deviceHistoryId` from meaningful local VESC endpoint firmware identity using a versioned deterministic one-way digest, otherwise using an opaque random value without claiming automatic cross-installation matching
- **AND** the platform identifier matches VESC Tool semantics using the CoreBluetooth peripheral UUID on Apple and Bluetooth address on Android without frontend platform branching

#### Scenario: Custom board name

- **WHEN** a saved board has a non-empty custom name
- **THEN** saved-board and active-connection state use that value as the resolved display name

#### Scenario: Advertised-name fallback

- **WHEN** no custom name exists and the board has a non-empty advertised Bluetooth name
- **THEN** that advertised name is the resolved display name

#### Scenario: Platform-identifier fallback

- **WHEN** neither custom nor advertised name exists and a local platform identifier is present
- **THEN** the opaque local platform identifier is the resolved display name

#### Scenario: Stable-identity fallback

- **WHEN** an imported board has no custom name, advertised name, or local platform identifier
- **THEN** its bounded stable logical identity is the resolved display name and the board remains configurable

#### Scenario: Rediscovery after rename

- **WHEN** a custom-named saved board is rediscovered with an updated advertised name
- **THEN** the backend refreshes advertised identity without replacing the custom-name override

#### Scenario: Archive identity merge

- **WHEN** a session archive is imported with a `deviceHistoryId` already present locally
- **THEN** the backend reuses that saved board and attaches imported sessions to it without creating a duplicate

#### Scenario: Identifier disclosure boundary

- **WHEN** board state is rendered or ordinary diagnostics and exports are produced
- **THEN** local platform identifiers, raw VESC firmware identifiers, and private controller-route UUIDs are absent from ordinary logs and portable archives; only the stable opaque logical identity is portable board metadata

### Requirement: Controller connection state shape

`DeviceState` SHALL include `identifying` and `selecting_controller`. `ActiveConnection` SHALL contain `controllerConnection`, which is null before a route is verified in the current generation or is exactly `{ kind: "direct" }` or `{ kind: "can", canId }`; a `controllerCandidates` array bounded to 16; and nullable `connectionIssue`. A ready connection MUST have a non-null route, supported controller and Refloat identity, an established telemetry plan, an empty candidate array, and no issue.

#### Scenario: Direct route becomes ready

- **WHEN** identification completes for a supported direct controller
- **THEN** authoritative state reports `ready`, `{ kind: "direct" }`, complete firmware identity, and no candidates

#### Scenario: CAN route becomes ready

- **WHEN** identification completes for supported controller CAN ID `42`
- **THEN** authoritative state reports `ready`, `{ kind: "can", canId: 42 }`, complete firmware identity, and no candidates

#### Scenario: Identification is incomplete

- **WHEN** the BLE link exists but controller route or compatibility negotiation is incomplete
- **THEN** state is not `ready` and no durable session or telemetry polling starts

#### Scenario: New reconnect generation

- **WHEN** reconnect begins after a verified route
- **THEN** the public route, candidates, and issue are cleared until that generation verifies or fails them while the latest persisted sample remains retained

### Requirement: Controller candidate and selection contract

Each controller candidate SHALL contain a CAN ID, bounded nullable display-safe hardware/model name and firmware name, VESC version, and `vescSupported`. Candidates SHALL be sorted by CAN ID and MUST NOT be truncated when more than 16 motor controllers exist. `device.selectController` SHALL accept the active `deviceId` and a candidate `canId` and return the standard accepted result for a valid current supported selection.

#### Scenario: Current candidate selected

- **WHEN** `device.selectController` names the active device and one of its current candidates
- **THEN** the backend accepts exactly one selection and publishes newer authoritative state as negotiation resumes

#### Scenario: Selection in the wrong state

- **WHEN** a well-formed request targets a different device, an unsupported or non-candidate ID, a stale selection, or a connection not awaiting selection
- **THEN** the backend returns `invalid_state` and leaves state and persistence unchanged

#### Scenario: Malformed selection

- **WHEN** the request omits required fields or supplies an invalid CAN ID
- **THEN** the backend returns `invalid_request` and leaves state and persistence unchanged

#### Scenario: Selection merges current profile

- **WHEN** another Board Profile field changed after the selection candidates were published
- **THEN** a valid selection atomically merges only `preferredCanId` into the latest values and advances the profile revision once without overwriting that change

### Requirement: Optional preferred CAN ID

The versioned Board Profile SHALL accept `preferredCanId` as absent or null for automatic discovery or as an integer in the inclusive range `0` through `253`. The field SHALL be optional, clearable, revision-checked, and excluded from `missingFields` and profile completeness.

#### Scenario: Valid preference update

- **WHEN** `boardProfile.update` supplies a current revision and `preferredCanId` equal to `0`, `42`, `253`, or null
- **THEN** the backend persists the exact value at a newer revision and applies it on the next gateway connection, reconnect, or same-device retry

#### Scenario: Invalid preference update

- **WHEN** an update supplies a negative, fractional, nonnumeric, or greater-than-253 CAN ID
- **THEN** the backend returns `invalid_request` and leaves the Board Profile unchanged

#### Scenario: Selection persists preference

- **WHEN** `device.selectController` accepts a discovered CAN candidate
- **THEN** the saved board's Board Profile stores that ID and advances its revision without making the optional field required for completeness

### Requirement: Stable connection issue shape

`ActiveConnection.connectionIssue` SHALL be null unless unresolved asynchronous connection work has failed. Otherwise it SHALL contain one bounded message and exactly one of `transport_setup_failed`, `identification_timeout`, `no_controller_found`, `too_many_can_devices`, `too_many_controllers`, `preferred_controller_unavailable`, `controller_changed`, `unsupported_controller`, or `unsupported_refloat`. The failed active connection SHALL remain recoverable through retry or disconnect.

#### Scenario: Asynchronous configured-route failure

- **WHEN** an accepted connection later cannot validate its preferred CAN controller
- **THEN** authoritative state becomes `failed` with `preferred_controller_unavailable`, `unsupported_controller`, or `controller_changed` rather than relying on a past request response

#### Scenario: Retry starts

- **WHEN** the frontend retries the same failed device
- **THEN** the backend clears the prior issue before publishing the new connection generation

### Requirement: Detailed live telemetry contract

`LiveSample` SHALL expose one stable typed nullable shape for the detailed telemetry catalog across the mock, Apple, and Android backends. `packageState` and the stable `footpadState` enum SHALL replace numeric `boardState` and footpad codes, which may appear only in bounded diagnostics. `LiveSample` SHALL NOT expose a derived torque value. Its current-utilisation values SHALL use the authoritative shared live load projection.

#### Scenario: Complete state snapshot

- **WHEN** detailed telemetry is available for the active connection
- **THEN** `state.get` and the next `state.changed` contain the same latest committed typed values, nulls for unavailable fields, and bounded extensions
- **AND** alongside core values the sample represents motion and IMU data, rider inputs, requested and filtered controls, ATR and tilt contributions, package state and mode, stop and setpoint-adjustment state, wheelslip, darkride, charging, alert reason, field-weakening current, accumulated values, battery level, active firmware fault, nullable ISO-8601 `slowObservedAt` and a bounded extension map

#### Scenario: Cross-platform shape

- **WHEN** Apple and Android decode semantically equivalent responses
- **THEN** their authenticated JSON uses the same field names, enum values, units, nullability, and bounds

### Requirement: Stable detailed telemetry catalog

The typed catalog SHALL use stable names and units for every field. Speed uses km/h, angles degrees, current amperes, voltage volts, temperature degrees Celsius, distance metres, energy watt-hours and charge amp-hours. Duty, battery level, ATR speed boost and remote input use decimal ratios. ATR acceleration difference uses electrical RPM/second.

#### Scenario: Catalog field names

- **WHEN** enumerating the stable typed catalog
- **THEN** it includes motion fields `speedKph`, `erpm`, `pitchDeg`, `balancePitchDeg`, and `rollDeg`
- **AND** it includes electrical fields `motorCurrentA`, `directionalMotorCurrentA`, `filteredMotorCurrentA`, `batteryCurrentA`, `requestedBalanceCurrentA`, `boosterCurrentA`, `fieldWeakeningCurrentA`, `dutyCycle`, `packVoltageV`, `controllerTempC`, and `motorTempC`
- **AND** it includes rider-input fields `footpadState`, `footpadAdc1V`, `footpadAdc2V`, and `remoteInput`
- **AND** it includes control fields `setpointDeg`, `atrSetpointDeg`, `brakeTiltSetpointDeg`, `torqueTiltSetpointDeg`, `turnTiltSetpointDeg`, `remoteSetpointDeg`, `atrAccelerationDifferenceErpmPerSecond`, and `atrSpeedBoost`
- **AND** it includes state fields `packageState`, `packageMode`, `stopCondition`, `setpointAdjustment`, `wheelslip`, `darkride`, `charging`, `alertReason`, and `firmwareFault`
- **AND** it includes accumulated/charging fields `distanceM`, `odometerM`, `ampHoursDrawnAh`, `ampHoursChargedAh`, `wattHoursDrawnWh`, `wattHoursChargedWh`, `batteryLevel`, `chargingCurrentA`, and `chargingVoltageV`.

#### Scenario: Catalog serialization

- **WHEN** every catalog field is populated with a finite protocol-valid value
- **THEN** the mock, Apple, and Android serialize the exact stable names and units without aliases or platform-only fields

### Requirement: Stable detailed telemetry enums and units

Public detailed state values SHALL use bounded stable string enums with an `unknown` representation where forward compatibility requires it. Alert reasons and firmware faults SHALL use the source-fixture allowlists plus `unknown`. Numeric values SHALL use the catalog units consistently in live samples, session series, diagnostics, and exports.

#### Scenario: Known discrete states

- **WHEN** serializing a known state
- **THEN** `packageState` covers `disabled`, `startup`, `ready`, and `running`
- **AND** `packageMode` covers `normal`, `handTest`, and `flywheel`
- **AND** `footpadState` covers `none`, `left`, `right`, and `both`
- **AND** `stopCondition` covers `none`, `pitch`, `roll`, `switchHalf`, `switchFull`, `reverseStop`, and `quickStop`
- **AND** `setpointAdjustment` covers `none`, `centering`, `reverseStop`, `speed`, `duty`, `error`, `highVoltage`, `lowVoltage`, and `temperature`.

#### Scenario: Unknown future state

- **WHEN** a valid response contains an unrecognized package state, mode, stop condition, setpoint adjustment, or alert reason
- **THEN** the contract reports `unknown` for that semantic value without rejecting otherwise valid bounded telemetry

#### Scenario: Angular and electrical units

- **WHEN** pitch, setpoints, currents, voltage, energy, distance, and field-weakening data are serialized
- **THEN** every consumer observes the contract-defined degrees, amperes, volts, watt-hours, amp-hours, and metres without platform-specific conversion

### Requirement: Live and historical telemetry symmetry

Every typed detailed numeric field accepted into a durable session SHALL be retrievable through session-data series and samples under the same stable name and unit used by the live sample. `session.get` SHALL contain metadata only. Series reduction MUST NOT average values, fabricate device history from before Float View observed the controller, or join across an unavailable or time-gap boundary.

#### Scenario: Export fidelity

- **WHEN** exporting a durable session
- **THEN** before pruning the export includes the same semantic fields and bounded extensions losslessly
- **AND** after pruning it includes every retained real source row, unchanged events and summaries and states that removed samples cannot be reconstructed

#### Scenario: Discrete event encoding

- **WHEN** an observed discrete value changes
- **THEN** only changes produce events, available in chronological range pages with committed sequence, source sample sequence, elapsed time, detailed semantic kind and stable string value
- **AND** boolean transitions use `active` and `cleared`, and clearing a reason or fault uses `none`

#### Scenario: Review a simulated warning

- **WHEN** a duty-pushback sample is persisted and the session is later opened
- **THEN** historical series, exact samples, transitions, and export identify the same duty value, setpoint-adjustment state, and alert reason shown live

#### Scenario: Frontend recreation

- **WHEN** the WebView is recreated after detailed samples were committed
- **THEN** state, metadata, and authenticated session-data requests recover authoritative native values without depending on browser memory

#### Scenario: Review a discrete transition

- **WHEN** wheelslip becomes active and later clears during a session
- **THEN** chronological event pages contain one `wheelslip=active` event and one `wheelslip=cleared` event at their committed elapsed positions

#### Scenario: More than two thousand events

- **WHEN** a session contains transitions before and after its first 2,000 events
- **THEN** keyset pagination makes every committed transition reachable while no response contains an unbounded event collection

### Requirement: One controller per telemetry session

Live telemetry, transition events, durable samples, summaries, session-associated diagnostics, and recording exports SHALL belong to exactly one selected direct-or-CAN controller route at a time. Selecting or validating a different controller SHALL end the existing session and clear route-scoped telemetry before values from the new controller are accepted.

#### Scenario: Selected controller changes

- **WHEN** the active selection changes from a direct controller to a CAN-routed controller
- **THEN** the prior session ends before the first new-controller sample and no session metadata/data or recording export combines values from both controllers

#### Scenario: Incident spans replacement connection

- **WHEN** an app-wide incident includes a failed controller attempt and a subsequent connection to another controller
- **THEN** app-wide reports distinguish process runs, connection generations and report-local controller aliases without changing single-controller recording ownership, and SHALL NOT merge observations from different controllers into one operation or sample stream

### Requirement: Bounded telemetry serialization

Live samples, extensions, metadata, list pages and cursors, session-data queries and results, prune previews and jobs, and exports SHALL have explicit bounds. Authenticated WebSocket messages SHALL remain at most 65,536 bytes. Sequences, revisions, counts, and elapsed values SHALL be non-negative JavaScript-safe integers. Private controller UUIDs, launch tokens, and full unrequested telemetry MUST NOT appear in state, history, extensions, errors, or default logs.

#### Scenario: Extension limits

- **WHEN** serializing negotiated fields
- **THEN** names fit in 64 UTF-8 bytes each, maps contain at most 32 finite values and extension JSON fits in 16,384 UTF-8 bytes

#### Scenario: Session-data limits

- **WHEN** admitting a session-data request or returning a successful response
- **THEN** request bodies fit in 16,384 UTF-8 bytes and decoded successes fit in 4,194,304 bytes
- **AND** series and sample requests select 1–16 unique fields and series have 1–1,024 buckets and at most 65,536 observations in total
- **AND** sample pages contain at most 2,000 rows and event pages at most 500

#### Scenario: Catalog and prune limits

- **WHEN** listing sessions or requesting pruning
- **THEN** requested page sizes range from 1 to 100 and opaque list cursors fit in 1,024 UTF-8 bytes
- **AND** prune resolution is a whole 1–300 seconds and complete state exposes at most one bounded prune operation without a collection of ride identifiers

#### Scenario: Oversized extension data

- **WHEN** native telemetry contains extension data beyond the field-count, name, finite-value, or encoded-byte bound
- **THEN** the backend applies the specified deterministic rejection or omission rule and emits valid bounded contract state

#### Scenario: Composed series bound

- **WHEN** a requested field and bucket combination could exceed 65,536 observations or 4,194,304 decoded bytes
- **THEN** the backend rejects it before scanning or allocating a response even when each individual field and bucket value is otherwise valid

#### Scenario: Privacy inspection

- **WHEN** live state, metadata, session-data responses, ride exports, errors and ordinary logs are inspected
- **THEN** no private learned or simulated controller UUID or launch token is present

### Requirement: Bounded pageable standalone session catalog

The WebSocket control contract SHALL expose `session.list` for board-scoped session summaries outside complete `state.changed` snapshots. The list SHALL contain no grouping metadata or linked-session state. The backend SHALL NOT provide or call an unfiltered list operation. Guest connections SHALL never create rows returned by this operation.

#### Scenario: List request and response

- **WHEN** listing a saved board's sessions with a page size of 1–100 and an optional opaque cursor
- **THEN** summaries sort by `startedAt` descending then `sessionId` descending
- **AND** the result includes at most the requested count, the observed catalog revision and a bounded continuation cursor or null

#### Scenario: First board-filtered page

- **WHEN** the frontend requests a valid page with a saved-device identifier
- **THEN** the backend returns only that board's newest standalone session summaries in deterministic order and no more than the requested count

#### Scenario: Missing board filter

- **WHEN** the frontend requests `session.list` without a saved-device identifier
- **THEN** the backend returns `invalid_request` and does not execute an unfiltered catalog query

#### Scenario: Continue beyond the page bound

- **WHEN** more sessions exist for the selected board after the first page
- **THEN** the result supplies a cursor and later pages reach every remaining summary for that board without offset scanning or duplication
- **AND** the versioned cursor binds the board, query shape, catalog revision and last `(startedAt, sessionId)` key

#### Scenario: Cursor filter conflict

- **WHEN** a board-filtered cursor is reused with another board filter, query shape, or catalog revision
- **THEN** the backend rejects it with the same bounded conflict or invalid-request semantics and returns no mixed page
- **AND** malformed cursor context also fails with bounded conflict or invalid-request semantics

#### Scenario: Guest isolation

- **WHEN** a guest connection starts and ends after producing live samples
- **THEN** `session.list` returns no guest session and the catalog revision is unchanged by those samples

### Requirement: Bounded compressed session-data protocol

For every [mandatory query kind](#requirement-complete-mandatory-contract), the hand-written `SessionDataRequest` and `SessionDataResult` unions SHALL define the JSON shapes discriminated by `kind`. Each request SHALL identify one session, a [published snapshot](#requirement-stable-published-session-snapshots) including history revision, a bounded inclusive elapsed range and only the parameters applicable to its kind.

#### Scenario: Successful session-data response

- **WHEN** a query succeeds
- **THEN** the response SHALL echo the kind, session ID, complete snapshot including history revision, range and any applicable gap policy
- **AND** the result respects the [session-data limits](#scenario-session-data-limits) and bounds for its kind
- **AND** parallel arrays describing the same rows have equal lengths
- **AND** the frontend counts decoded bytes before parsing, then validates the result against the request and rejects malformed, mismatched, excessive, unsupported or unrequested data

#### Scenario: Compressed response

- **WHEN** a session-data query succeeds and the client accepts gzip
- **THEN** the backend returns gzip-compressed JSON with `Content-Encoding: gzip`

#### Scenario: Oversized decoded stream

- **WHEN** a response stream exceeds the [decoded byte limit](#scenario-session-data-limits)
- **THEN** the frontend aborts and reports a bounded invalid-backend response without parsing or retaining the complete body

#### Scenario: Client cancellation

- **WHEN** the frontend aborts a superseded session-data request
- **THEN** the backend requests native interruption, eventually releases all work and leases, and remains responsive to durable persistence and a later valid request without relying on a correctness timeout

### Requirement: Resolution-aware historical series

A `series` query SHALL select one published sample boundary and history revision, inclusive elapsed range, ordered unique field list, target bucket count, and the nullable persisted history-gap threshold captured by the frontend. Bucket arithmetic SHALL assign each endpoint deterministically without overflow. Returned segments SHALL join selected observations only within one unchanged generation.

#### Scenario: Per-field reduction

- **WHEN** scanning samples in `(elapsedMs, sequence)` order
- **THEN** each non-empty bucket returns the first, minimum, maximum and last non-null observations per field in source order, deduplicated to at most four
- **AND** a missing or null raw observation advances that field's continuity generation

#### Scenario: Four-hour overview

- **WHEN** a 150,000-sample session is queried across its full elapsed range for a 400-pixel chart
- **THEN** each requested field returns at most 1,600 ordered observations regardless of raw sample count

#### Scenario: Narrow spike and voltage sag

- **WHEN** a bucket contains a short positive spike and a short lower value between its first and last observations
- **THEN** both extrema retain their original elapsed time and sequence position rather than being replaced by an average

#### Scenario: Alternating missing observations

- **WHEN** valid and null values alternate repeatedly within one bucket
- **THEN** the response remains within four selected observations and no returned segment instructs the chart to bridge a raw null run

#### Scenario: Configured recording gap

- **WHEN** adjacent non-null rows are farther apart than the configured threshold in seconds
- **THEN** every requested field starts a new continuity segment at the later row

#### Scenario: Derived recording gap

- **WHEN** no threshold is configured and a gap is compared for a lossless or pruned ride phase
- **THEN** the threshold is `max(1 second, 3 × session-captured expected persistence interval for the preceding ride phase, 3 × retained history resolution)`, with zero retained resolution for unpruned history
- **AND** exceeding this threshold advances continuity for every field

#### Scenario: Field minimization

- **WHEN** a query requests two fields from a session containing the complete stable catalog and extensions
- **THEN** storage reads only those fields, ordering and snapshot columns and the phase needed to derive gaps internally
- **AND** the response omits phase unless requested and contains no unrequested telemetry

#### Scenario: Cumulative session energy

- **WHEN** a series request supplies `energyIntervals` as inclusive start, end and bucket count triples with one or both recorded watt-hour counters in drawn then recovered order
- **THEN** the service derives [session totals](../session-telemetry-review/spec.md#requirement-session-energy-chart) before reduction and includes net energy when both counters are present
- **AND** it returns at most one reset marker per bucket in `energyResets`, breaks lines between intervals and leaves ordinary series and exact sample queries unchanged
- **AND** it rejects unordered, overlapping or out-of-range intervals, more than 128 intervals, or interval bucket counts that are zero or do not sum to the requested bucket budget

#### Scenario: Reuse validated history

- **WHEN** a reader reuses integrity checks or cumulative readings
- **THEN** reuse is bounded to unchanged source data, and derived values respect the requested published boundary
- **AND** a replaced or modified database or write-ahead log requires fresh validation before reuse, and invalid readings never authorize a write or reset

### Requirement: Exact samples and pageable transition events

A `samples` window query SHALL return chronological exact retained source rows for requested fields in keyset pages of at most 2,000 with explicit continuation state. An `events` query SHALL return chronological committed transitions for an elapsed range in keyset pages of at most 500.

#### Scenario: Continuation keys

- **WHEN** paging samples or events
- **THEN** opaque bounded versioned cursors bind session, history revision, snapshot, range and last `(elapsedMs, sequence)` key so all results remain reachable without duplication or cross-request replay

#### Scenario: Dense diagnostic window

- **WHEN** a valid retained-source range contains more than 2,000 committed rows
- **THEN** the first page reports continuation and subsequent cursors reach the remaining rows without silently truncating or loading the complete range

#### Scenario: Invalid cursor replay

- **WHEN** a sample or event cursor is reused with another session, snapshot, or elapsed range
- **THEN** the backend rejects it with bounded `invalid_request` semantics before returning data

#### Scenario: Automatic gaps in exact samples

- **WHEN** a client reads a window of exact samples
- **THEN** each row's `automaticGapAfter` flag SHALL indicate whether the next retained row in that window exceeds the [derived recording gap](#scenario-derived-recording-gap), even across a page boundary
- **AND** the final row of the window SHALL report false, independently of the configured threshold

### Requirement: Irreversible bounded ride pruning

The backend SHALL support cancellable preview and execution for one completed ride or a [frozen batch](#requirement-batch-pruning-eligibility-and-savings). Only one maintenance job SHALL run at once. Both phases SHALL process rides sequentially. Preview SHALL respect the historical reader limit and return bounded aggregate counts. Execution SHALL commit each ride atomically. Cancellation after commit SHALL reconcile and count that ride before stopping.

#### Scenario: Retain representative source rows

- **WHEN** a ride is pruned
- **THEN** pruning SHALL use elapsed-zero-aligned whole-second buckets and retain only real source rows: session endpoints, the first non-null source for each recorded numeric field, both sides of observed riding-phase boundaries, event source samples, deterministic summary-maximum source samples, and at most eight additional rows per bucket selected as bucket endpoints then by deterministic maximum coverage of ordered per-field minimum/maximum roles. Equal summary maxima SHALL protect the earliest `(elapsedMs, sequence)` source. Selection SHALL stream with memory bounded by field count and one bucket and SHALL use bounded-lifecycle file-backed SQLite staging proportional to retained sequences rather than raw history. It SHALL never prune an active or deleting ride. Removing samples SHALL preserve recorded count, available-field metadata, summaries, transitions and elapsed coverage, update stored count and policy, and increment history revision once.

#### Scenario: Preview one ride

- **WHEN** a valid completed ride and 1-through-300-second target resolution are previewed
- **THEN** the backend returns a cancellable read-only estimate of retained rows and approximate reclaimable bytes without changing history revision or storage

#### Scenario: Prune one ride

- **WHEN** pruning removes samples from a completed ride
- **THEN** only deterministically retained source rows remain, protected evidence and original summaries/events remain reachable, stored count decreases, and all older snapshots conflict with the newer history revision

#### Scenario: A queued recording is removed

- **WHEN** a queued single-ride preview or prune loses its target through session deletion or board removal
- **THEN** the operation is cancelled and later jobs can proceed. Restoring the same recording ID cannot authorize that operation, even after restart

#### Scenario: Batch cancellation

- **WHEN** the user cancels an all-rides prune after some rides commit and while another ride is being processed
- **THEN** completed rides remain pruned, the current ride rolls back unless already committed, later rides remain unchanged, and bounded application state reports the terminal progress

#### Scenario: Cancellation after a terminal result

- **WHEN** `session.prune.cancel` names the current completed, cancelled or failed operation
- **THEN** the backend returns its existing state and outcome unchanged, including any pending cleanup

#### Scenario: Re-prune a ride

- **WHEN** a single-ride request repeats the stored resolution
- **THEN** preview reports `skipped` with `already_at_or_below_target` and zero estimated savings. Execution succeeds with one unchanged ride and zero pruned rides. Both preserve samples, pruning metadata and history revision
- **AND** [pending space recovery](#requirement-prune-completion-and-deferred-space-recovery) may continue without removing more samples
- **WHEN** a single-ride request changes the resolution
- **THEN** the backend rejects it unless the target is a strictly coarser aligned integer multiple of the stored resolution

#### Scenario: Pruned export

- **WHEN** a pruned ride is exported or exact samples are queried
- **THEN** only retained exact source rows are returned and pruning policy plus recorded-versus-stored counts disclose that the original lossless stream is unavailable

### Requirement: Stable published session snapshots

The per-session database SHALL durably identify the history revision, latest committed sample sequence, event sequence, recorded/stored sample counts, event count, and elapsed boundary. `session.get` SHALL expose only a boundary that has also converged into the catalog and authoritative application state. Native persistence SHALL remain authoritative while the frontend is absent.

#### Scenario: Boundary validation

- **WHEN** a client supplies a session-data boundary
- **THEN** older published active boundaries in the same revision remain queryable and exclude later rows by sequence
- **AND** future, stale-revision or impossible boundaries fail without mixing snapshots

#### Scenario: Query while persistence continues

- **WHEN** an active session commits additional samples while the frontend queries an earlier published boundary
- **THEN** every result is internally consistent through that earlier boundary and logging continues without waiting for the historical scan

#### Scenario: Crash between databases

- **WHEN** the session database commits a newer marker but the process stops before the catalog update
- **THEN** startup reconciles the catalog from that marker before publishing recovered metadata

#### Scenario: Refresh growing history

- **WHEN** a later metadata request reports a newer published boundary
- **THEN** the same data protocol can query the expanded active history without changing request or rendering semantics

#### Scenario: Refresh pruned history

- **WHEN** metadata reports a newer history revision after pruning
- **THEN** prior cursors and snapshots conflict and refreshed requests observe one internally consistent retained source history

### Requirement: Bounded historical riding clock

The authenticated `rideTime` query SHALL cover zero through the published snapshot's committed elapsed time. The response SHALL echo the request identity, range and snapshot and return sorted, disjoint `intervals` as elapsed-millisecond pairs. Only consecutive retained riding observations without a recording boundary SHALL advance the clock. Oversized reads SHALL fail without returning a partial clock.

#### Scenario: Riding observations and gaps

- **WHEN** riding observations are separated by idle samples or a recorded reconnection
- **THEN** the response includes intervals of observed riding on each side without including the stop or reconnection gap

#### Scenario: Published prefix

- **WHEN** a request uses a published snapshot and newer samples have arrived
- **THEN** the response excludes newer observations and respects history revision replacement

### Requirement: Snapshot ride statistics

The authenticated `rideStats` session-data query SHALL cover zero through the published elapsed boundary and echo the session, snapshot and range. It SHALL return a fixed set of nullable numbers from at most one million retained samples, respect cancellation and reject oversized or stale reads without partial results.

#### Scenario: Riding speed and power

- **WHEN** telemetry includes idle periods, recording boundaries or missing readings
- **THEN** average speed uses time-weighted absolute speed only between adjacent riding samples with both speeds and no recording boundary
- **AND** peak draw and recovery report nonnegative magnitudes of the largest positive and most negative power, computed from same-sample pack voltage and battery current

#### Scenario: Endpoints and totals

- **WHEN** a session has partial telemetry or counter resets
- **THEN** statistics use first and last available battery estimates and pack voltages, minimum pack voltage, peak controller and motor temperatures and recorded increases under the session energy chart rules
- **AND** missing measurements remain unavailable and zero readings remain distinguishable

### Requirement: Location setting and permission state

The authenticated contract SHALL include `locationRecordingEnabled` and `includeGpsLocationWhenExporting` in the complete persisted settings shape and expose bounded location authorization, status and action availability through authoritative state. Both settings SHALL default to `false`. Location status SHALL contain only capability and boundary metadata. The current route fix SHALL be separate from location status.

#### Scenario: Settings round trip

- **WHEN** the frontend updates `locationRecordingEnabled` at the current settings revision
- **THEN** the backend persists and returns the boolean at a newer revision on every supported target

#### Scenario: State status

- **WHEN** location authorization or recording eligibility changes
- **THEN** the backend publishes a newer complete state containing bounded status/action information without a location track

### Requirement: Location permission actions

The mandatory contract SHALL provide platform-neutral requests to ask for location permission and to open platform settings when the OS requires settings navigation. These methods SHALL use the existing stable error envelopes and SHALL be safe to invoke repeatedly.

#### Scenario: Request permission

- **WHEN** the frontend invokes the location permission action
- **THEN** the backend requests the next supported OS permission and returns the resulting bounded status or `permission_required`/`unavailable` error

#### Scenario: Open settings

- **WHEN** the user invokes the settings action after a non-repromptable denial
- **THEN** the native host presents the platform settings destination or returns a bounded `unavailable` error without altering board connection state

### Requirement: Published location boundary

Session metadata and the published session snapshot SHALL include bounded location availability/count and the last durable location sequence/elapsed boundary. A successful location append SHALL advance the published boundary only after the corresponding SQLite write is durable.

#### Scenario: Durable append

- **WHEN** a native location batch commits successfully
- **THEN** the next session metadata and state revision expose the new location boundary

#### Scenario: Partial write

- **WHEN** a location batch fails before commit
- **THEN** the published boundary remains at the previous durable row and a bounded internal error is reported without coordinates

### Requirement: Authenticated locations session-data method

The session-data contract SHALL add a bounded `locations` kind with cursor, limit, time-range, and published-snapshot validation semantics matching existing session-data kinds. Results SHALL return location points and explicit gaps without embedding them in `AppState` or `session.get` history payloads.

#### Scenario: Valid query

- **WHEN** the frontend sends a correctly authenticated bounded `locations` request for the current published snapshot
- **THEN** the backend returns one bounded page with a continuation cursor when applicable

#### Scenario: Invalid query

- **WHEN** the request exceeds the documented limit, names an unknown session, or uses a stale snapshot
- **THEN** the backend returns a stable bounded error and allocates no unbounded result

### Requirement: Irreversible saved-board deletion

`savedDevice.delete` SHALL return `Accepted` once the board, Board Profile and private routing metadata are durably removed and all sessions owned by its `deviceHistoryId` are hidden from new reads and exports. This irreversible operation SHALL clear any matching auto-connect selection and advance the catalog revision once. Physical cleanup SHALL follow the reader and export rules for session deletion.

#### Scenario: Repeat deletion

- **WHEN** a valid identifier names an absent board, including during pending cleanup
- **THEN** the method returns `{ accepted: true }` without further changes

#### Scenario: Delete inactive board

- **WHEN** the frontend requests `savedDevice.delete` for an inactive saved board
- **THEN** the backend commits removal atomically and returns `{ accepted: true }` without waiting for existing readers or exports

#### Scenario: Failed board removal

- **WHEN** the removal transaction fails
- **THEN** the request fails and the board, sessions and auto-connect selection remain unchanged

#### Scenario: Active board deletion is rejected

- **WHEN** `savedDevice.delete` targets a board that is connected or has a paused ride
- **THEN** the backend returns `invalid_state` and leaves the board, profile, routing metadata, and sessions unchanged

#### Scenario: Delete updates authoritative state

- **WHEN** an inactive board deletion completes
- **THEN** the next complete state and board-scoped session requests omit the deleted board and its sessions, while other boards remain available

### Requirement: Portable session archive board ownership

The existing native session archive export/import flow SHALL carry a versioned stable opaque `deviceHistoryId` and the bounded saved-board snapshot needed to reconstruct board ownership. It MUST NOT carry raw VESC firmware identifiers, Apple CoreBluetooth UUIDs, Android Bluetooth addresses, or private controller-route UUIDs. Import SHALL associate sessions by `deviceHistoryId`, creating the board first if absent. Local platform association SHALL be nullable.

#### Scenario: Cross-platform archive merge

- **WHEN** an archive is imported on another supported platform and its `deviceHistoryId` already exists
- **THEN** the sessions are attached to the existing board without requiring the source platform identifier or creating a duplicate board

#### Scenario: Cross-platform archive creates board

- **WHEN** an archive is imported and its `deviceHistoryId` does not exist locally
- **THEN** the backend creates a configurable saved-board entry with no local platform association and attaches all imported sessions to it

#### Scenario: Archive without board identity

- **WHEN** an archive has no valid stable `deviceHistoryId`
- **THEN** import fails with the bounded invalid-archive error and does not guess a board or partially insert sessions

#### Scenario: Portable identity privacy

- **WHEN** a session archive is written or read
- **THEN** the stable opaque board identity is available for association but raw hardware and platform identifiers are absent from the portable data

### Requirement: Explicit connection tracking intent

The `device.connect` method SHALL accept `{ deviceId, trackingMode }`, where `trackingMode` is exactly `saved` or `guest`. The backend SHALL reject a missing or unknown mode with `invalid_request` and retain the accepted mode on the connection generation for retries, reconnect, WebView recreation, session lifecycle, location capture, controller preference writes, and learned routing hints.

#### Scenario: Saved intent

- **WHEN** Home sends `device.connect` with `trackingMode: saved`
- **THEN** the request reflects a known local saved-device association or an explicit choice to save before connecting
- **AND** the backend follows the saved lifecycle and may establish or resolve saved-device identity only after valid VESC identification

#### Scenario: Guest intent

- **WHEN** Home sends `device.connect` with `trackingMode: guest`
- **THEN** the request reflects an explicit one-time connection choice
- **AND** the backend follows the guest lifecycle and never promotes the connection to saved persistence

#### Scenario: Invalid intent

- **WHEN** `device.connect` omits or changes `trackingMode` to an unsupported value
- **THEN** the backend returns `invalid_request` before starting a connection generation

### Requirement: Authoritative active device kind

Every non-null active connection snapshot SHALL contain required `deviceKind` equal to `null` while the direct endpoint is not yet classified, `board` when a motor-controller route owns the board experience, or `bms` when an exact directly connected supported BMS owns a BMS-only experience. The value MUST be generation-scoped and MUST NOT be inferred by the frontend from display names, platform identifiers, firmware labels, nullable controller fields, or BMS status.

#### Scenario: Identification is pending

- **WHEN** a connection exists before direct firmware classification completes
- **THEN** its complete authoritative snapshot contains `deviceKind: null`

#### Scenario: Direct VBMS is classified

- **WHEN** the direct firmware identity matches the exact supported BMS catalog
- **THEN** the same generation publishes `deviceKind: bms` before or with BMS-only readiness

#### Scenario: Controller route is established

- **WHEN** a direct or CAN-routed motor controller becomes the selected board controller
- **THEN** the active connection publishes `deviceKind: board`

#### Scenario: Stale classification arrives

- **WHEN** firmware or polling work from an old generation completes after disconnect or reconnect
- **THEN** it cannot change the current active connection's device kind

### Requirement: Complete live BMS contract state

`ActiveConnection` SHALL contain one mandatory bounded `bms` value with status `discovering`, `not_found`, `unsupported`, `attached`, `unavailable` or `ambiguous`, nullable direct-or-CAN connection, at most 16 display-safe candidates and a nullable complete latest snapshot.

#### Scenario: BMS snapshot fields

- **WHEN** a snapshot is available
- **THEN** fixed platform-neutral fields cover observation time, voltages, currents, session counters, cell voltages and balancing, temperatures, humidity, state of charge and health, reported CAN ID, lifetime counters, pressure, data version and status

#### Scenario: Attached BMS

- **WHEN** the backend receives and completely decodes values directly from the selected BMS
- **THEN** a newer authoritative state reports `attached`, the verified route, no ambiguity candidates, and one complete snapshot with bounded arrays

#### Scenario: Ambiguous BMS

- **WHEN** multiple unconfigured BMS identities are detected
- **THEN** authoritative state reports `ambiguous`, a null selected connection and snapshot, and CAN-ID-sorted bounded candidates without private UUIDs

#### Scenario: Unavailable after a prior sample

- **WHEN** a previously attached BMS exceeds its consecutive failure threshold
- **THEN** authoritative state reports `unavailable` while retaining the last snapshot and its original observation time

#### Scenario: Frontend recreation

- **WHEN** a disposable frontend reconnects during BMS discovery, ambiguity, attachment, unavailability, or controller reconnect
- **THEN** `state.get` supplies the complete current BMS value without another platform-specific request

#### Scenario: Unsupported firmware detected

- **WHEN** discovery reports `unsupported`
- **THEN** the connection and latest snapshot are null and candidates contain one to sixteen CAN-ID-sorted display-safe identities without UUIDs

#### Scenario: ENNOID firmware

- **WHEN** the selected profile uses ENNOID telemetry
- **THEN** the backend SHALL include `ennoid: true` for that selection and omit the flag otherwise
- **AND** `icTemperatureC`, `stateOfHealth` and `pressurePa` are null when the firmware has no such readings

### Requirement: Live BMS event semantics

Every changed BMS status, route, candidate set, or successful complete BMS snapshot SHALL advance the application-state revision and publish the newest conflated `state.changed` snapshot. A poll SHALL NOT append a separate sample, affect ride counts, aggregates or continuity, or add snapshots to diagnostics. Saved board samples MAY include only the independent numeric readings specified below.

#### Scenario: Successful BMS poll

- **WHEN** a complete BMS response differs by observation time or value from authoritative state
- **THEN** the backend publishes it through a newer complete application snapshot without appending a session sample

#### Scenario: Slow frontend

- **WHEN** BMS polls produce state faster than the frontend consumes events
- **THEN** pending delivery converges on the newest complete bounded BMS snapshot without retaining an unbounded history

#### Scenario: Session export

- **WHEN** a session recorded while live BMS values were visible is reviewed, diagnosed, or exported
- **THEN** numeric readings follow the saved board rules and no raw snapshots, free-form status or device identifiers are added to history or exports

### Requirement: Optional independent BMS readings in saved board sessions

Saved board samples SHALL include numeric fields from the latest complete, attached BMS observation for the selected current route, aged zero to less than five seconds. The first committed sample for a reading SHALL preserve both signed currents, pack and charger voltages, BMS session and lifetime counters, charge and health fractions, available cell voltages, extrema, spread, balancing state and recognised charge status. Controller fields SHALL remain independent.

#### Scenario: Missing or unreliable readings

- **WHEN** no BMS qualifies, a poll fails, the observation expires, the route changes or the board reconnects
- **THEN** recording continues with absent BMS values until another qualifying reading arrives, without zero filling or backfilling
- **AND** a session without readings advertises no BMS extensions

#### Scenario: Independent cadence and limits

- **WHEN** multiple controller samples use the same fresh observation
- **THEN** all retain its age and the highest cell and circuitry temperatures, with up to 50 cell groups and 20 scalar fields recorded without displacing firmware extensions
- **AND** intervening rows omit repeated measurements without breaking their series, while actual gaps and recording boundaries still break continuity
- **AND** guests and standalone BMS connections produce no historical samples

#### Scenario: Read back after disconnect

- **WHEN** a saved ride is reviewed or exported
- **THEN** historical readings remain available in series, exact sample windows, portable session archives and CSV extensions without adding requirements to older logs

### Requirement: Preferred BMS CAN profile field

Every Board Profile SHALL accept nullable or absent `preferredBmsCanId` for automatic BMS discovery or an integer from 0 through 253 for one authoritative CAN route. The field SHALL be revision checked, SHALL NOT contribute to profile completeness, and SHALL remain independent from the controller's `preferredCanId`.

#### Scenario: Valid BMS preference

- **WHEN** the frontend updates `preferredBmsCanId` to `42` at the current Board Profile revision
- **THEN** both backends persist exactly `42`, advance the profile revision once, preserve unrelated fields, and apply it to the current auxiliary generation and subsequent connections

#### Scenario: Cleared BMS preference

- **WHEN** the frontend clears `preferredBmsCanId`
- **THEN** the profile returns to bounded automatic BMS discovery without clearing or changing `preferredCanId`

#### Scenario: Invalid BMS preference

- **WHEN** a patch supplies a negative, fractional, nonnumeric, or greater-than-253 `preferredBmsCanId`
- **THEN** every backend rejects it with the standard invalid-request semantics and leaves persisted profile and active BMS routing unchanged

#### Scenario: Active BMS-only reconfiguration

- **WHEN** a valid `preferredBmsCanId` update targets the active saved board
- **THEN** controller route, connection readiness, and active session remain unchanged while a newer auxiliary generation resolves the requested BMS route

### Requirement: Bounded Refloat control contract

`ActiveConnection.refloatControls` SHALL be null before discovery and otherwise contain only the bounded control state. Lighting writability SHALL be independent of other controls. Successful requests SHALL return complete confirmed `RefloatControls`. Unsafe, read-only, stale, unavailable or competing requests SHALL use the existing stable error vocabulary without publishing optimistic state.

#### Scenario: Bounded snapshot fields

- **WHEN** the backend publishes Refloat controls
- **THEN** it includes `status` (`loading`, `ready`, or `unavailable`), `writable`, `lightingAvailable`, `lightingWritable`, and `fatalErrorClearAvailable`
- **AND** nullable `packageEnabled`, `flywheelEnabled`, `ledsEnabled`, `headlightsEnabled`, `fatalErrorLatched`, `fatalErrorActive`, `fatalErrorClearable` and `pendingAction` (`package`, `flywheel`, `leds`, `headlights`, or `clearFatalError`)

#### Scenario: Control request parameters

- **WHEN** a client requests a Refloat control change
- **THEN** `refloat.control.set` accepts exactly one `control` from `package`, `flywheel`, `leds`, or `headlights` and one boolean `enabled`, and `refloat.fatalError.clear` accepts empty parameters

#### Scenario: Idempotent requested value

- **WHEN** `refloat.control.set` requests a value already confirmed by current authoritative state
- **THEN** the backend returns the unchanged complete controls without sending a board mutation

#### Scenario: Confirmed control result

- **WHEN** an accepted control is confirmed by its protocol response or later telemetry
- **THEN** the request returns complete controls matching the newer `state.changed` snapshot and the pending action is null

#### Scenario: Invalid control name

- **WHEN** `refloat.control.set` supplies an unknown control or malformed parameter
- **THEN** the backend returns `invalid_request` without sending a board command

#### Scenario: Control unavailable

- **WHEN** a control is requested before controls are ready, during reconnect, for absent lighting or fatal capability, on read-only firmware, for a control without qualified support on a limited Refloat connection, or while flywheel mode prohibits that mutation
- **THEN** the backend returns `invalid_state` without changing board or authoritative control state

#### Scenario: Flywheel disable remains actionable

- **WHEN** an audited control profile is active and authoritative state reports active flywheel mode and the user requests flywheel disabled, including while its package run state is normalized as riding
- **THEN** the backend may perform only the exact source-defined flywheel-disable operation while every other mutating control remains unavailable

#### Scenario: Confirmation timeout

- **WHEN** an accepted action cannot obtain its required bounded response or confirmation
- **THEN** the backend returns `unavailable`, clears `pendingAction`, and retains the last confirmed values

### Requirement: Bounded controller shutdown contract

`ActiveConnection.controllerActions` SHALL contain boolean `shutdownAvailable` and nullable `pendingAction`, whose only non-null value is `shutdown`. `controller.shutdown` SHALL accept empty parameters and return the existing `Accepted` result after the exact one-way request is accepted for transmission. The result and state MUST NOT claim that controller power-off was confirmed.

#### Scenario: Shutdown eligibility

- **WHEN** projecting `shutdownAvailable`
- **THEN** it is true only for the current ready, writable selected route with an audited VESC shutdown profile, authoritative idle state, no flywheel mode and no pending mutation

#### Scenario: Shutdown accepted for transmission

- **WHEN** an eligible idle connection requests `controller.shutdown`
- **THEN** the backend publishes shutdown-pending state, submits exactly one non-forced non-restart request, and returns `Accepted` without fabricating a device acknowledgement

#### Scenario: Unsupported controller remains connected

- **WHEN** the accepted shutdown request is ignored by controller hardware and the selected route remains available through the bounded intent window
- **THEN** the backend clears shutdown-pending state, continues the active connection, and does not report confirmed power-off

#### Scenario: Expected loss after shutdown

- **WHEN** the selected controller or BLE transport disappears while current shutdown intent is pending
- **THEN** the backend ends the active connection as user initiated and suppresses automatic reconnection

#### Scenario: Shutdown unavailable

- **WHEN** shutdown is requested on VESC 6.02, an unaudited or read-only firmware build, a non-ready or stale connection, a non-idle board, flywheel mode, or while another mutation is pending
- **THEN** the backend returns `invalid_state`, sends no command, and preserves authoritative state apart from any bounded error

### Requirement: Bounded Refloat configuration contract

Every supported backend SHALL implement mandatory `refloat.configuration.open`, `refloat.configuration.schema`, `refloat.configuration.read`, and `refloat.configuration.write` methods plus `refloat.tune.list`, `refloat.tune.get`, `refloat.tune.create`, `refloat.tune.update`, `refloat.tune.delete`, and `refloat.tune.apply`. All results, fields, strings, maps, pages, cursors, and errors MUST fit documented bounds and use the stable error vocabulary.

#### Scenario: Configuration and tune inputs

- **WHEN** a client uses configuration and tune methods
- **THEN** open returns the small active identity/status summary, schema returns one cursor-bounded group/subgroup page and read accepts exactly `current` or `default`
- **AND** write requires exact package version, schema signature, base current revision and a complete bounded typed value map
- **AND** tune mutations use opaque IDs and revisions

#### Scenario: Supported backend

- **WHEN** the shared frontend uses Refloat configuration on mock, Android, iOS, or macOS
- **THEN** every mandatory method has identical request, result, bounds, revision, and error semantics

#### Scenario: Paged schema

- **WHEN** a normalized schema and its descriptions would exceed one control message
- **THEN** the frontend retrieves deterministic bounded pages using opaque cursors without receiving raw XML or compressed bytes

#### Scenario: Stale write

- **WHEN** write package identity, signature, connection generation, or base current revision is stale
- **THEN** the backend returns `conflict` or `invalid_state` without sending a board command

#### Scenario: Oversized values or metadata

- **WHEN** any configuration or Tune request/result exceeds its field, string, collection, cursor, or encoded-message limit
- **THEN** the backend rejects it before unbounded parsing, allocation, persistence, or Bluetooth work

### Requirement: Small authoritative configuration availability

`ActiveConnection.refloatConfiguration` SHALL contain authoritative availability and exact schema identity. Bulk results SHALL remain request-scoped. The backend SHALL publish `tuneApplySupported` and `ridingTuneApplySupported` in complete monotonic snapshots. Limited connections SHALL report configuration write eligibility from their independently qualified protocol and SHALL NOT offer riding Tune application.

#### Scenario: Ready configuration

- **WHEN** schema validation and a qualifying fresh current read complete for a ready writable connection
- **THEN** the next authoritative snapshot reports ready and writable with matching version/signature and loaded current values

#### Scenario: Reconnecting connection

- **WHEN** the active device reconnects
- **THEN** configuration becomes loading and non-writable while retained bulk request results cannot authorize a write

#### Scenario: Editor-only permission

- **WHEN** only runtime serialization evidence qualifies an ordinary edit
- **THEN** the editor can become writable while both Tune application capabilities remain false and the UI explains the restriction
- **AND** failure to reproduce a valid current read leaves it readable with writes blocked by `unverifiedFirmware`

#### Scenario: Slow frontend

- **WHEN** telemetry snapshots continue while a schema page or value request is outstanding
- **THEN** authoritative state remains bounded and conflated without embedding or repeatedly delivering the bulk result

#### Scenario: Flywheel configuration contract

- **WHEN** authoritative package mode is flywheel
- **THEN** `read(current)`, `write`, and `tune.apply` return `invalid_state`, schema/default reads may remain available, and the summary reports no loaded authoritative current values

#### Scenario: Limited readable configuration

- **WHEN** a limited connection has a validated runtime schema and fresh normal-mode current values
- **THEN** if the limited write protocol is unqualified, the summary can be ready/current-loaded while writable and ridingTuneApplySupported remain false. `writeBlockReason` reports `unverifiedFirmware` when no discovery/loading/unavailable condition takes priority

#### Scenario: Backend-owned riding Tune capability

- **WHEN** the frontend considers riding Tune application or recreates its connection state
- **THEN** it consumes `ridingTuneApplySupported` and current authoritative safety state without its own release allowlist or version comparison
- **AND** a true capability does not bypass exact Tune identity, fresh revision or submission-time mutation checks

### Requirement: Authoritative battery estimate projection

The authenticated snapshot SHALL expose a bounded cell-profile ID/label catalog and one shared-service battery estimate for the active connection. The estimate SHALL identify its nullable fraction, selected profile, resolved series count, sample sequence, profile revision, catalog version, calculation mode, and closed unavailable reason. Apple, Android, mock and conformance SHALL agree. Estimation SHALL NOT introduce BLE polls or bypass saved-session persistence before publication.

#### Scenario: Estimate availability

- **WHEN** projecting the estimate
- **THEN** `method` describes the temporal update and is `voltage_smoothed` or `charge_integrated` for finite available fractions in [0,1]
- **AND** boolean `provisional` is true for initial or uncertain estimates
- **AND** unavailable estimates have null fraction and method, false `provisional` and reason `not_configured`, `series_mismatch`, `missing_voltage` or `not_applicable`

#### Scenario: Voltage mode

- **WHEN** classifying a voltage observation
- **THEN** mode is `load_compensated`, `load_clamped`, `voltage_only` or `unavailable`

#### Scenario: Saved sample publication

- **WHEN** a saved board produces a new accepted telemetry sample
- **THEN** its sample and matching estimate appear together only after the existing persistence gate succeeds in a complete monotonic snapshot

#### Scenario: Guest or BMS connection

- **WHEN** an active connection is a guest or BMS-only device
- **THEN** its board estimate has null fraction and reason `not_applicable` without creating durable profile state

#### Scenario: Raw telemetry retained

- **WHEN** a controller reports a battery fraction differing from the calculated estimate
- **THEN** both values remain distinguishable and the recorded controller field is unchanged
- **AND** `LiveSample.batteryLevel` and all recorded and exported telemetry retain their existing meanings

### Requirement: Battery estimation profile validation

Saved profile requests and imported profiles SHALL validate optional `batteryCellProfileId` against the bounded catalog and optional `batteryMinimumCellVoltageV` against [2.7,4.2), and optional `batteryCapacityAh` as a finite number in [0.1,200], alongside existing series/parallel validation. Optional nullable `batteryPresetId` SHALL reference the bounded preset catalog. Updates SHALL retain existing revision conflict behavior and SHALL NOT write controller settings.

#### Scenario: Optional estimation settings

- **WHEN** estimation fields are missing or null
- **THEN** the existing completeness policy is unchanged and no cell identity is inferred
- **AND** absent or null capacity selects voltage smoothing, while supplied capacity means full pack Ah before display-empty remapping

#### Scenario: Invalid selection or voltage

- **WHEN** a save supplies an unknown profile ID, nonfinite minimum, or minimum outside the allowed range
- **THEN** the request fails with the existing invalid-request error and leaves saved configuration and live estimate unchanged

#### Scenario: Conflicting update

- **WHEN** a battery-profile save uses a stale revision
- **THEN** it fails with the existing conflict behavior without publishing an estimate based on the rejected values

#### Scenario: Archive round trip

- **WHEN** a valid configured board is exported and imported
- **THEN** its preset identity, selected profile, empty voltage, and optional capacity including manual overrides round trip through the existing profile mechanism, without replaying preset defaults, and invalid or inconsistent values are rejected
- **AND** imports preserve valid overrides and require non-null identity to match S/P/profile under the [atomic selection rules](#requirement-atomic-battery-preset-selection-and-overrides)

#### Scenario: Invalid capacity

- **WHEN** a save or import supplies a nonnumeric, non-finite, or out-of-range capacity
- **THEN** it is rejected without changing saved configuration or estimator state

#### Scenario: Capacity cleared

- **WHEN** a valid capacity is cleared through a revisioned profile update
- **THEN** charge integration is disabled and the next estimate is coherently reseeded using voltage smoothing and the accepted revision

### Requirement: Bounded battery preset catalog

Authenticated snapshots SHALL expose a versioned catalog of at most 128 uniquely identified battery variants with friendly label, manufacturer, cell label, S/P counts, resolved cell-profile ID, and optional nominal full-pack Ah. IDs and version SHALL fit 64 characters and labels 128. Counts and capacity SHALL satisfy existing limits. Apple, Android, and the frontend mock SHALL expose equivalent metadata and selection behavior.

#### Scenario: Known and generic curve presets

- **WHEN** a client reads the catalog
- **THEN** ADV2 resolves to 20S2P, Samsung 50S profile, and 10 Ah nominal capacity, while X7S P30B resolves to 20S2P, generic profile, and 6 Ah nominal capacity
- **AND** manufacturer/product cell variants are distinguishable by name
- **AND** every preset lacking a dedicated curve resolves to the existing generic profile

#### Scenario: Bounds and unsupported pack size

- **WHEN** the preset catalog is projected
- **THEN** its IDs are unique, fields and collection remain bounded, every curve reference is valid, and the researched 40S1P pack is excluded from the 36S-limited contract
- **AND** no out-of-range pack is selectable

#### Scenario: No automatic reconfiguration

- **WHEN** a snapshot is read after a catalog update or reconnect
- **THEN** persisted identity, counts, curve, capacity, and empty voltage remain unchanged and no preset defaults are reapplied
- **AND** controller identity, voltage and matching electrical values never imply installed hardware

### Requirement: Atomic battery preset selection and overrides

A non-null preset identity in a revisioned profile patch SHALL explicitly select that preset and atomically save identity, S/P counts, resolved profile, nominal capacity or null, and the default display-empty voltage of 3.0 V, preserving unrelated profile fields. Invalid IDs/values, revision conflicts, and persistence failure SHALL leave the entire saved configuration and estimate unchanged. Selection SHALL reconfigure at most once using the accepted revision.

#### Scenario: Clear preset name

- **WHEN** a patch supplies only null preset identity
- **THEN** only identity clears

#### Scenario: Complete selection

- **WHEN** a valid selection request identifies a preset at the current profile revision
- **THEN** all battery defaults and identity are persisted together, unrelated profile fields remain intact, and no snapshot exposes a partially changed pack
- **AND** reselecting the same preset restores defaults

#### Scenario: Mixed or unknown selection

- **WHEN** a request selects an unknown preset or combines non-null preset identity with battery-value overrides
- **THEN** it fails with the existing invalid-request error without modifying stored values or the estimate

#### Scenario: Failed or conflicting selection

- **WHEN** a preset selection uses a stale revision or persistence fails
- **THEN** the entire selection is rejected and the previous saved configuration and estimate remain authoritative

#### Scenario: Manual configuration and capacity retention

- **WHEN** a manual S/P/profile edit departs from the saved preset
- **THEN** identity clears with the accepted edit
- **AND** a count change clears prior capacity unless a replacement is supplied, while a curve-only change preserves it
- **WHEN** only capacity or empty voltage is changed or cleared
- **THEN** identity remains and subsequent reads preserve the override

#### Scenario: Import does not select defaults

- **WHEN** an imported profile has a known preset identity with matching S/P/profile and manually overridden or cleared capacity
- **THEN** the imported values are preserved without replaying preset defaults
- **AND** unknown identities or mismatching S/P/profile are rejected without rewriting the record

#### Scenario: Same electrical settings with a different name

- **WHEN** a selection changes only preset identity and all effective estimation values remain the same
- **THEN** the selected name persists but temporal charge tracking is not restarted
- **AND** identity alone cannot establish configuration completeness

### Requirement: Mandatory permission inventory and recovery

Every supported backend SHALL expose a bounded permission inventory in complete state snapshots and implement authenticated `permissions.recover` with a closed permission identifier and expected action. Existing Bluetooth and location permission methods SHALL use consistent underlying state and recovery policy. The frontend SHALL render the advertised inventory and actions without platform detection or optional-method negotiation.

#### Scenario: Current action

- **WHEN** an authenticated client requests an applicable advertised recovery action
- **THEN** the backend dispatches native presentation and returns one terminal result or structured error, with subsequent authorization observations published in complete monotonic snapshots
- **AND** the result reports current permission state and never infers a grant from successful presentation or settings navigation

#### Scenario: Invalid or stale target

- **WHEN** a request contains an unknown identifier or action, an inapplicable permission, or an action that no longer matches current state
- **THEN** malformed identifiers/actions receive invalid_request and inapplicable or stale actions receive invalid_state without native presentation

#### Scenario: Presentation cannot proceed

- **WHEN** another permission presentation is pending or no foreground host can present
- **THEN** the backend returns conflict or unavailable respectively without accumulating deferred prompts

#### Scenario: Stale completion

- **WHEN** a timed-out or prior-lifetime native operation completes
- **THEN** it does not complete a newer request or overwrite newer state, and current OS observations remain authoritative

#### Scenario: Authentication and bounds

- **WHEN** a permission command has invalid authentication, origin, or exceeds contract bounds
- **THEN** it is rejected before any native effect using the existing transport and error rules

### Requirement: Authenticated checkpoint operations

Every supported backend and mock SHALL implement `uiState.get` with empty parameters returning a typed checkpoint or null, and `uiState.set` with exactly `checkpoint` returning `Accepted`. Null SHALL clear the checkpoint; a valid record SHALL atomically replace it. These methods SHALL use the existing authenticated envelopes, origin checks and stable errors, with no platform branches or additional endpoint.

#### Scenario: Read replace and clear

- **WHEN** an authenticated client reads before any save, saves a valid checkpoint, reads again and then saves null
- **THEN** it observes null, the exact accepted checkpoint and finally null through bounded terminal results

#### Scenario: Invalid authentication

- **WHEN** a checkpoint operation has an invalid origin or token
- **THEN** existing transport rules reject it without exposing or modifying the checkpoint

### Requirement: Closed bounded checkpoint shape

A checkpoint SHALL contain format version 1, a closed route descriptor, optional Live presentation and at most one supported surface descriptor. Each identifier SHALL be nonempty and at most 512 UTF-8 bytes; the complete encoded record SHALL be at most 4,096 UTF-8 bytes. Unknown versions, fields, kinds, invalid identifiers and incompatible route/surface combinations SHALL fail with `invalid_request` without changing the previous checkpoint.

#### Scenario: Route descriptors

- **WHEN** a client supplies a checkpoint route
- **THEN** `route.kind` is one of `home`, `sessions`, `settings`, `live`, `bms`, `boardHistory` or `session`. Board history requires `savedDeviceId`
- **AND** a session route requires `sessionId`, nullable `savedDeviceId` and `returnTo` set to `live`, `sessions` or `boardHistory`. Returning to board history requires a non-null `savedDeviceId`

#### Scenario: Presentation descriptors

- **WHEN** a client supplies Live presentation or an open surface
- **THEN** a non-null `live` descriptor is valid only on the `live` route. It requires `deviceId` and a `mode` of `normal`, `detailed` or `custom`. `savedDeviceId` is required for `custom` and optional otherwise
- **AND** the surface uses a supported [`UiSurface`](../../../frontend/src/lib/backend/contract.ts) kind and its applicable target fields without nested dialog stacks, drafts or arbitrary URLs

#### Scenario: Malformed record

- **WHEN** a request exceeds a checkpoint bound, supplies an unknown version/field, combines a session route with a Live panel or includes an unsaved draft
- **THEN** it returns `invalid_request` and a subsequent get returns the previous accepted checkpoint

#### Scenario: Structurally valid stale target

- **WHEN** a well-formed checkpoint refers to a target that subsequently disappears
- **THEN** `uiState.get` still returns the accepted record for [target validation during restoration](../ui-state-restoration/spec.md#requirement-ordered-restoration-and-target-validation)

### Requirement: Checkpoint isolation and lifetime

Checkpoint operations SHALL retain only one record in the process-owned service, survive listener restart and frontend replacement, and have no persistence, BLE, recording or product mutation effects. They SHALL neither increment application/product/catalog revisions nor publish `state.changed`; checkpoints SHALL be absent from snapshots, archives and exports. Process recreation SHALL start with no checkpoint.

#### Scenario: Listener and token replacement

- **WHEN** the listener stops and restarts over the same service
- **THEN** a client authenticated with the current bootstrap token retrieves the accepted checkpoint while obsolete authentication remains rejected

#### Scenario: Native process replacement

- **WHEN** a new native service process is constructed
- **THEN** `uiState.get` returns null without reading any persisted UI state

#### Scenario: No product side effects

- **WHEN** a checkpoint is saved or cleared while telemetry and recording continue
- **THEN** the save causes no BLE effects, durable writes, state events or revision increments, and no snapshot or export contains the checkpoint

### Requirement: Announcement settings and readiness

The contract SHALL expose complete announcement settings and bounded audio readiness in authoritative state. Settings SHALL use existing revision-checked atomic settings updates and durable ownership. Readiness SHALL be initializing, ready, or unavailable, with a nullable closed reason of no_offline_voice, engine_unavailable, or audio_unavailable. Readiness SHALL not promise that a future utterance is audible.

#### Scenario: Settings persist

- **WHEN** a valid announcement patch is accepted at the current settings revision
- **THEN** the returned settings and subsequent complete snapshots contain the accepted values, including after frontend or process recreation

#### Scenario: Invalid or conflicting save

- **WHEN** an announcement patch is out of bounds, non-finite, has invalid enable flags or volume, uses a stale revision, or fails persistence
- **THEN** it fails with the existing applicable structured error and leaves all settings unchanged

#### Scenario: Audio availability changes

- **WHEN** native audio readiness changes
- **THEN** a newer complete state snapshot reports it without changing saved announcement preferences or recording state

### Requirement: Authenticated announcement test

Every host SHALL implement announcements.test with a closed speed/load/combined test-kind parameter and a terminal outcome of finished, interrupted, or unavailable within ten seconds of admission. The test SHALL use a fixed representative reading through the normal native audio path without requiring a board or changing settings. Manual tests SHALL require a free speech slot but SHALL NOT be blocked by the automatic repeat interval. Each admitted test SHALL advance the automatic cooldown.

#### Scenario: Test with announcements disabled

- **WHEN** an authenticated client tests load while automatic announcements are off and the speech slot is available
- **THEN** the host attempts “motor 72 percent” and returns its terminal outcome without enabling announcements or changing telemetry

#### Scenario: Test speed

- **WHEN** an authenticated client tests speed with the speech slot available
- **THEN** it speaks the fixed physical speed of 25 km/h rounded in current display units, identifies those units, and returns a terminal outcome

#### Scenario: Blocked test

- **WHEN** a valid test is admitted but the voice, focus or audio route prevents playback
- **THEN** it returns unavailable without claiming audible success, queuing speech, or disturbing connection or recording

#### Scenario: Successive completed tests

- **WHEN** a manual test finishes and the user requests another test before the automatic repeat interval expires
- **THEN** the backend admits the new test immediately and advances the automatic cooldown

#### Scenario: Invalid request or occupied speech slot

- **WHEN** a test contains an unknown test kind or extra speech input, or an utterance already occupies admission
- **THEN** the backend rejects invalid input with invalid_request or occupied admission with invalid_state without creating a waiter or speech queue
- **AND** arbitrary text, values and voice identifiers are invalid inputs

#### Scenario: Client disconnect

- **WHEN** a client disconnects with its test pending
- **THEN** its waiter is released and its speech is cancelled without cancelling an unrelated operation; the admission cooldown remains in effect

#### Scenario: Combined test and volume

- **WHEN** an authenticated client requests a combined test with admission available
- **THEN** it attempts the fixed winning-load test reading followed by speed at the saved announcement volume, independent of rule enable flags and thresholds; zero volume finishes without audio playback

### Requirement: Announcement audio lowering availability

Every host SHALL expose announcementAudio.loweringControl as adjustable on iOS or automatic on Android/macOS, and persist a boolean announcements.lowerOtherAudio defaulting to true. A false update on automatic-only hosts SHALL fail with unavailable and leave the entire patch unchanged. Other announcement settings SHALL retain identical contract semantics. See [audio control visibility](../app-navigation/spec.md#requirement-conditional-audio-lowering-control).

#### Scenario: iOS preference save

- **WHEN** iOS receives a valid lowering preference at the current settings revision
- **THEN** it persists the preference atomically and subsequent snapshots and process recreation retain it

#### Scenario: Unsupported lowering request

- **WHEN** Android or macOS receives a current-revision patch setting lowerOtherAudio to false
- **THEN** the complete patch fails with unavailable without modifying any settings; other methods and audio playback remain available

### Requirement: Authoritative live load projection

Each live sample SHALL expose nullable duty, motor and battery load fractions plus a nullable winning source/fraction, calculated by one shared backend owner. All fractions SHALL be finite in [0,1]. Gauge, widgets, charts, native notifications/Live Activities and announcements SHALL consume this result or the same owner at their own cadence. Frontend and native views SHALL not calculate utilisation or choose the winning source.

#### Scenario: Equivalent sample across consumers

- **WHEN** the same sample and controller limits feed the gauge, load widget, live chart, notification, Dynamic Island and announcement
- **THEN** they use identical component values and winner before display rounding, independent of their refresh intervals

#### Scenario: Signed limits and motor preference

- **WHEN** motor or battery current changes sign
- **THEN** the owner selects the corresponding draw/regen limit using raw current sign, uses filtered then directional then raw motor magnitude, and caps absolute component fractions at 1

#### Scenario: Missing inputs and ties

- **WHEN** limits or required inputs are absent, zero or non-finite, or valid components tie
- **THEN** only affected components are unavailable, available duty remains usable, and equal highest fractions prefer duty, then motor, then battery

#### Scenario: Controller changes

- **WHEN** the active controller changes or a chart retains an older point
- **THEN** the point retains its own projected load; replacement-controller limits cannot reinterpret its values

### Requirement: Captured historical load values

Saved samples SHALL capture existing motorLoad and batteryLoad fractions using the shared load owner and limits applicable at capture. Session review SHALL retain its existing recorded dutyCycle and captured current-load fields. Historical readers, pruning and export/import SHALL preserve recorded values and missingness without using present-day limits. Load unification SHALL not introduce dutyLoad or replace raw duty with absolute saturated utilisation in session review.

#### Scenario: Session review after configuration change

- **WHEN** controller limits change after a ride and that ride is reviewed or exported
- **THEN** its load values remain those captured during the ride, with no frontend or reader formula using the new limits

#### Scenario: Raw duty differs from displayed load

- **WHEN** recorded raw duty is negative or exceeds the normalised load range
- **THEN** session review and export retain the recorded dutyCycle value; live utilisation consumers use its absolute saturated magnitude as a different displayed quantity

#### Scenario: Failed persistence or guest connection

- **WHEN** a saved sample append fails or the connection is a guest
- **THEN** saved public sample ordering is preserved; guest load remains ephemeral and creates no history

### Requirement: Native voice settings access

Every host SHALL expose boolean announcementAudio.voiceSettingsAvailable and
mandatory authenticated announcements.openVoiceSettings with empty parameters.
Launch SHALL require foreground state, admit one launch at a time, reject extra
input and terminate within five seconds. Success SHALL return accepted true;
unsupported/failed launch SHALL return unavailable. Late completions SHALL be ignored.

#### Scenario: Open supported system chooser

- **WHEN** a foreground user activates Voice settings and the host can resolve the chooser
- **THEN** the native host opens it and completes with accepted true without changing saved announcement rules or acquiring audio focus

#### Scenario: Unsupported or missing chooser

- **WHEN** no supported chooser link is available
- **THEN** `voiceSettingsAvailable` is false and `announcements.openVoiceSettings` returns `unavailable`. See [system voice settings action](../app-navigation/spec.md#requirement-system-voice-settings-action)

### Requirement: Mandatory diagnostic operations

Every supported backend SHALL implement authenticated `diagnostics.list`, `diagnostics.capture`, `diagnostics.prepare`, `diagnostics.export`, `diagnostics.clear` and `diagnostics.uiError` with identical semantics. Existing `diagnostics.report` timing ingestion SHALL remain. Diagnostic content SHALL remain outside `AppState`; operations SHALL NOT change product, settings or session catalog revisions.

#### Scenario: Supported host and mock

- **WHEN** a bundled frontend uses a supported Apple, Android or mock backend
- **THEN** every diagnostic method is available through the existing authenticated request/result/error envelopes without optional-method negotiation

#### Scenario: Invalid authentication or parameters

- **WHEN** a diagnostic operation has invalid authentication, unknown fields, oversized values or malformed identifiers
- **THEN** it is rejected before diagnostic file lookup or side effects using existing authentication and stable error semantics

### Requirement: Bounded Tune review reports

Authenticated `diagnostics.report` SHALL accept the existing timing summary, a single closed `tuneEvent` or a closed unavailable selection reason with a bounded Tune ID for lookup. Successful reports SHALL return Accepted without changing public state. Delivery SHALL be best effort and independent of write eligibility.

#### Scenario: Strict report shape

- **WHEN** the client sends an unknown event, extra field or mixed summary
- **THEN** all backends reject it as invalid_request without retaining the input

#### Scenario: Blocked selection

- **WHEN** a Tune is unavailable before submission
- **THEN** the client can report the lookup ID and closed reason without sending Tune contents or initiating a write

### Requirement: Diagnostic incident discovery and capture

`diagnostics.list` SHALL accept empty parameters and return availability/loss status and at most ten incident summaries. `diagnostics.capture` SHALL accept empty parameters and return a bounded incident ID and capture status. Summaries SHALL contain only opaque IDs, closed reasons, completeness and relative age. Capture SHALL not wait for its subsequent-event window to finish.

#### Scenario: Empty or unavailable storage

- **WHEN** no incident exists or diagnostic persistence is unavailable
- **THEN** listing succeeds with an empty or available bounded list and explicit persistence status rather than implying that no error occurred

#### Scenario: Capture under rate limit

- **WHEN** another manual capture is requested within ten seconds
- **THEN** it returns `unavailable` without allocating another incident or delaying connection work

### Requirement: Prepared diagnostic report contract

`diagnostics.prepare` SHALL accept a nullable incident ID, with null selecting current context, an optional owned `replaceReportId` to release the prior prepared report, and return an opaque report ID, sanitized Markdown summary, inclusion/completeness metadata and expiry. The immutable report SHALL be client-owned, expire after ten minutes, and obey a global capacity of two prepared reports. Prepared-report results SHALL occupy at most 32,768 UTF-8 bytes; summary text at most 8,192 bytes.

#### Scenario: Prepare incomplete incident

- **WHEN** an incident is still capturing or has an interrupted subsequent-event window
- **THEN** preparation returns an immutable snapshot disclosing its captured boundary and missing window without waiting for another ten seconds

#### Scenario: Capacity and unknown incident

- **WHEN** report capacity is exhausted or the requested incident no longer exists
- **THEN** preparation returns `unavailable` or `not_found` respectively without evicting a live prepared report or selecting a different incident

### Requirement: Diagnostic export and clear contract

`diagnostics.export` SHALL accept only a prepared-report ID and return the existing bounded `ExportResult` after native presentation/staging. `diagnostics.clear` SHALL accept empty parameters and return `Accepted` after clearing retained diagnostics and invalidating unpresented reports. No method SHALL accept filesystem paths or return archive bytes in control messages.

#### Scenario: Expired or foreign report

- **WHEN** export names a report owned by another client, cleared, expired or lost on process restart
- **THEN** it returns `not_found` without exporting replacement content

#### Scenario: Frontend disconnect during presentation

- **WHEN** the frontend disconnects after native file presentation starts
- **THEN** existing correlated file lease semantics preserve the file until completion or bounded abandonment and reject stale completions

#### Scenario: Clear during capture

- **WHEN** clearing races with queued diagnostic writes, capture finalization or report preparation
- **THEN** a new diagnostic generation invalidates the old work so it cannot repopulate cleared records or reports; active native presentation leases remain valid

### Requirement: Structured frontend error ingestion

`diagnostics.uiError` SHALL accept a closed category and feature, optional numeric source positions and optional UTF-8 message (2,048 bytes) and stack (8,192 bytes), returning `Accepted`. Other fields, objects and oversize details SHALL be rejected. Ingestion SHALL retain ten reports per minute per client, bounded aggregate admission and no error-reporting recursion.

#### Scenario: Error contains user content

- **WHEN** a frontend exception or rejected promise includes a message and stack
- **THEN** the client submits bounded text with sensitive values masked under the support diagnostic privacy rules, preserving application URLs, frames and source positions where available
- **AND** the backend enforces bounds and privacy even on direct submissions

#### Scenario: Reporting itself fails

- **WHEN** diagnostic ingestion is unavailable, rate limited or disconnected
- **THEN** the frontend handles that failure without another diagnostic submission and continues normal recovery

### Requirement: Central backend request failure capture

Every failed authenticated control request SHALL trigger a bounded incident
with a closed operation name, stable error code and service message. This
includes handled invalid-request, invalid-state, permission, not-found and
conflict responses.
Unknown method names SHALL be represented as unknown. Diagnostic requests SHALL
be excluded to prevent recursion. Session HTTP failures SHALL use fixed route
categories. Request parameters and response bodies SHALL be excluded.

#### Scenario: Handled tune failure

- **WHEN** applying a saved tune returns an error that the frontend handles
- **THEN** its operation, stable failure code and message enter the failure event without request parameters

#### Scenario: Missing backend response

- **WHEN** a control request times out or loses its connection
- **THEN** the frontend queues a closed category with available error details within ten pending/ten-per-minute limits, retries on ordinary requests or reconnect, and never reports diagnostic failures recursively

#### Scenario: Failure after incident completion

- **WHEN** another backend request fails within the sixty-second coalescing interval after the follow-up window
- **THEN** its bounded failure record remains exportable in the coalesced incident without extending the follow-up window

### Requirement: Ride continuity contract

Settings SHALL include `rideResumeWindowMinutes` (integer 1–1,440, default 60). Complete state SHALL include nullable `pausedRide` with session ID, saved board ID, display name and resume deadline. `session.end` SHALL accept a session ID and end only the matching active or paused ride; stale identities SHALL fail without affecting another ride. These semantics SHALL be shared by Apple, Android and the mock.

#### Scenario: Authoritative paused state

- **WHEN** a saved ride pauses or ends
- **THEN** a newer complete snapshot exposes or clears its paused state

#### Scenario: Invalid window or stale completion

- **WHEN** a request supplies a fractional/out-of-range resume window or ends another session
- **THEN** the request fails without changing the ride or saved settings

### Requirement: Session context metadata and history reads

`session.get` SHALL include `connectionContextCount` at its published snapshot without embedding history. Every host and mock SHALL implement authenticated `connectionContexts` session-data reads with session ID, published snapshot and nullable cursor, returning at most 64 ordered context events and a nullable next cursor within 262,144 UTF-8 response bytes. Ordering SHALL use elapsed time then stable event sequence.

#### Scenario: Snapshot-scoped traversal

- **WHEN** valid pages are read for one session and published snapshot
- **THEN** every committed context through that boundary is returned once, including equal-time events, independently of telemetry transitions or sample retention

#### Scenario: Old or empty session

- **WHEN** a session contains no context
- **THEN** its metadata count is zero and the history page is empty with no next cursor

#### Scenario: Invalid authentication and cursor scope

- **WHEN** authentication is invalid, parameters are malformed, or a cursor belongs to another session or snapshot
- **THEN** existing authentication and invalid-request/conflict semantics reject the read without exposing another session's data

#### Scenario: Active snapshot refresh

- **WHEN** new context commits after a reader's published boundary
- **THEN** that reader never receives the newer event under its old boundary; superseded snapshots use existing conflict behavior and refreshed metadata supplies the new count and boundary

#### Scenario: Shared contract implementation

- **WHEN** the same context-history request is sent to Apple, Android or the mock
- **THEN** all implement the same bounded typed result and errors without frontend platform branches or exposing context history in AppState

### Requirement: Confirmed recording break metadata

`session.get` SHALL include `recordingBreaks`, a chronologically ordered array of at most 1,000 nonoverlapping `[startElapsedMs, endElapsedMs, reason]` tuples containing integer elapsed milliseconds and a reason of `pause`, `connectionLoss` or `unknown`. Each interval SHALL identify the last recorded sample before an explicit recording boundary and its first resumed sample, within the published sample and event boundaries. Apple and Android SHALL use the same semantics.

#### Scenario: Unconfirmed breaks

- **WHEN** ordinary sampling delays or missing field values occur
- **THEN** neither creates a recording break

#### Scenario: Resume and published snapshot

- **WHEN** a recording resumes after an interruption and the resumed sample and boundary are committed
- **THEN** metadata contains the exact last-before and first-after sample times and persisted interruption reason
- **AND** an earlier published boundary excludes the later interruption

#### Scenario: Archive and pruning

- **WHEN** a supported archive with recording boundaries is imported or its recording is pruned
- **THEN** the same confirmed break endpoints and any recorded reasons remain available
- **AND** missing reasons remain unknown through re-export and recordings without boundaries return an empty array

#### Scenario: Invalid or excessive boundaries

- **WHEN** a boundary references an absent or unpublished sample, has invalid ordering or a malformed reason, or exceeds the collection bound
- **THEN** the read fails without truncation or data modification
- **AND** unsupported references and reasons also fail the read without modifying data

### Requirement: Bounded board dashboard contract

Board Profiles SHALL support optional nullable `customDashboard` through existing authenticated get/update operations. Version 1 SHALL contain at most 24 ordered widgets with unique bounded IDs, closed content/presentation choices and bounded sizes and optional valid numeric ranges. Encoded dashboard data SHALL fit 8,192 UTF-8 bytes and the complete profile SHALL retain its 16,384-byte limit.

#### Scenario: Flexible size compatibility

- **WHEN** a widget size is `{columns, rows}` with both integers from 1 through 4
- **THEN** the frontend, mock and shared backend accept and round-trip it through profiles and archives
- **WHEN** either dimension is missing, fractional, outside 1–4 or has unknown members
- **THEN** validation fails atomically without changing accepted values
- **WHEN** existing named compact/medium/large sizes are read or imported
- **THEN** they remain valid and unchanged, retaining their recognised footprints without a reset or implicit write

#### Scenario: Valid dashboard

- **WHEN** an authenticated client submits a supported dashboard at the current board-profile revision
- **THEN** the complete configuration is returned and persisted atomically with a newer profile revision on Apple, Android and the mock

#### Scenario: Invalid or oversized dashboard

- **WHEN** a dashboard contains an unknown version or member, duplicate widget IDs, an unsupported content/presentation pair, invalid ranges, more than 24 widgets or exceeds either byte limit
- **THEN** the request fails with the existing invalid-request semantics without changing profile contents or revisions

#### Scenario: Absent, cleared and empty dashboard

- **WHEN** `customDashboard` is absent or is cleared with null
- **THEN** the board uses its derived default dashboard
- **WHEN** a version-1 dashboard explicitly contains an empty widget list
- **THEN** that empty dashboard is preserved as a user choice

### Requirement: Revision-safe dashboard persistence

Dashboard updates SHALL use existing Board Profile conflict and error semantics and preserve unrelated profile fields. Reads and writes SHALL remain owned by the shared service. Failed persistence, stale revisions and stale board targets SHALL NOT cause partial writes, cross-board updates or compatibility resets.

#### Scenario: Concurrent profile edit

- **WHEN** a dashboard save uses an outdated profile revision after another editor changes battery configuration
- **THEN** it returns conflict without overwriting either accepted battery values or the stored dashboard

#### Scenario: Save failure or frontend teardown

- **WHEN** saving fails or the frontend disappears before acknowledgement
- **THEN** the profile exposes only committed values. [Dashboard editing](../custom-board-dashboard/spec.md#requirement-draft-dashboard-editing) and [draft restoration](../ui-state-restoration/spec.md#requirement-dashboard-drafts-stay-outside-checkpoints) govern recovery

#### Scenario: Removed board

- **WHEN** a dashboard request refers to a board that no longer exists
- **THEN** it returns the existing not-found result without creating a replacement board

### Requirement: Additive dashboard compatibility

Adding dashboard data SHALL preserve supported storage, existing Live View slots, session snapshots and baseline archive imports. Missing dashboard data SHALL remain valid. Archive profile snapshots containing valid dashboards SHALL retain them through normal round trips; import SHALL follow existing board-merge policy rather than overwrite an existing board's current dashboard.

#### Scenario: Supported existing data

- **WHEN** a supported store or frozen baseline archive without a dashboard is opened or imported
- **THEN** its boards, settings and sessions remain readable without resetting storage or writing [dashboard defaults](../custom-board-dashboard/spec.md#requirement-saved-board-custom-dashboard) into historical profiles

#### Scenario: Archive creates or merges board

- **WHEN** an archive profile snapshot contains a valid dashboard
- **THEN** it is preserved in the imported session snapshot and initializes a newly created board through existing import policy, while an already-existing board keeps its current profile

#### Scenario: Stored dashboard is unreadable

- **WHEN** existing dashboard data has an unsupported version or is malformed
- **THEN** loading fails actionably without replacing it with defaults, deleting owned data or treating corruption as authorization for a reset

### Requirement: Saved board live view preference

A saved Board Profile SHALL accept an optional `lastLiveView` field with values `normal`, `detailed`, `custom` or `null`. Revisioned updates SHALL persist the preference for that board alone and preserve unrelated fields. See [live view restoration](../ui-state-restoration/spec.md#requirement-durable-per-board-live-view-selection) for how the frontend applies the preference.

#### Scenario: Concurrent profile update

- **WHEN** another profile edit advances the revision before the view preference is saved
- **THEN** the backend rejects the stale update without changing the profile
- **AND** the client may retry once with only `lastLiveView` against the fresh revision, preserving the dashboard and other edits

### Requirement: Pause extension command

Authenticated `session.extendPause` SHALL accept only `{ sessionId: string }` and return Accepted for the matching unexpired paused ride. Apple, Android and the mock SHALL publish its renewed deadline in a newer complete snapshot. The deadline SHALL be the greater of its current value and backend time plus the configured resume window. Requests for active, expired, ended or different rides SHALL fail with `invalid_state`; malformed parameters SHALL fail with `invalid_request`.

#### Scenario: Authoritative extension

- **WHEN** a matching paused ride is extended
- **THEN** the deadline is persisted before success, settings and ride identity are retained, and a replaced frontend sees the renewed deadline

#### Scenario: Invalid or expired request

- **WHEN** the identity is stale, the ride is active, or backend time has reached its deadline
- **THEN** the request fails with invalid_state and cannot revive or extend another ride

#### Scenario: Persistence failure

- **WHEN** the renewed deadline cannot be stored
- **THEN** the request fails without publishing an uncommitted deadline or deleting stored data

#### Scenario: Shorter configured window

- **WHEN** the configured window would produce an earlier deadline
- **THEN** extension preserves the existing later deadline

### Requirement: Typed Refloat IMU timeout contract

The shared contract SHALL expose nullable active IMU-timeout state, `imuTimeout` stop condition, and at most 20 recent timeout activation or clearing records in a live sample. Saved-session event pages SHALL expose typed recovered timeout details with nullable approximate occurrence time. Timeout data MUST remain distinct from firmware-fault code, fatal latch, and generic alert reason.

#### Scenario: Active and cleared live state

- **WHEN** a current-generation beta2 alert response first confirms timeout active and later confirms it cleared
- **THEN** Apple, Android, and the mock publish the same complete monotonic snapshots with true then false state and bounded distinct history records

#### Scenario: Unavailable state

- **WHEN** the timeout state has not been observed or previously inactive evidence becomes stale
- **THEN** the field is null rather than a fabricated inactive or cleared value

#### Scenario: Historical timeout event

- **WHEN** a saved ride contains a recovered timeout activation or clearing record
- **THEN** authenticated event pages and exports retain its kind, active value, source ticks, observation time, and nullable occurrence time without assigning a firmware-fault code

#### Scenario: Older supported data

- **WHEN** a supported pre-beta session, archive, or live fixture has no timeout events
- **THEN** existing firmware-fault fields and event reads remain valid without a compatibility reset

### Requirement: Authoritative IMU-timeout write blocker

Configuration summaries SHALL report distinct bounded reasons for active IMU timeout and unavailable or stale inactive confirmation on timeout-capable releases. Hosts and the mock SHALL expose the same codes through the [authoritative write blocker](../refloat-configuration/spec.md#requirement-authoritative-edited-write-readiness-reason).

#### Scenario: Active or unconfirmed timeout

- **WHEN** a beta2 board has an active timeout or lacks fresh confirmed inactive alert state
- **THEN** the configuration summary reports the corresponding reason and guarded writes remain unavailable before request submission

### Requirement: Board-scoped session export

`session.export` and the authenticated session-export HTTP endpoint SHALL accept exactly one of `sessionId` or `savedDeviceId`, plus the existing format. A board selector SHALL produce one ZIP of existing individual exports, with collision-free portable entry names and unchanged archive/GPS semantics. Existing native presentation and browser download delivery SHALL apply without a new host interface.

#### Scenario: Invalid selector

- **WHEN** a request supplies both selectors, neither selector, or an unknown board
- **THEN** export fails without presenting a file or mutating history

#### Scenario: Bounded atomic bundle

- **WHEN** a board export exceeds an admission bound, encounters a failed session, or is cancelled by its owner disconnecting
- **THEN** export fails without delivering a partial bundle, releases temporary resources, and preserves source sessions

#### Scenario: Cross-platform delivery

- **WHEN** Apple, Android or web requests either board export format
- **THEN** the same shared policy selects sessions and produces one ZIP, delivered through native save/share or authenticated browser download

### Requirement: Correlated bulk export progress and cancellation

Board export SHALL accept an optional bounded operationId. Authenticated `session.export.status` and `session.export.cancel` SHALL address that ID across the existing control and HTTP transports. The process owner SHALL retain at most one ephemeral progress record with phase and completed/total counts, without paths or session collections. Progress SHALL NOT change product revisions. Accepted cancellation SHALL stop encoding and prevent delivery.

#### Scenario: Unknown or stale operation

- **WHEN** progress or cancellation names an unknown or replaced operation
- **THEN** it returns not_found without affecting another export

#### Scenario: Cancellation races completion

- **WHEN** cancellation arrives before worker completion is accepted
- **THEN** cancellation is idempotent, temporary resources remain owned until the worker exits, and no partial artifact is presented
- **AND** cancellation after preparation completes returns ready without claiming that the export was cancelled

#### Scenario: Shared host policy

- **WHEN** web, Apple or Android starts a correlated board export
- **THEN** the same shared worker reports bounded monotonic completed counts and honours cancellation without new host interfaces

### Requirement: Bulk export disk admission

Bulk export SHALL support ZIPs larger than the individual-session bound using a separate bounded disk budget. It SHALL check estimated free storage before encoding and between sessions, preserve the existing individual archive compatibility bounds, and report actionable storage or size failures. A failed export SHALL release temporary files and preserve all source sessions.

#### Scenario: Insufficient storage

- **WHEN** estimated free storage is insufficient or storage is exhausted during encoding
- **THEN** the service reports insufficient storage to the [export dialog](../saved-board-session-history/spec.md#requirement-bulk-export-progress-dialog) without delivering a partial ZIP

#### Scenario: Large board backup

- **WHEN** eligible individual sessions fit their supported bounds and together exceed the individual-session byte limit
- **THEN** the board exports successfully within the separate bulk ZIP and disk budgets

### Requirement: App transfer service contract

The shared backend SHALL provide authenticated app-export/app-import HTTP transports and app.export/app.clear controls. Binary transfers SHALL use bounded chunks and file leases; controls SHALL return bounded metadata/counts only. Apple, Android and web SHALL share validation, merge, clear and summary semantics through existing file presentation. Transfers SHALL retain a 2 GiB ceiling with bounded manifest, entry and extracted-byte counts.

#### Scenario: Untrusted ZIP content

- **WHEN** a transfer contains unknown versions, duplicate or unexpected entries, unsafe paths, oversized content or inconsistent identities
- **THEN** import fails before catalog mutation without extracting caller-selected paths

#### Scenario: Import summary

- **WHEN** an app merge succeeds
- **THEN** its result reports boards/sessions/tunes added and skipped and whether preferences were imported

### Requirement: Nullable altitude in historical location points

Every point in an authenticated `locations` result SHALL expose `altitudeM` as a finite number in metres above the WGS84 ellipsoid or `null`. Its availability SHALL follow the same published snapshot boundary as the point.

#### Scenario: Page includes mixed altitude availability

- **WHEN** a bounded page includes points with and without recorded altitude
- **THEN** each point returns its recorded altitude or `null` alongside its existing timestamp and coordinates

### Requirement: Nullable altitude on the current route fix

The current connection's latest accepted live route fix SHALL expose `altitudeM` in metres above the WGS84 ellipsoid or `null`. The live snapshot SHALL expose only the latest fix's altitude. The fix SHALL clear when route capture stops or is replaced.

#### Scenario: Route fix changes or recording stops

- **WHEN** a route observation is accepted with valid or unavailable altitude
- **THEN** the snapshot publishes the matching number or `null`
- **AND** pausing, ending, disabling, or losing authorization for route recording clears that connection's current fix

### Requirement: Live Refloat support summary

`ActiveConnection.refloatSupport` SHALL be null before compatibility is established and for BMS connections, otherwise contain only `mode` (`verified` or `limited`) and boolean `alertHistorySupported`. It SHALL describe current-generation backend evidence, publish atomically with readiness/feature availability and remain absent from persisted sessions and archives.

#### Scenario: Validated limited support

- **WHEN** a public read probe succeeds for an unknown Refloat release
- **THEN** the complete ready snapshot reports limited support with the actual firmware identity, lighting and configuration availability derived independently
- **AND** alertHistorySupported is false, active fault and fatal state remain unknown, and IMU timeout state requires independent runtime evidence and an empty history does not imply absence of alerts

#### Scenario: Verified support

- **WHEN** an audited compatibility mapping is selected
- **THEN** support is verified and alertHistorySupported reflects that profile's actual alert interface, rather than version spelling, telemetry shape or schema equality

#### Scenario: Reconnect or frontend replacement

- **WHEN** reconnect starts, the route/generation changes or the frontend is recreated
- **THEN** reconnect clears old support until new evidence establishes it, and frontend recreation recovers only current complete state without granting permission from retained request results

#### Scenario: BMS and saved history

- **WHEN** a BMS connection or a saved session is displayed
- **THEN** no live Refloat support decision is inferred for it and historical data remains readable under its existing contract

### Requirement: Preserved bounded configuration summary

The configuration summary SHALL retain bounded lifecycle, identity, loaded-value and pending-operation facts without embedding bulk data or acquiring protocol ownership in the frontend.

#### Scenario: Existing summary and lifecycle fields

- **WHEN** configuration state is projected
- **THEN** `ActiveConnection.refloatConfiguration` is null before Refloat discovery begins and otherwise contains only bounded status from `loading`, `ready`, or `unavailable`; writability; nullable exact package version until legacy schema identity resolves; nullable schema fingerprint and wire signature; current/default-loaded flags; boolean Tune and riding-Tune capabilities; nullable write-block reason; and nullable pending operation from `schema`, `readCurrent`, `readDefault`, `write`, or `applyTune`. It MUST NOT contain schema fields, raw XML, raw values, saved configurations, private controller identity, or cache keys. Entry into flywheel mode SHALL clear the current-loaded flag and writability without discarding validated schema/default availability; confirmed exit SHALL not restore them until a fresh current read succeeds. Availability and pending-operation changes SHALL publish newer complete authoritative snapshots, while bulk schema/value results remain request-scoped.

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

### Requirement: Preview determines batch membership

Prune all SHALL freeze completed, non-deleting rides at preview time, including during active or paused recording. Confirmation through `session.prune.start` SHALL require the latest successful all-ride preview's `previewOperationId` and matching resolution. The service SHALL exclude later additions, skip deletions and reject stale history without expanding the batch.

#### Scenario: New history during review or execution

- **WHEN** another ride finishes or is imported after preview begins
- **THEN** neither preview nor confirmed pruning includes it, even after restart or reuse of a deleted recording identity

#### Scenario: Superseded estimate

- **WHEN** the preview is absent, replaced, already used, unsuccessful or mismatched, or a remaining ride's history changed before confirmation
- **THEN** the service rejects confirmation without pruning and accepts a new preview request

### Requirement: Batch pruning eligibility and savings

A completed batch preview SHALL report the number reviewed in `completedSessions` and the number that would lose samples in `eligibleSessions`. The difference SHALL count skipped rides. `estimatedReclaimableBytes` SHALL be null if no estimate is available. Confirmation SHALL apply only to eligible rides still present.

#### Scenario: Mixed retained resolutions

- **WHEN** a batch includes rides already at the target, at a coarser resolution, at a resolution that does not divide the target or with no removable samples
- **THEN** those rides contribute zero savings, retain their history and do not prevent eligible rides from being pruned at the requested resolution

#### Scenario: No eligible rides

- **WHEN** the preview has no eligible rides, including an empty batch
- **THEN** the preview returns `eligibleSessions` of zero, `skipped` set to true and `skipReason` set to `no_eligible_sessions`

#### Scenario: Unreadable history

- **WHEN** reading a batch member fails
- **THEN** the backend reports the failure without counting the ride as a resolution skip

### Requirement: Explicit batch restart decision

After process restart an unfinished confirmed batch SHALL publish `awaitingResume` and wait for `session.prune.resume` or `session.prune.cancel` with its operation ID.

#### Scenario: Resume or stop

- **WHEN** the user resumes interrupted work
- **THEN** only remaining preview members are processed and committed rides are never downsampled twice
- **WHEN** the user stops instead
- **THEN** remaining history stays unchanged and the operation never returns to `awaitingResume`

#### Scenario: Stale decision

- **WHEN** a decision targets a replaced operation or resume is repeated
- **THEN** it cannot start another job or affect a replacement

### Requirement: Prune completion and deferred space recovery

Pruning SHALL count a committed ride exactly once even if cleanup is cancelled or fails. The terminal `pruneOutcome` SHALL report `prunedSessions`, `unchangedSessions`, `cleanupPending`, `cleanupIncomplete` and measured `recoveredBytes` or null when unknown. The service SHALL record cleanup failures in bounded diagnostics and retain pending cleanup across restarts, independently of later pruning jobs.

#### Scenario: Cancellation during reclamation

- **WHEN** the user cancels after a ride commits
- **THEN** cleanup stops promptly, the committed ride counts as pruned, no later ride is pruned and outstanding cleanup is retried automatically without removing more samples

#### Scenario: Recoverable cleanup problem

- **WHEN** cleanup encounters contention or cannot reduce free pages
- **THEN** later eligible rides continue, `cleanupPending` indicates deferred work and at most three delayed automatic retries run under an exclusive lease. Exhausted retries set `cleanupIncomplete`

#### Scenario: Unsafe persistence problem

- **WHEN** storage is exhausted, corrupt or cannot reliably be read or written
- **THEN** the affected batch stops and returns an actionable error with the counts already committed. Retry work cannot advance pruning, repeat a logical prune or change the outcome of a different operation

#### Scenario: Restart or deletion

- **WHEN** the process exits between a ride commit and catalog publication
- **THEN** recovery reconciles the committed ride before another pruning decision. Cleanup survives job replacement and cannot target a deleted or reimported ride

### Requirement: Session Tune history reads

Session metadata SHALL include `tuneCount`. Authenticated session-data reads of kind `tuneHistory` SHALL return pages of up to three immutable observations in elapsed then sequence order within the requested published boundary and range. Cursor scope SHALL include the session, snapshot, query kind and range. Mock and both native hosts SHALL use the same format.

#### Scenario: Page recorded Tunes

- **WHEN** a session has more observations than the requested page limit
- **THEN** the response contains a continuation cursor and the next page continues without duplicates

#### Scenario: Invalid request

- **WHEN** a reader exceeds the page limit or reuses a cursor across query kinds
- **THEN** the request fails without exposing other session data

### Requirement: Independent above-profile cell indication

ActiveConnection SHALL include nullable bmsHighCell. For a ready board with a valid battery profile and fresh attached route-matched BMS reading with matching series count, the service SHALL identify the highest measured cell strictly above the profile's zero-current full cell voltage by one-based number. Otherwise it SHALL return null. Controller batteryWarning, faults, estimation and speech SHALL remain independent.

#### Scenario: High cell and controller warning

- **WHEN** cell 19 alone exceeds the profile reference and a controller warning is active
- **THEN** the snapshot identifies 19 and preserves the controller warning even while charging

#### Scenario: Reference unavailable or reading expired

- **WHEN** the profile is missing or conflicting, count differs, the route changes, or the observation is future-dated or at least five seconds old
- **THEN** no cell indication is inferred or retained

### Requirement: Deferred Refloat configuration availability

A Refloat summary MAY report `deferred` with or without a read-only Live layout. It SHALL withhold schema identity and write capabilities. Opening configuration SHALL obtain the validated schema and request fresh current values when eligible before returning an editor-ready summary. The operation SHALL be bounded and connection-scoped.

#### Scenario: Deferred open

- **WHEN** a client opens deferred configuration
- **THEN** the backend loads the schema and publishes the admitted summary or reports failure without supplying guessed editor data

#### Scenario: Disconnect during open

- **WHEN** the original connection is lost during the transfer
- **THEN** the operation cannot return another connection’s identity or settings

#### Scenario: Sequential download progress

- **WHEN** a Refloat schema download has a bounded total and accepted pages
- **THEN** summaries report accepted and total bytes for this operation only, clearing progress on completion, failure or disconnection

### Requirement: Observed Tune filter

The shared service SHALL support `identity: "current"` on `refloat.tune.list`. It SHALL page compatible summaries with matching IDs and a connection and read identifier from existing eligible startup or admitted values. Matching requires exact typed equality across all portable fields. This lookup SHALL NOT send board requests, disclose current values or grant editor or write authority.

#### Scenario: Deferred startup

- **WHEN** an audited read-only layout supplies complete current values
- **THEN** the service compares saved Tunes using family compatibility without admitting a schema or requiring an active ride

#### Scenario: Lost observation

- **WHEN** no eligible observation exists or the connection or read changes between pages
- **THEN** clients cannot report a match or Custom from incomplete or mixed observations

### Requirement: Refresh Tune observation

`refloat.tune.refresh` SHALL accept empty parameters and confirm success only after one eligible current-settings read on the active connection and route. It SHALL use the startup decoder when deferred or the admitted decoder when available, without schema requests, defaults, writes, implicit retries or new editor authority.

#### Scenario: Refresh an observed Tune

- **WHEN** a rider refreshes a deferred board with a supported layout
- **THEN** a new read supplies the observed Tune filter while schema identity remains unavailable

#### Scenario: Unsuccessful refresh

- **WHEN** current settings are prohibited, unavailable, stale, undecodable or interrupted
- **THEN** the request fails without treating previous or late values as a successful refresh or downloading the schema

### Requirement: Local Tune capture

The service SHALL provide `refloat.tune.preview` for bounded pages of portable values and display fields and `refloat.tune.capture` for Save and Overwrite. Both SHALL require the current observation ID. Rust SHALL derive stored values and identity locally without editor authority or board traffic.

#### Scenario: Overwrite a compatible Tune

- **WHEN** the observation and saved revision still match the comparison
- **THEN** capture replaces portable values while preserving the saved identity, name and description

#### Scenario: Invalid source

- **WHEN** the observation is ineligible or superseded, or the target is incompatible or stale
- **THEN** capture fails without modifying the library or requesting configuration
