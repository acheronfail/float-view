# Support Diagnostics Specification

## Purpose

Let users preserve useful local failure context and deliberately share a bounded diagnostic report through public GitHub issues.

## Requirements

### Requirement: Collection independent of recording

The process-owned service SHALL collect structured diagnostics before discovery and connection, independently of recording, tracking mode and disposable frontend lifetime. Diagnostic collection SHALL NOT create a saved board, ride, location record or session catalog entry.

#### Scenario: Initial identification fails

- **WHEN** a connection fails before firmware identification or session creation
- **THEN** its setup timeline and bounded failure reason are available for incident capture and export without a recording

#### Scenario: Guest or discarded provisional session

- **WHEN** a guest connection fails or an unretained saved-mode session is deleted
- **THEN** diagnostics may retain classified packets and non-location telemetry under their own retention policy without creating guest ride history or retaining the deleted session

#### Scenario: Frontend recreation

- **WHEN** a WebView is recreated during a connection or capture
- **THEN** collection continues where OS execution is permitted and the replacement frontend can list existing incidents

### Requirement: Structured failure context

Reports SHALL include available app/build/channel, platform/OS/model, compatibility and configuration-schema facts, connection stages, request outcomes/timings, protocol failure categories, lifecycle/permission states, queue/loss metrics and storage/UI failure codes. Unknown facts SHALL remain unknown. Every event SHALL identify its process run, connection generation and operation when applicable.

#### Scenario: Unsupported firmware

- **WHEN** discovery observes unsupported firmware or an unaudited schema
- **THEN** the report includes bounded validated version/schema facts, the discovery stage and rejection category without fabricating motor or battery identity

#### Scenario: Reconnect and stale callback

- **WHEN** an old callback arrives after a replacement connection starts
- **THEN** diagnostics distinguish generations and identify the ignored callback without attributing it to the replacement controller

#### Scenario: Decode failure

- **WHEN** a response fails framing, CRC, extent, layout or value validation
- **THEN** diagnostics include available command kind, byte count and closed failure category while preserving any classified discovery payload covered by Privacy by construction

#### Scenario: Candidate build identity

- **WHEN** a store archive is built from a numbered release candidate
- **THEN** its diagnostic report retains the full candidate tag and candidate channel while Apple's marketing version remains numeric

#### Scenario: Small timing samples and scheduler outcomes

- **WHEN** timing summaries have one or two observations or a request completes without a response
- **THEN** nearest-rank p50/p95 remain ordered within the maximum and every closed scheduler outcome, including sent-only/queue-full/stale, is preserved

#### Scenario: Independent connection generation namespaces

- **WHEN** the controller protocol generation changes within a transport connection
- **THEN** request and activation records retain distinct transport and application generation fields, independently rebased for export, without conflating equal numeric values across namespaces

### Requirement: Automatic and manual incidents

The service SHALL capture up to 30 seconds of available recent events and up to 10 seconds of subsequent events around detected connection, protocol, configuration, storage or UI failures and a manual problem mark. Reports SHALL disclose clipping, coalescing and interrupted capture. Repeated automatic failures SHALL be coalesced within 60 seconds; manual capture SHALL admit at most one new incident per 10 seconds.

#### Scenario: Undetected visible problem

- **WHEN** the backend receives a manual capture request without a detected error
- **THEN** the service captures current bounded context and returns an incident identifier without requiring an error or active controller

#### Scenario: Error storm

- **WHEN** repeated failures occur within the automatic coalescing interval
- **THEN** occurrence counts and the latest reason are retained within bounds without allocating another incident for every failure

#### Scenario: Background or process interruption

- **WHEN** background suspension, shutdown or process death prevents completion of the subsequent-event window
- **THEN** committed context remains readable after restart and the incident reports its incomplete window without starting background execution solely to finish diagnostics

### Requirement: Bounded retention and nonblocking failure

Diagnostic journal and incident files SHALL occupy at most 8 MiB, retain at most ten incidents of at most 1 MiB each and 3 MiB combined, and expire records after seven days. In-memory recent context SHALL contain at most 256 events of at most 1,024 bytes each. Work queues, retries and waits SHALL have numeric limits. Saturation or diagnostic I/O failure SHALL NOT block Bluetooth, telemetry or product persistence.

#### Scenario: Retention limit

- **WHEN** a new incident exceeds the retained count or byte budget
- **THEN** oldest eligible diagnostic data is evicted deterministically and losses are disclosed without deleting product records or user-exported files

#### Scenario: Saturated or unavailable writer

- **WHEN** diagnostic storage is full, locked, protected or unavailable, or the queue fills
- **THEN** collection degrades boundedly, reports its availability/loss counters where possible, and does not recursively log its own failure

#### Scenario: Diagnostic corruption

- **WHEN** a diagnostic file is malformed or has an unsupported version
- **THEN** supported product data and the unrecognized file remain untouched, collection/export reports the limitation, and no compatibility reset occurs

#### Scenario: Ten incident retention across restarts

- **WHEN** ten incidents fit within the existing byte budget and the app restarts
- **THEN** all ten remain available until expiry or eviction, and an eleventh evicts the oldest eligible incident

### Requirement: Privacy by construction

Diagnostics SHALL use bounded fields, relative times and report-local correlation. Only classified discovery payloads SHALL retain raw hardware UUIDs, firmware text and CAN headers. Diagnostics SHALL exclude routes, coordinates, credentials and private filesystem paths. They SHALL retain available error messages and stacks, Bluetooth identifiers and advertised names for connection attempts, board and Tune IDs and names. Sharing SHALL be manual.

#### Scenario: Connection attempt fails

- **WHEN** a connection fails before controller identification
- **THEN** diagnostics retain the attempted device identifier and available advertised name, excluding devices seen only in scans

#### Scenario: Error details

- **WHEN** an exception includes a stack with application URLs and a launch token
- **THEN** bounded message and stack details including application source locations survive export with token values removed

#### Scenario: Adversarial private values

- **WHEN** errors include credential parameters, private paths or GPS coordinates, or a location-bearing or unclassified packet contains private data
- **THEN** those values are excluded from diagnostic records, prepared summaries, ZIPs, filenames and GitHub links

#### Scenario: Useful hardware model

- **WHEN** a device or firmware reports arbitrary model text
- **THEN** structured compatibility fields use recognized models, versions or bounded structural facts and mark unknown text as unknown. The original discovery payload remains intact within capture limits

#### Scenario: Uncorrelated reports

- **WHEN** reports are prepared separately for the same controller
- **THEN** their run and generation fields are report-local. Saved board and Tune identities may repeat. The same hardware UUID may appear in both discovery payloads

#### Scenario: Authorized technical content

- **WHEN** configuration work or telemetry exchanges are captured
- **THEN** configuration values with nonempty text redacted, actual schema identities, decoded non-location telemetry and classified packet bytes are available within unchanged event/report bounds with explicit fragment offsets and truncation disclosure

#### Scenario: Packet privacy boundary

- **WHEN** packets outside discovery contain CAN wrappers, location fields or unclassified contents
- **THEN** excluded fields are redacted or that raw packet is omitted with a closed reason; arbitrary unknown bytes are never dumped, and available decoded non-location telemetry remains eligible

#### Scenario: Controller discovery traffic

- **WHEN** the app sends or receives controller or auxiliary firmware, CAN inventory, controller CAN-ID verification or Refloat identity packets
- **THEN** local diagnostics and the exported ZIP retain the exact classified payload bytes, including controller and BMS UUIDs, firmware text and outgoing CAN forwarding headers, within packet and report bounds

#### Scenario: Recognized reply does not match a pending discovery request

- **WHEN** a recognized discovery reply arrives with the wrong command or reports another CAN ID during verification
- **THEN** its bytes and unexpected outcome are recorded against the pending request without completing that request

### Requirement: Immutable report preparation and export

The export flow SHALL automatically prepare an immutable report for the current context together with the newest retained incident if available, then export exactly that report as a ZIP of at most 5 MiB. The ZIP SHALL contain only `report.md`, `events.jsonl` and `manifest.json`, including diagnostic format version, report ID, capture bounds, omissions, loss counts and completeness. Full recording archives SHALL NOT be embedded.

#### Scenario: Context changes after preparation

- **WHEN** new failures occur after a report is prepared
- **THEN** export uses the prepared report without silently adding subsequent events or another controller's context

#### Scenario: Report expired or cleared

- **WHEN** export names an expired, cleared or foreign prepared-report identifier
- **THEN** it fails with a stable bounded error and requires fresh preparation rather than substituting current context

#### Scenario: Export with product storage failure

- **WHEN** the service is running but session creation, catalog work or ride export fails
- **THEN** diagnostic preparation and staging can proceed through independent diagnostic storage if that storage is available

#### Scenario: Partial export or frontend loss

- **WHEN** preparation/export fails, is cancelled or loses its requesting frontend
- **THEN** partial staging is reclaimed within bounded limits; an already presented file remains valid until native completion or bounded abandonment

#### Scenario: Current context contains configuration contents

- **WHEN** a current-context export is prepared while configuration is available and no error incident was captured
- **THEN** the immutable report includes the current permitted configuration contents and schema identity without creating an incident or changing product state

### Requirement: Single-button reporting

Settings and error surfaces SHALL share a single desktop and touch export control without a preview or incident picker. Disclose board, Tune and Bluetooth names and IDs, Tune values, discovery IDs, firmware details, error messages and stacks, exclusions and manual public GitHub attachment. Reports SHALL disclose capture limits. The backend SHALL support clearing diagnostics while preserving product data, active file presentation and external copies.

#### Scenario: Primary pointer and keyboard activation

- **WHEN** a user activates a reporting control with a primary pointer or keyboard
- **THEN** the action occurs once; non-primary activation and cancelled gestures do not trigger it

#### Scenario: Clear while recording

- **WHEN** the user clears diagnostics during a ride
- **THEN** retained journal/incidents and unpresented prepared reports are cleared while recording, connections and product revisions remain unchanged; later events can begin new diagnostics

### Requirement: Manual GitHub reporting instructions

After export, the flow SHALL explain where and how users can manually report a reproducible bug and attach the ZIP on the repository's GitHub Issues page. It SHALL explain public visibility and checking existing issues. It SHALL NOT prefill issues, launch an issue composer, upload files, submit issues or require app-held GitHub credentials.

#### Scenario: Manual bug report

- **WHEN** a user finishes exporting diagnostics
- **THEN** instructions identify the public repository Issues page and explain checking duplicates, writing reproduction steps and expected/actual behavior, adding optional hardware details and manually attaching the ZIP; any link opens only the Issues list

#### Scenario: Browser or sign-in unavailable

- **WHEN** the browser cannot open GitHub or the user cannot sign in
- **THEN** the exported ZIP remains usable and no diagnostic upload is attempted

### Requirement: Supported data compatibility

Diagnostic storage and ZIP manifests SHALL use version 2 independently of owned product storage and portable session archive versions. New collection SHALL NOT rewrite supported catalogs, session schemas, historical diagnostic rows or archives. Frozen baseline fixtures and existing imports SHALL remain supported without a reset or pre-baseline recovery path.

#### Scenario: Upgrade and reopen

- **WHEN** this feature opens a supported baseline catalog and imports a baseline recording
- **THEN** product records and historical diagnostic rows retain their existing semantics and independently owned diagnostic storage remains separate from product records

#### Scenario: Restartable diagnostic format upgrade

- **WHEN** supported version-1 diagnostics are opened by the version-2 collector or an upgrade is interrupted
- **THEN** existing incident and journal contents are preserved through an explicit restartable marker transition; unknown markers, corrupt data and operational errors preserve files and fail actionably

### Requirement: Explain configuration operation failures

Configuration and control diagnostics SHALL retain admission, completion and rejection context: failure layer/category, authoritative write blocker, readiness, pending work, revision and identity match facts, and transport/application correlation when available. Context SHALL be captured at the operation boundary with permitted technical contents, subject to Privacy by construction. Public error behavior and mutation authorization SHALL remain unchanged.

#### Scenario: Rejected configuration write

- **WHEN** a write is rejected by readiness, safety, pending work, identity or revision checks
- **THEN** diagnostics distinguish those conditions using closed codes and structural facts from that attempt, including missing or unknown facts

#### Scenario: Accepted operation fails later

- **WHEN** admitted configuration work fails during scheduling, acknowledgement, readback, timeout or connection replacement
- **THEN** diagnostics retain its bounded correlation, available failure category and completion outcome so rejection can be distinguished from a failed accepted operation

#### Scenario: Coalesced late rejection

- **WHEN** a rejection joins an incident after its subsequent-event window closes
- **THEN** its failure context remains in the exported incident within existing event and byte bounds, without reopening the window

#### Scenario: Private request inputs

- **WHEN** device identities, credentials or unrelated unrecognized input fields contain private text
- **THEN** failure records and exported ZIPs retain permitted technical content while preserving the remaining privacy exclusions

#### Scenario: Audited prerelease context

- **WHEN** a connected controller reports an audited stable, beta2 or beta3 Refloat release
- **THEN** diagnostic compatibility context retains numeric version components and its closed release suffix without accepting arbitrary firmware text

#### Scenario: Observed schema rejected for admission

- **WHEN** a structurally valid schema fails audited configuration admission
- **THEN** diagnostics retain its observed fingerprint and wire signature without granting write authority or retaining untrusted schema text

### Requirement: Trace Tune review decisions

Diagnostics SHALL record bounded Tune confirmation starts, reasons for stopping or invalidation, submission and outcome, and recovery match results using only closed events. Unavailable selections SHALL identify failed checks even without submission. Reports SHALL include the saved values of listed Tunes under configuration text redaction rules and exclude descriptions and unrelated input text.

#### Scenario: Compare a saved Tune with current settings

- **WHEN** a report is prepared with saved Tunes
- **THEN** the report includes their field values as of preparation, independently of compatibility, and discloses clipping or unavailable data

#### Scenario: Late recovery

- **WHEN** a check follows an unconfirmed application during incident coalescing
- **THEN** the outcome remains eligible for export within the existing incident bounds even after the detailed capture window closes

#### Scenario: Confirmation stops before submission

- **WHEN** the UI cannot settle the confirming read
- **THEN** the report identifies the timeout without claiming a write occurred

#### Scenario: Unconfirmed application during an earlier incident

- **WHEN** a Tune write is unconfirmed during coalescing
- **THEN** available BLE chunk submission and completion records, write acknowledgement, verification, timings and recovery outcomes remain exportable within existing bounds with explicit clipping

#### Scenario: Expected CAN scan latency

- **WHEN** a CAN scan completes within its deadline
- **THEN** normal scan duration alone does not trigger a request delay incident and timings remain recorded
- **AND** scan timeouts and unrelated slow requests remain reportable

### Requirement: Explain Refloat compatibility

Reports SHALL retain connection-specific Refloat version, suffix classification, available Git hash, schema identity, field count, source, recognition, read and write eligibility and blockers independently of event clipping. Reports SHALL include bounded saved Tune identities, names, counts and authoritative compatibility reasons. Missing facts and truncation SHALL be explicit.

#### Scenario: Same badge with different layouts

- **WHEN** saved Tunes share a minor version but differ in wire signature or schema
- **THEN** the report explains each comparison including audited aliases and preserves the selected board identity without changing eligibility

#### Scenario: Custom schema

- **WHEN** a schema is unfamiliar
- **THEN** report a bounded structural comparison with validated field names, counts, reference identity and confidence or explicit unavailability without XML

#### Scenario: Old clipped incident

- **WHEN** a clipped incident is exported after reconnect, restart or disconnection
- **THEN** its original facts remain separate from preparation-time facts, permitted configuration values and recent events by source, age, run and connection generations, including when historical evidence is missing

#### Scenario: Riding state

- **WHEN** sampled telemetry reports riding or stationary
- **THEN** both boolean states survive export
