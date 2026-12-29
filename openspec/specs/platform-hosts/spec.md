# Platform Hosts Specification

## Purpose

Define native source layout, platform integration and host lifecycle requirements for Apple, Android, Linux and Windows.

Completed extraction, intermediate native ownership and per-protocol bridge
acceptance are historical. Original requirements and evidence remain in
[archived changes](../../changes/archive/); ongoing checks follow
[AGENTS.md](../../../AGENTS.md#verification).

## Requirements

### Requirement: Lowercase ownership layout

The repository SHALL place the frontend under `/frontend`, the shared Apple implementation and its iOS/macOS hosts under `/backends/apple`, the Android implementation and host under `/backends/android`, shared backend SQL and immutable protocol fixtures under `/backends`, canonical acceptance under top-level `/conformance`, and supporting firmware under `/tools/vesc-test-device`.

#### Scenario: Repository navigation

- **WHEN** a developer inspects the repository root
- **THEN** lowercase top-level directories identify frontend, backend, conformance, tool, and planning ownership without generic package or shared-code layers

### Requirement: Thin Apple hosts

The sibling hosts `backends/apple/ios` and `backends/apple/macos` SHALL contain only application entry, lifecycle, WebView, permission and export presentation, resources and platform wiring. Both SHALL share the [Apple adapters](../apple-unified-runtime-cutover/spec.md) for Bluetooth, lifecycle and OS integration in the `FloatViewBackend` library outside both host roots.

#### Scenario: Locate an Apple platform host

- **WHEN** a developer inspects `/backends/apple`
- **THEN** the iOS and macOS application hosts are found at the sibling `ios/` and `macos/` roots while shared backend code remains separately identified

#### Scenario: Build the macOS sibling host

- **WHEN** SwiftPM builds the `FloatViewMac` executable
- **THEN** it compiles the host and copies its resources from `/backends/apple/macos` without recreating a platform host under `Sources`

### Requirement: One Android application module

Android under `/backends/android` SHALL use one Gradle application module. Backend boundaries SHALL be represented by focused Kotlin packages and source files rather than separate `api-models`, `core`, `protocol`, `logging`, and `bluetooth` Gradle modules.

#### Scenario: Android build

- **WHEN** the Android application is assembled
- **THEN** the application module builds the host and packages the [Android runtime library](../android-unified-runtime-cutover/spec.md#requirement-android-packages-one-coarse-runtime-library)

### Requirement: Linux browser host

The Linux backend SHALL serve the shared frontend with browser downloads from an authenticated OS-assigned loopback endpoint. One shared process SHALL own supported user storage and continue Bluetooth and recording across browser reloads. Stopping the host SHALL release its discovery, link and storage resources.

#### Scenario: Browser reconnects

- **WHEN** a browser reloads during a ride
- **THEN** it receives the current snapshot from the same running service

#### Scenario: Local restart

- **WHEN** the user stops and restarts the backend
- **THEN** saved data remains available and a fresh endpoint is issued without printing the launch token

### Requirement: Linux BlueZ transport

The Linux host SHALL use the system BlueZ service for BLE discovery, GATT setup, notifications and ordered writes under the shared BLE transport policy. It SHALL surface unavailable or disabled Bluetooth without changing system radio power or requiring a particular adapter number.

#### Scenario: Bluetooth becomes available

- **WHEN** a powered adapter becomes available after launch
- **THEN** the user can scan without restarting the backend

#### Scenario: UART connection

- **WHEN** an eligible guest or saved peripheral connects
- **THEN** the host reports its UART capabilities, requires a working notification subscription and distinguishes acknowledged writes from local command submission

#### Scenario: Link loss and replacement

- **WHEN** a link drops or a setup or write fails
- **THEN** shared policy decides recovery and stale data or completions cannot advance a replacement connection

### Requirement: Linux native window

The normal Linux launch SHALL show the shared frontend in a resizable native window. The WebView SHALL use the process-owned loopback endpoint, restrict navigation to the app page and hand user-activated external web links to the default browser. WebView failure SHALL allow recovery without replacing the service. Closing the application SHALL stop the backend cleanly.

#### Scenario: Launch and reload

- **WHEN** the user launches Float View on a supported Linux desktop and reloads the frontend
- **THEN** the window displays the saved appearance and reconnects to the same process without launching a separate browser

#### Scenario: File presentation

- **WHEN** an export is prepared in the native window
- **THEN** the desktop offers a save destination and retains the staged file until cancellation or completion

#### Scenario: Browser workflows

- **WHEN** a developer runs Linux hot reload or a headless fixture check
- **THEN** the existing browser path remains available without a native window

### Requirement: Linux desktop background operation

The native Linux app SHALL keep one backend per desktop session independently of its window. Closing the window SHALL release the WebView and preserve ongoing connection, recording, location and announcement work under shared lifecycle policy. Launching again SHALL present one window for the same backend. Explicit Quit SHALL shut down cleanly even without a tray.

#### Scenario: Close during a ride

- **WHEN** the window closes during a saved ride and the board continues reporting
- **THEN** recording continues without an attached frontend
- **AND** reopening shows the same active session with more samples

#### Scenario: Desktop controls

- **WHEN** a supported tray becomes available
- **THEN** it provides Open, connection and recording status and Quit
- **AND** removing the tray leaves launcher activation and in-window Quit available

#### Scenario: No activation service

- **WHEN** desktop activation cannot reach a running instance
- **THEN** closing the last window exits cleanly instead of leaving an inaccessible application

### Requirement: Linux recording suspend inhibitor

The native Linux app SHALL request suspend inhibition only while recording, including while the window is closed. It SHALL allow screen idle and lock, release the request when recording stops or the application quits and continue operating if the request fails.

#### Scenario: Recording transitions

- **WHEN** an active recording ends while a request is pending or held
- **THEN** the app releases the request, including any late result, without keeping the computer awake for an idle connection

#### Scenario: Power management unavailable

- **WHEN** the desktop denies inhibition or lacks a compatible power service
- **THEN** recording and Bluetooth continue while the system is awake without retry loops or changes to power settings

### Requirement: Linux desktop capabilities

The Linux desktop SHALL present enabled automatic ride notifications through the desktop service, with separately replaceable and removable battery and temperature warnings. Missing desktop services SHALL leave BLE and recording operational. The WebView SHALL NOT request the user's location or notification access.

#### Scenario: Warning recovery

- **WHEN** a warning clears or the ride disconnects
- **THEN** the host withdraws the affected warning without closing unrelated desktop notifications

#### Scenario: Missing location provider

- **WHEN** native positioning is unavailable
- **THEN** location remains unavailable without requesting browser coordinates or blocking board logging

### Requirement: Linux native location

The Linux host SHALL resolve native location access independently of Bluetooth. It SHALL start position delivery only for shared ride or calibration requests, discard any observations during permission checks and stop on cancellation, replacement or shutdown. It SHALL preserve reported measurement uncertainty and SHALL NOT invent missing data, log coordinates or change desktop privacy settings.

#### Scenario: Permission and recovery

- **WHEN** the user requests access with a working provider
- **THEN** the host resolves the desktop decision and ends the permission check without persisting a point
- **AND** a denied request leaves board logging available and supports an explicit retry

#### Scenario: Current capture

- **WHEN** authorized ride recording or calibration requests location
- **THEN** valid observations belong only to the current capture and remain independent of the frontend
- **AND** superseded, malformed and duplicate observations cannot advance the route

#### Scenario: Provider unavailable

- **WHEN** services are disabled, the provider is lost or a request fails to resolve in time
- **THEN** the host reports the loss of access and bounds pending work without blocking Bluetooth

### Requirement: Windows browser host

The Windows host SHALL serve the existing frontend and downloads on an authenticated OS-assigned loopback endpoint. One backend SHALL own the per-user storage root and remain active across browser reloads. Storage SHALL preserve the supported layout, exclusive ownership, path checks, free space checks and durable publication of recordings.

#### Scenario: Reload and restart

- **WHEN** the user reloads a Windows browser session during a ride
- **THEN** the same backend and recording remain active
- **AND** stopping and starting the host preserves saved data and issues fresh credentials

#### Scenario: Storage unavailable

- **WHEN** the storage root is already owned or contains an unsafe entry
- **THEN** Windows startup fails without resetting supported data

### Requirement: Windows Bluetooth transport

The Windows host SHALL report Bluetooth availability, discover BLE boards and perform GATT operations using the `shared-ble-transport-policy` requirements. It SHALL preserve ordering and match callbacks to the active scan, generation and operation. It SHALL bound pending work, surface failures and release registrations and connections on replacement or shutdown.

#### Scenario: UART connection

- **WHEN** a discovered board exposes a compatible UART service
- **THEN** the host reports actual write capabilities and enables notifications before traffic
- **AND** only a confirmed write reports remote acknowledgement

#### Scenario: Failure or reconnection

- **WHEN** access is denied, the radio disappears, a connection fails or incoming data exceeds capacity
- **THEN** the service receives the failure and retains ownership of reconnect decisions
- **AND** stale callbacks cannot change the replacement connection or replay a write

### Requirement: Windows native window

The default Windows launch SHALL present the shared frontend in a resizable, DPI-aware native WebView2 window with app icon, saved theme and native file presentation. It SHALL admit only its current authenticated loopback page, deny browser device permissions and route safe, user-activated external web links to the default browser. Browser development and conformance SHALL retain an explicit console route.

#### Scenario: Window load and recovery

- **WHEN** the user resizes or reloads the window, or retries a failed WebView
- **THEN** the window displays the same backend state and preserves any active recording
- **AND** a missing runtime or startup failure is visible and actionable

#### Scenario: External navigation

- **WHEN** content requests a new window, permission or navigation outside the app
- **THEN** the WebView refuses it and only an intentional external web link may open outside the app

#### Scenario: Save a file

- **WHEN** the user saves or cancels a presented export
- **THEN** the host releases the staged file after presentation and any copy complete
- **AND** cancellation leaves existing files untouched

### Requirement: Windows native location

Windows SHALL report location access separately from Bluetooth. Only a foreground user request may prompt for access. The host SHALL collect positions only for active shared capture requests, preserve available timing and measurement accuracy, and stop delivery on cancellation, replacement, access loss or shutdown. Missing providers SHALL NOT prevent Bluetooth or recording.

#### Scenario: Permission recovery

- **WHEN** access is denied or services are disabled
- **THEN** the app reflects the limitation and offers available system recovery without changing privacy settings itself

#### Scenario: Recording location

- **WHEN** authorized Windows location delivers a fix while recording with the window open or closed
- **THEN** the shared service receives the fix for the active capture only
- **AND** unavailable measurements and manually configured default positions are excluded from ride samples

### Requirement: Windows ride notifications and speech

Windows SHALL present enabled ride alerts and separately update and remove battery and temperature warnings through the native notification service. Windows SHALL report installed speech voices, prefer the system English voice, fall back to an installed offline English voice and honor volume, and report completion, cancellation or failure for shared speech requests. Missing, blocked or unavailable services SHALL leave BLE and recording operational.

#### Scenario: Independent desktop warnings

- **WHEN** both warnings are active and one changes or clears
- **THEN** the other warning remains independent and stale warnings are removed on disconnect or Quit

#### Scenario: Voice preview and cancellation

- **WHEN** the user previews a voice or the service replaces or cancels an announcement
- **THEN** only the current utterance can complete the active request and failure releases its resources

### Requirement: Windows background recording and system tray

Windows SHALL keep one desktop owner per user session, show connection or recording status and provide Open and Quit. Closing the window SHALL release the WebView while the process continues Bluetooth, recording and enabled native services. A recording SHALL request idle sleep prevention without preventing display sleep. Stopping recording or quitting SHALL release that request.

#### Scenario: Reopen or relaunch

- **WHEN** the user closes the window during a ride and opens the app again
- **THEN** the original recording has continued and a single window reconnects to the same backend with fresh launch credentials

#### Scenario: Exit and unavailable tray

- **WHEN** the user quits or the shell loses the tray
- **THEN** Quit releases application resources and a tray failure cannot leave an inaccessible process

### Requirement: Native host lifetime and Bluetooth delivery

The native process SHALL retain Bluetooth, background work and the [shared service](../shared-rust-backend-service/spec.md#requirement-one-portable-backend-service-per-process) independently of the WebView. A WebView SHALL own neither Bluetooth nor durable application state.

#### Scenario: Frontend termination

- **WHEN** a WebView is destroyed and recreated
- **THEN** its replacement authenticates to the same service and resumes the [monotonic state stream](../shared-rust-loopback-server/spec.md#requirement-one-monotonic-state-publisher) from the current snapshot without restarting permitted recording

#### Scenario: Forward BLE notifications

- **WHEN** the active device delivers a BLE notification
- **THEN** the adapter rejects notifications larger than 8,192 bytes and forwards each accepted fragment once, unchanged and tagged with its connection generation, for [Rust stream processing](../unified-rust-runtime/spec.md#scenario-process-a-fragmented-notification-stream)

### Requirement: Minimal dependencies

Platform builds SHALL remove dependencies used only by deleted generation, module boundaries, native UI scaffolding, or duplicate tests, while retaining focused maintained dependencies that replace substantial protocol or server code.

#### Scenario: Dependency audit

- **WHEN** implementation is complete
- **THEN** every remaining direct dependency is used by current build, runtime, or verification code

### Requirement: Physical conformance host seams

Debug physical-conformance builds MAY provide only the endpoint and lifecycle control needed by the host TypeScript runner. Those seams MUST preserve loopback-only transport and MUST use the same production Bluetooth, VESC protocol, application-service, and storage implementations as the application.

#### Scenario: Android physical launch

- **WHEN** conformance installs a Debug Android build on a selected ADB device
- **THEN** a fixed Debug loopback port can be forwarded while the application uses `AndroidBluetoothAdapter` and normal process-owned backend state

#### Scenario: Android physical scenarios reuse one authorized application

- **WHEN** multiple physical conformance scenarios run in one Android suite
- **THEN** the Debug application is built and installed once, permissions and loopback forwarding are prepared once, and each launch resets only app-owned Float View storage before normal backend initialization

#### Scenario: iOS physical launch

- **WHEN** conformance installs and launches a signed Debug iOS build on a selected device
- **THEN** a launch-configured loopback port can be tunneled while the application uses `CoreBluetoothAdapter` and normal native backend state

#### Scenario: iOS physical scenarios reuse one authorized application

- **WHEN** multiple physical conformance scenarios run in one iOS suite
- **THEN** the signed Debug application is installed once, each launch resets only app-owned test storage before backend initialization, and the existing OS Bluetooth authorization is preserved

#### Scenario: iOS physical launch does not own the developer terminal

- **WHEN** conformance launches or terminates the signed Debug iOS application
- **THEN** it uses structured process identifiers without attaching the application console to the invoking TTY, and loopback proxy failures are bounded and reported at the point of failure

#### Scenario: iOS physical build output

- **WHEN** the signed Debug application and lifecycle driver build, install, or execute successfully
- **THEN** Xcode plumbing output remains hidden behind concise timed substep progress, while a failure returns bounded captured diagnostics and cleanup remains independently bounded

#### Scenario: iOS device is still preparing

- **WHEN** Xcode reports that the selected physical device is temporarily busy preparing for development
- **THEN** destination discovery and the total retry count remain bounded, retry progress is visible, and unrelated build, signing, or installation failures are not retried

#### Scenario: iOS lifecycle control

- **WHEN** deterministic physical background coverage requires OS Home and foreground actions
- **THEN** a minimal lifecycle-only XCUITest driver may perform those actions serially without containing contract assertions, VESC behavior, or persistence inspection, and each action completes before conformance proceeds

#### Scenario: macOS physical launch

- **WHEN** conformance launches the macOS test host without software-Bluetooth or seeded-state configuration
- **THEN** readiness is exposed while CoreBluetooth and isolated production backend paths are used

### Requirement: OS-assigned native loopback endpoints

Supported native backends SHALL bind only to loopback using an OS-assigned port. Hosts SHALL load the frontend from the actual bound origin, and bootstrap endpoints and authentication SHALL use that origin. A listener SHALL retain its assigned socket for its lifetime without probing ports before binding.

#### Scenario: Supported backend starts

- **WHEN** stable and beta native processes start concurrently
- **THEN** each receives an available loopback port and its frontend connects to its own service

#### Scenario: Assigned port unavailable

- **WHEN** a loopback listener cannot be created
- **THEN** startup fails visibly without loading another process's backend

#### Scenario: New backend allocation

- **WHEN** another native backend becomes supported
- **THEN** it uses OS assignment without allocating a fixed registry port

### Requirement: Browser-development native host seams

Each native platform SHALL provide only the launch, readiness, forwarding, process lifetime, and native-presentation seams required for host-browser development. Those seams MUST use the production Bluetooth, VESC protocol, application-service, storage, permission, lifecycle, and export implementations.

#### Scenario: macOS browser host

- **WHEN** macOS browser development starts
- **THEN** a native process reports its OS-assigned loopback origin and listens there without creating a WKWebView and retains CoreBluetooth, SQLite, permission, and save-panel ownership

#### Scenario: iOS browser host

- **WHEN** iOS browser development starts for a selected device
- **THEN** the installed application reports its OS-assigned device loopback port and a monitored `iproxy` exposes an available host loopback port

#### Scenario: Android browser host

- **WHEN** Android browser development starts for a selected device
- **THEN** the installed application reports its OS-assigned device loopback port and ADB exposes an OS-assigned host loopback port

#### Scenario: Production host behavior

- **WHEN** a native application runs outside browser-development orchestration
- **THEN** it continues serving the embedded frontend and owning native state with the same backend contract

### Requirement: Native capability layout

Native adapters SHALL group [OS capabilities](../shared-rust-backend-service/spec.md#requirement-hosts-execute-os-capabilities-only) by responsibility and point to the shared Rust components under `backends/core` without a generated API layer. Bluetooth and protocol owners SHALL remain independent of views and loopback transport.

#### Scenario: Locate a native capability

- **WHEN** a maintainer needs to change Bluetooth, location, file import/export, background lifecycle, theme, loopback transport, application coordination, storage, VESC protocol, or Refloat protocol behavior
- **THEN** the platform source tree identifies the responsible adapter and its ownership guide identifies the shared component for portable behavior

#### Scenario: Locate controller discovery

- **WHEN** a developer needs to change direct-or-CAN route selection
- **THEN** each native backend points to the same shared controller-discovery owner, without native route decisions in transport, polling or view code

#### Scenario: Locate a protocol family

- **WHEN** a developer needs to change VESC framing or a Refloat wire layout
- **THEN** the native adapter points to the focused production component under `backends/core` rather than a version-named application-service branch

#### Scenario: Locate platform file handling

- **WHEN** a developer needs to change session archive selection, bounded native import reading, save-panel presentation, or share-sheet presentation
- **THEN** the platform integration is found under `files` and archive validation is owned by shared Rust storage

#### Scenario: Locate background logging ownership

- **WHEN** a developer needs to change behavior after a background-capable mobile application leaves the foreground
- **THEN** process/application lifetime and background-service code is found under `lifecycle` while BLE remains under `bluetooth` and optional location capture remains under `location`

#### Scenario: Locate theme synchronization

- **WHEN** a developer needs to change how a native host responds to authoritative frontend theme settings or a system appearance change
- **THEN** native appearance synchronization is found under `theme` and the disposable WebView remains under `ui`

#### Scenario: Add a compatible firmware version

- **WHEN** a later VESC or Refloat release uses an existing tested wire family
- **THEN** the shared owner adds an exact compatibility-catalog entry and fixtures without copying application-service, routing, or polling code

#### Scenario: Add a new wire family

- **WHEN** a later release changes a required wire layout
- **THEN** the shared owner adds or changes the focused codec family and maps exact versions to it while shared framing and routing remain unchanged

#### Scenario: Backend source documentation

- **WHEN** a developer reads the backend ownership documentation
- **THEN** it identifies the canonical Swift/Kotlin capability locations, the selected `backends/core` owners, native source-root differences, dependency direction, privacy boundary, and version-to-family extension rule

#### Scenario: Layout drift

- **WHEN** production code is added under a superseded or ambiguous backend source location
- **THEN** normal repository verification fails with the unexpected location

### Requirement: Shared detailed telemetry ownership

The shared Rust service SHALL compose focused owners for Refloat family decoding, telemetry scheduling, semantic normalization, application state, durable persistence, session retrieval, and serialization. VESC command routing SHALL remain below Refloat polling, and neither protocol owner SHALL depend on Bluetooth, storage, loopback transport, or frontend code.

#### Scenario: Add a known telemetry field

- **WHEN** support for an existing negotiated Refloat field is added
- **THEN** the shared decoder, normalized model, persistence mapping, serialization, fixtures and tests are updated without adding platform-specific frontend logic

#### Scenario: Route ownership

- **WHEN** a detailed Refloat request targets a CAN controller
- **THEN** the Refloat owner supplies the command and the VESC routing owner applies CAN forwarding exactly once

### Requirement: Equivalent native detailed persistence

The canonical shared schemas SHALL durably store every stable numeric telemetry value in the matching dedicated nullable sample column, unknown negotiated numeric values in bounded `extension_json`, observed field presence in a bounded per-session table, and discrete transitions in `session_event` with an independent monotonic event sequence, source sample sequence, observation time, elapsed time, and single-session ownership.

#### Scenario: Preserve shared durable evidence

- **WHEN** the shared service commits telemetry or updates history
- **THEN** multiple transitions from one sample SHALL be inserted in stable catalog order. Session metadata SHALL capture its positive bounded riding and idle persistence intervals. The per-session commit marker SHALL atomically record committed sample/event boundaries, recorded/stored counts, history revision, elapsed coverage, commit time, and the bounded riding/distance/maximum/source-sequence/last-value projection required to recover catalog summaries with those rows. The schema SHALL initialize incremental auto-vacuum and bounded prune metadata/job state. Denormalized catalog summaries SHALL converge before a boundary is published and SHALL be reconciled from the marker after interruption or an in-process catalog failure before that session is read or appended again. Owned-storage compatibility SHALL follow baseline preservation and explicit supported upgrades; mismatch alone never authorizes deletion.

#### Scenario: Equivalent stored sample

- **WHEN** both native backends accept equivalent normalized complete-catalog telemetry
- **THEN** dedicated columns, field presence, session-data retrieval, and export produce semantically equivalent numeric records and transitions despite native implementation differences

#### Scenario: Atomic session marker

- **WHEN** a batch introduces samples, multiple transition events, and a late extension field
- **THEN** those rows and the corresponding sample/event sequences, source evidence, recorded/stored counts, history revision, elapsed boundary, field presence, and recovery summary projection become durable in one session-database transaction

#### Scenario: Recognised development schema

- **WHEN** a recognised pre-baseline marker and validated owned development layout require reset
- **THEN** only the bounded owned development files are reset once; baseline and later supported stores, unknown layouts and exported user files remain preserved

### Requirement: Process-owned detailed polling survives frontend disposal

Detailed realtime polling, the one-second compact due time, normalization, and durable commits SHALL remain in the shared service when the WebView is absent or recreated. The shared owner SHALL follow vesc-bms-telemetry scheduling with no separate telemetry queue. Background and reconnect behavior SHALL follow the existing platform lifecycle rules and prevent stale responses or a replacement controller from contributing detailed samples or events to an active session.

#### Scenario: WebView replacement

- **WHEN** the frontend disappears while native detailed telemetry continues
- **THEN** accepted samples remain durably ordered and a replacement frontend recovers the latest committed sample

#### Scenario: Controller changes

- **WHEN** reconnect validation reports a replacement controller
- **THEN** detailed polling stops, the old session ends, route-scoped compact state is cleared, and no replacement-controller fields or events are appended to the old session

### Requirement: Native standalone session catalog and grouping removal

Apple and Android SHALL expose the same bounded `session.list` control operation over the same shared Rust session catalog.

#### Scenario: Keep catalog work out of telemetry snapshots

- **WHEN** the service lists sessions or publishes live state
- **THEN** the query SHALL use the catalog's `(started_at_ms, session_id)` keyset order, return at most the requested page size, encode the query shape/catalog revision/last-key context in its opaque cursor, and avoid offset scans. Complete state snapshot construction SHALL not query or serialize session summaries during telemetry-driven publication; it SHALL expose only the bounded session-catalog revision marker. The canonical schema, settings store, application service, loopback handlers, and mock SHALL contain no session-group tables, group-member tables, automatic-linking fields, group mutation ports, or linked-ride payloads. Only recognised pre-baseline owned development layouts may be reset; supported data is preserved and unsupported storage fails without deletion.

#### Scenario: Indexed session page

- **WHEN** both hosts serve successive valid `session.list` requests over a catalog larger than one page
- **THEN** both use the checked started-time/session-ID keyset order, return identical standalone summaries and continuation behavior, and do not use offset pagination

#### Scenario: Catalog query absent from telemetry snapshot

- **WHEN** a persisted telemetry sample invalidates application state
- **THEN** neither host queries or serializes a session-summary or group collection for that state event, and the unchanged session-catalog revision remains available

#### Scenario: Grouping removed from native surfaces

- **WHEN** a backend is built from the canonical supported schema and exposes settings or control methods
- **THEN** group tables, linked-ride records, automatic-linking options, and group/unlink operations are absent on Apple and Android

#### Scenario: Cursor context mismatch

- **WHEN** a session-list cursor is malformed, rebound to another query shape, or issued before a newer catalog revision
- **THEN** both hosts reject it with the same bounded error and do not return a mixed page

### Requirement: Shared historical request implementation

The shared Rust server SHALL implement authenticated session-data requests over the production Rust SQLite reader.

#### Scenario: Execute the shared history pipeline

- **WHEN** an authenticated historical request is accepted
- **THEN** the shared owner SHALL validate the shared hand-written contract, acquire the requested published history revision and boundary, select only validated columns/ranges plus internal ride phase, stream ordered rows through an equivalent bounded configurable-gap first/minimum/maximum/last reducer, serialize the same explicit columnar response, and apply standard gzip encoding. Hosts SHALL contain no parallel SQL reader, reducer, compressor or frontend serializer; the contract, SQL, immutable vectors, mock and conformance enforce shared results.

#### Scenario: Equivalent historical query

- **WHEN** Apple and Android query equivalent stored rows with the same series, samples, or events request
- **THEN** they return semantically identical snapshots, columnar values, extrema, continuity segments, ordering, and continuation behavior

#### Scenario: Shared compression

- **WHEN** the frontend accepts gzip from either host
- **THEN** the shared server returns the same decoded contract using its bounded compressor through either host

#### Scenario: Backend ownership

- **WHEN** the WebView is destroyed, recreated, or aborts a query
- **THEN** native storage, active logging, snapshot publication, cancellation, recovery, and resource cleanup remain owned by the host backend

### Requirement: Historical reads do not obstruct persistence

The shared service SHALL resolve session metadata under only a short store synchronization boundary, then use a dedicated read-only/query-only connection, one per-session read lease, and an explicit bounded WAL read transaction for the scan.

#### Scenario: Bound reader concurrency and cleanup

- **WHEN** historical reads run alongside recording
- **THEN** historical work SHALL execute away from the loopback and session-writer executors, SHALL allow no more than two concurrent reads per shared service, SHALL remain cancellable throughout query/reduction/serialization, and SHALL release cursors, transactions, connections, reducers, and compression buffers after success, cancellation, disconnect, or serialization failure. The shared Rust reader SHALL provide connection-local SQLite interruption tied to request lifetime on both host families. Releasing cancelled work within 250 milliseconds and ordinary completion within two seconds on the reference devices SHALL be recorded performance targets, not correctness deadlines.

#### Scenario: Review an active long session

- **WHEN** a historical overview scans an active 150,000-sample session while another sample becomes due for persistence
- **THEN** the durable append remains within its existing bound and the query observes only its requested published snapshot

#### Scenario: Superseded zoom request

- **WHEN** repeated pan or pinch interactions cancel an older native query
- **THEN** the host requests immediate interruption, exposes no stale result, eventually releases every resource without accumulating jobs or silently pinning WAL, and records whether the cancellation-release target was met

#### Scenario: Loopback remains responsive

- **WHEN** a long query, gzip encoding, or client backpressure is active
- **THEN** control-plane requests and authoritative state publication do not wait for that historical work's executor

### Requirement: Historical readers coordinate with recovery, export, pruning, and deletion

Opening a historical request SHALL acquire a lease only while the catalog row is readable and not pending maintenance or deletion.

#### Scenario: Coordinate leases and maintenance

- **WHEN** a historical read overlaps storage maintenance
- **THEN** deletion and pruning SHALL wait for readers to release their leases before changing or removing SQLite files. Pruning SHALL prevent new leases before requesting cancellation from existing leases and remain visibly pending and cancellable during a slow release. Export, compaction, and recovery SHALL use the same file-lifecycle boundary wherever their snapshot or file operations could race a reader. Startup SHALL perform bounded integrity checks and reconcile catalog counts/boundaries/revisions from the authoritative marker before any recovered session can be queried.

#### Scenario: Delete during a historical read

- **WHEN** deletion begins while a completed-session query holds a read lease
- **THEN** no new query or export opens. Existing readers and exports may finish. The owner removes files after the last lease closes, regardless of elapsed time

#### Scenario: Interrupted catalog update

- **WHEN** startup finds a valid session marker newer than the denormalized catalog
- **THEN** recovery repairs the catalog before metadata or history exposes the session

#### Scenario: Catalog failure without process exit

- **WHEN** the session marker commits and the following catalog update fails
- **THEN** that session remains unpublished and dirty until marker reconciliation succeeds, and another append does not proceed against divergent metadata

#### Scenario: Failed reader cleanup

- **WHEN** a query fails after opening its WAL snapshot but before completing gzip output
- **THEN** a later append, export, deletion, and historical query all remain usable without leaked leases or SQLite resources

### Requirement: Indexed field-minimized historical access

The shared service SHALL map every stable contract field to its dedicated SQL column and SHALL parse `extension_json` at most once per row only when requested extensions are present.

#### Scenario: Select only requested history fields

- **WHEN** the service scans a published historical range
- **THEN** series scans and keyset sample/event pages SHALL constrain the published sequence and elapsed range, preserve `(elapsedMs, sequence)` order, and use representative checked query plans without an avoidable full-table sort. Metadata SHALL obtain available fields from bounded field-presence rows rather than scanning samples.

#### Scenario: Stable field query

- **WHEN** a series request asks for two stable fields from a complete-catalog session
- **THEN** the shared reader selects those two numeric columns plus ordering fields without decoding stable per-row JSON or unrequested telemetry

#### Scenario: Extension query

- **WHEN** a request asks for several valid extension fields
- **THEN** each selected row's bounded extension object is decoded no more than once and only the requested values reach the reducer

### Requirement: Shared ride pruning

The shared service SHALL implement the same cancellable one-ride and preview-bound batch prune operations over an exclusive per-session maintenance lease.

#### Scenario: Preserve atomic bounded pruning

- **WHEN** a session or batch is pruned
- **THEN** the selector SHALL retain field-presence and semantic source samples plus no more than eight ordinary real source rows per elapsed-zero-aligned bucket using the shared deterministic coverage rule. It SHALL stream one bucket with bounded native memory and place retained sequences in an indexed file-backed SQLite keep-set with bounded cleanup rather than an in-memory ride-sized collection. A per-ride logical prune SHALL be transactional, increment history revision, preserve original available fields/summaries/events/recorded count, update stored count and policy, and invalidate older readers and exports. Batch progress SHALL use a single bounded persisted job, stable keyset traversal over the frozen preview membership and per-ride atomic commits. A cancellable WAL checkpoint and incremental compaction SHALL be resumable and SHALL NOT make a committed logical prune appear failed solely because all free pages have not yet been reclaimed.

#### Scenario: Equivalent retained rows

- **WHEN** Apple and Android prune equivalent complete-catalog fixtures with the same target resolution
- **THEN** they retain identical source sequences, protected evidence, counts, policy, and next history revision

#### Scenario: Cancel during one ride

- **WHEN** cancellation is observed before a ride's logical prune commits
- **THEN** its transaction rolls back, all maintenance resources eventually release, and the prior history revision remains queryable

#### Scenario: Resume interrupted batch

- **WHEN** the process exits after one batch ride commits and before the next ride completes
- **THEN** startup uses marker revision and persisted keyset progress to avoid double-pruning, then waits for the user's explicit resume or stop decision before processing remaining rides. Recreating a WebView without restarting the process does not interrupt work

#### Scenario: Interrupted compaction

- **WHEN** logical pruning commits but incremental vacuum is cancelled or interrupted
- **THEN** retained history and its new revision remain valid while bounded state records reclamation pending for a later compaction attempt

#### Scenario: Pathological prune memory

- **WHEN** a ride contains far more raw rows than the target keep-set
- **THEN** native selector memory remains bounded by one bucket and field limits, temporary SQLite storage is cleaned after success/cancellation/failure, and no raw-sequence collection is retained in memory

### Requirement: Mirrored native location ownership

Apple and Android SHALL execute OS location acquisition, permission prompts and lifecycle capabilities. The shared service SHALL own capture eligibility, normalized permission-state interpretation, session-clock assignment, durable append, bounded reads, export and product lifecycle policy. Location adapters SHALL not depend on WebSocket, Svelte, or browser geolocation code.

#### Scenario: Native ownership

- **WHEN** the frontend WebView is destroyed or replaced
- **THEN** the process-owned shared service retains capture policy and recorder state while native adapters continue permitted OS acquisition

#### Scenario: Cross-platform result

- **WHEN** equivalent permission and provider fixtures are supplied to Apple and Android
- **THEN** both backends expose the same contract status, row shape, boundary semantics, and stable errors

### Requirement: Android background location service

Android SHALL extend the existing active-session foreground logging service with the required location foreground-service declaration, notification behavior, runtime permission flow, and settings fallback. Location capture SHALL remain tied to the authoritative active session and SHALL not create an independent logging service.

#### Scenario: Android background ride

- **WHEN** an authorized location-enabled board in `riding` is backgrounded
- **THEN** the existing foreground service remains eligible to receive and persist location updates and the next frontend connection recovers its state

#### Scenario: Android missing background authorization

- **WHEN** foreground location is allowed but background capability is not granted
- **THEN** the backend reports the bounded capability state and offers the Android settings path without stopping board telemetry logging

### Requirement: Apple Core Location lifecycle

The Apple backend SHALL use Core Location through the shared application service, declare the required iOS usage/background configuration, and map iOS/macOS authorization changes into the common contract. The iOS UI-server lifecycle SHALL not stop the native recorder when the app is backgrounded.

#### Scenario: iOS background capture

- **WHEN** an authorized location-enabled iOS ride enters the background
- **THEN** Core Location remains configured for the permitted background mode and native persistence continues independently of the WebView server

#### Scenario: iOS foreground-only grant

- **WHEN** an iOS ride has only foreground location authorization and enters the background
- **THEN** the Apple backend reports background capture unavailable while board logging continues

#### Scenario: macOS authorization

- **WHEN** macOS reports a location authorization change
- **THEN** the shared Apple service publishes the corresponding bounded status and starts/stops capture according to settings and session state

### Requirement: Non-browser mock seam

Mock and browser-development hosts SHALL expose deterministic location permission/status fixtures and session-data rows through the native contract seam. They SHALL not request browser geolocation or create platform-specific frontend permission branches.

#### Scenario: Deterministic mock

- **WHEN** conformance runs against the mock backend with location fixtures enabled
- **THEN** it receives repeatable permission transitions, location rows, gaps, and boundaries through the same contract as native targets

### Requirement: Shared saved and guest tracking policy

The shared service SHALL enforce one explicit tracking-mode policy on both hosts.

#### Scenario: Guard durable side effects

- **WHEN** a connection enters saved or guest tracking mode
- **THEN** the policy SHALL be selected before connection work begins, retained across reconnect and WebView recreation, and checked at every durable side-effect boundary including saved-device creation, Board Profile writes, controller preference or learned-hint writes, session creation/append/deletion, location recording, catalog revision changes, and exportable ride metadata. Saved mode SHALL use the existing durable owners; guest mode SHALL use bounded in-memory live state and perform none of those durable writes. The shared service SHALL not rely on frontend omission as the isolation mechanism.

#### Scenario: Saved native connection

- **WHEN** both native hosts receive saved connection intent
- **THEN** both create or use the saved board, run the existing durable session pipeline, and expose equivalent catalog and live state behavior

#### Scenario: Guest native connection

- **WHEN** both native hosts receive guest connection intent
- **THEN** both expose live telemetry through the same state contract while creating no saved device, profile write, controller hint, session row, location row, catalog revision, or durable ride metadata

#### Scenario: Guest reconnect and recreation

- **WHEN** a guest connection reconnects or its WebView is recreated
- **THEN** both hosts retain guest mode and bounded live state without promoting any in-memory data to persistence

#### Scenario: Native policy coverage

- **WHEN** a future durable write is added to the connection or telemetry lifecycle
- **THEN** it has one explicit saved/guest policy decision and cannot be reached from guest mode accidentally

### Requirement: Native board history projection

Apple and Android SHALL expose equivalent board-scoped session pages and bounded board summary projections from the existing saved-device/session catalog. Summary calculation SHALL use existing catalog/session data or bounded queries and SHALL not add a second aggregate persistence model. Guest activity SHALL be absent from every board projection.

#### Scenario: Equivalent board history

- **WHEN** both hosts contain equivalent sessions for two saved boards
- **THEN** each returns the same board-filtered ordering, summary values, cursor behavior, and catalog revision semantics

#### Scenario: Board deletion or pruning

- **WHEN** a session is deleted or pruned
- **THEN** the owning board's next summary and history query reflect the authoritative catalog without stale guest or deleted rows

#### Scenario: Empty board history

- **WHEN** a saved board has no retained sessions
- **THEN** both hosts return a bounded empty board history and zero-or-unknown summary values according to the shared contract, without creating placeholder sessions

### Requirement: Native board identity, archive, and forget parity

The shared Rust service selected by Apple and Android SHALL derive the same versioned stable opaque board identity from the same meaningful VESC identity, keep raw firmware and local platform identifiers out of portable archives, and allow imported boards to exist with a nullable local platform association.

#### Scenario: Preserve portable board associations

- **WHEN** a board archive is imported
- **THEN** archive import SHALL merge sessions into a matching `deviceHistoryId` or create a configurable board entry before attaching them.

#### Scenario: Cross-platform board identity

- **WHEN** equivalent VESC identity data is observed by Apple and Android
- **THEN** both hosts resolve the same stable opaque board identity without exposing the raw identifier

#### Scenario: Imported board without discovery

- **WHEN** either host imports an archive for a board with no local platform association
- **THEN** the board appears in Sessions, remains configurable, and does not become connectable until Home discovers and explicitly saves a matching board

#### Scenario: Forget parity

- **WHEN** an inactive board is forgotten on either host
- **THEN** both hosts follow the [shared deletion and cleanup rules](../backend-contract/spec.md#requirement-irreversible-saved-board-deletion)

### Requirement: Shared BMS ownership

The shared Rust service SHALL compose focused owners for connection-wide VESC request scheduling, common and hardware-specific firmware identity parsing, auxiliary-node discovery, bounded BMS values decoding, and slow BMS polling. Application coordination SHALL remain above protocol routing and Bluetooth, and no BMS protocol owner SHALL depend on WebSocket, frontend, persistence, or view code.

#### Scenario: Cross-platform source layout

- **WHEN** a maintainer traces BMS discovery or decoding on either backend
- **THEN** the native adapter points to its shared Rust owner with equivalent bounds and state transitions

#### Scenario: One write owner

- **WHEN** controller and BMS work both need the VESC stream
- **THEN** both hosts use the shared connection-wide scheduler rather than writing from independent polling timers

#### Scenario: Hand-written contract mapping

- **WHEN** native BMS state is serialized for the frontend
- **THEN** the shared server explicitly maps every bounded contract field with equivalent null, unit, array, and status semantics and no generated API layer

### Requirement: Native lifecycle and privacy boundary

The process-owned shared service SHALL continue auxiliary discovery and BMS polling while the frontend is disposable and while background execution is permitted, cancel every BMS generation and queued request on connection replacement, and exclude BMS UUIDs and full BMS telemetry from ordinary logs and ride storage. [Support diagnostics](../support-diagnostics/spec.md#requirement-privacy-by-construction) govern discovery packets on both hosts.

#### Scenario: WebView disposal

- **WHEN** the frontend is destroyed while a selected BMS remains attached
- **THEN** native polling continues where the OS permits and a replacement frontend recovers the latest authoritative BMS state

#### Scenario: Connection generation changes

- **WHEN** disconnect, reconnect, preference change, or device replacement invalidates auxiliary work
- **THEN** late callbacks and queued work from the older generation cannot select a route or publish a snapshot

#### Scenario: Ordinary host logs

- **WHEN** the host logs BMS discovery, polling, a timeout or malformed input
- **THEN** logs retain only bounded high-level route/status codes and do not contain UUIDs, full cell arrays, or complete raw telemetry frames

### Requirement: Shared Refloat configuration ownership

The shared Rust service SHALL compose focused owners for custom-schema chunk assembly, bounded Qt/zlib and XML decoding, normalized schema validation, CRC32C signature construction, typed value encoding/decoding, configuration operation lifecycle, and exact-version saved-configuration persistence.

#### Scenario: Keep mutation and schema ownership shared

- **WHEN** a configuration operation is executed
- **THEN** protocol owners SHALL depend only on VESC framing/routing and configuration models; one application-level mutation coordinator SHALL own authorization, exclusivity, and scheduler submission for semantic controls, configuration writes, and Tune apply; no feature owner may retain a parallel write path. Storage SHALL own schema cache and Tunes; loopback serialization SHALL expose only normalized bounded contract values. Frontend code MUST NOT parse device XML, compute wire signatures, choose routes/commands, or persist authoritative Tunes.

#### Scenario: Locate schema codec

- **WHEN** a developer changes ConfigParams parsing or a VESC value encoding
- **THEN** the focused Rust codec and shared golden vectors are available under their owning Refloat/VESC components

#### Scenario: Disposable WebView

- **WHEN** the frontend is recreated during schema loading or after saved configurations exist
- **THEN** native connection, operation, cache, and durable Tune ownership remain intact and are recovered through authenticated contract methods

#### Scenario: Mirrored flywheel boundary

- **WHEN** either native backend observes flywheel mode
- **THEN** its shared coordinator invalidates configuration current state and rejects every device mutation except eligible flywheel disable with behavior equivalent to the other backend

#### Scenario: Storage compatibility

- **WHEN** configuration persistence changes
- **THEN** canonical SQL and supported upgrades preserve baseline data; only recognised pre-baseline owned development layouts are eligible for reset

#### Scenario: Bounded schema parsing

- **WHEN** shared code decompresses and parses a schema
- **THEN** the maintained locked Rust codec enforces its XML/zlib bounds without a separate host parser

### Requirement: Native startup presentation

Each supported host SHALL use its platform's normal launch and window presentation with an application-themed canvas. It SHALL NOT introduce a second splash screen, minimum splash duration, or startup visibility gate dependent on Bluetooth, backend connection, or telemetry readiness. Native theme changes SHALL be reflected in current and subsequently recreated host surfaces.

#### Scenario: Cold launch without a connected device

- **WHEN** the application launches with Bluetooth unavailable or no device connected
- **THEN** frontend content can become visible without waiting for device discovery or connection
- **AND** the native canvas remains consistent with the selected appearance during document loading

#### Scenario: Desktop window reopen

- **WHEN** the desktop window is closed and reopened while the application remains running
- **THEN** the new window and web canvas use the current application appearance
- **AND** the existing application service remains the sole runtime owner

### Requirement: Startup presentation through frontend lifecycle

Normal frontend absence during backgrounding or reconstruction SHALL preserve an application-themed surface without displaying a startup error. Existing recovery and teardown behavior SHALL retain native service/session ownership. Presentation callbacks and observers SHALL remain bounded by their owner lifetimes and SHALL NOT accumulate across repeated recreation.

#### Scenario: Return after frontend disposal

- **WHEN** the application returns to the foreground after its frontend was disposed
- **THEN** the recreated view presents the current appearance without a transient loading/error screen
- **AND** ongoing native session and connection state is preserved according to existing lifecycle policy

#### Scenario: Retained frontend resumes

- **WHEN** the application resumes with its frontend retained and system appearance changed while backgrounded
- **THEN** system-selected appearance updates while an explicit app preference remains unchanged

#### Scenario: Existing renderer recovery

- **WHEN** an existing host recovery path replaces a terminated web renderer
- **THEN** the replacement uses the current appearance and existing service owner
- **AND** no startup mask hides the recovered content or existing failure presentation

#### Scenario: Repeated frontend recreation

- **WHEN** the frontend is recreated repeatedly
- **THEN** theme observers, presentation callbacks and native view resources do not grow with recreation count

### Requirement: Startup failures remain distinguishable and visible

Startup presentation SHALL distinguish normal frontend absence from an actual startup failure. It SHALL NOT hide existing native or frontend error presentation behind a loading surface or wait indefinitely for a new startup-ready signal.

#### Scenario: Native frontend startup fails

- **WHEN** the iOS host cannot start its loopback frontend while the app is active
- **THEN** it shows a startup error rather than normal loading presentation
- **AND** successful activation through the existing lifecycle path clears the stale error

#### Scenario: Failure while backgrounded

- **WHEN** the frontend is absent during backgrounding or foreground reconstruction without a recorded startup failure
- **THEN** the host does not display a startup error

#### Scenario: Web load or connection fails

- **WHEN** document navigation or the frontend's backend connection fails
- **THEN** startup styling does not obscure the existing platform or frontend error/recovery behavior
- **AND** presentation adds no unbounded retry or wait-for-connectivity loop

### Requirement: Bounded iOS background reconnect presentation

iOS SHALL retain an existing Live Activity for at most a short grace period after observing background connection loss while execution is available. It SHALL remove it at grace expiry or earlier when background execution is denied or expires. Presentation cleanup SHALL preserve backend reconnect and ride-resume policy. Abrupt termination before cleanup is outside this guarantee.

#### Scenario: Brief loss recovers

- **WHEN** the board reconnects within the background grace period
- **THEN** the same activity resumes readings and the cleanup execution allowance is released

#### Scenario: Board stays unavailable

- **WHEN** background reconnect reaches its grace deadline
- **THEN** the activity is immediately removed and its execution allowance is released while backend reconnect remains independent

#### Scenario: Execution unavailable

- **WHEN** extra background execution is denied or expires during the grace period
- **THEN** cleanup is requested immediately without waiting for the backend reconnect timeout

#### Scenario: Foreground transition

- **WHEN** the app backgrounds with an existing reconnecting activity
- **THEN** the bounded grace period begins
- **WHEN** the app returns to the foreground before grace expiry
- **THEN** the background cleanup allowance is released and normal foreground reconnect presentation continues

#### Scenario: Reconnect after presentation ended

- **WHEN** the board reconnects after background presentation cleanup
- **THEN** backend operation can resume but the activity remains absent until the app is foregrounded and connected

#### Scenario: Repeated lifecycle and replacement

- **WHEN** connection generations change, a person dismisses the activity, or repeated lifecycle notifications arrive
- **THEN** cleanup work remains bounded, old expiration callbacks cannot end a replacement activity, and duplicate notifications do not extend the grace deadline

### Requirement: iOS Live Activity Refloat actions

The Lock Screen and expanded Dynamic Island SHALL offer the opposite Refloat package action only for a fresh, eligible stopped or disabled board. The app SHALL bind the requested direction to the current connection, revalidate it through the shared Refloat controls, and display changes only from confirmed telemetry. Compact and minimal presentations SHALL remain informational.

#### Scenario: Stopped board

- **WHEN** a rider taps Disable on an eligible stopped board
- **THEN** the activity warns that balancing will be disabled and requires explicit confirmation before submitting
- **AND** cancellation or expiry sends nothing

#### Scenario: Disabled board

- **WHEN** a rider taps Enable on an eligible disabled board
- **THEN** the app requests enablement without requiring the dashboard and waits for telemetry before showing an enabled state

#### Scenario: Unavailable controls

- **WHEN** riding, starting, reconnecting, stale, incompatible or busy
- **THEN** the activity keeps informational content without an actionable control, including the existing riding load and metrics

#### Scenario: Outdated interaction

- **WHEN** a tap or confirmation arrives after loss of eligibility, connection replacement, activity dismissal or a prior submission
- **THEN** it cannot write to a different connection, reverse a previous request or bypass mutation safeguards

#### Scenario: Riding begins during a pending read

- **WHEN** a telemetry response reports riding while a package disable request waits behind that read
- **THEN** the shared scheduler cancels the queued control before transmission and clears pending state

### Requirement: Android ride notification Refloat actions

Android SHALL offer Refloat controls on the current ride notification only while the shared service authorizes the corresponding action. Changes SHALL require an unlocked device and use the existing shared control path. The notification SHALL retain the independent Disconnect action and work without Live Update promotion.

#### Scenario: Stopped board

- **WHEN** a rider taps Disable for an eligible stopped board
- **THEN** the notification warns that balancing will be disabled and offers Cancel and Confirm for ten seconds
- **AND** only a fresh Confirm may request disablement, while Cancel or expiry sends nothing

#### Scenario: Disabled board

- **WHEN** a rider taps Enable for an eligible disabled board
- **THEN** the notification requests enablement without opening the dashboard and reflects the result only from telemetry

#### Scenario: Revoked or repeated tap

- **WHEN** a tap is repeated or arrives after dismissal, disconnection, connection replacement, loss of eligibility or service recreation
- **THEN** it cannot submit a control or confirm another interaction

#### Scenario: Informational presentation

- **WHEN** riding, starting, reconnecting, stale, incompatible or busy
- **THEN** the notification retains existing status or riding metrics without Refloat actions
- **AND** Disconnect retains its stop and disconnect behavior

### Requirement: Saved appearance before frontend startup

Native-served HTML SHALL carry the current saved theme and accent before frontend scripts run. The first canvas SHALL use those preferences, resolving system theme against current appearance. Browser storage SHALL remain an optional hint and SHALL NOT override embedded saved appearance.

#### Scenario: A new origin has no cached preference

- **WHEN** the assigned port changes and saved preferences differ from defaults or system appearance
- **THEN** the initial frontend canvas and subsequent app startup use the saved theme and accent without an intermediate default flash

#### Scenario: Preferences change before frontend recreation

- **WHEN** saved appearance changes and the HTML is requested again
- **THEN** that response carries the current saved values rather than listener-start values
