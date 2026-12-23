## MODIFIED Requirements

### Requirement: Privacy by construction

Diagnostics SHALL use bounded fields and classified payloads. Only classified discovery payloads SHALL retain raw hardware UUIDs, firmware text and CAN forwarding headers. Diagnostics SHALL exclude coordinates, traveled routes, Bluetooth identifiers, credentials, paths and raw errors. Board and Tune IDs, custom board names and saved Tune names are permitted. Exports SHALL use report-local correlation and relative times. Sharing SHALL be manual.

#### Scenario: Adversarial private values

- **WHEN** Bluetooth names, OS errors, frontend errors or location-bearing or unclassified protocol responses contain private sentinel strings, coordinates, credentials or control characters
- **THEN** neither local diagnostic records, prepared summary, ZIP, filename nor GitHub URL contains those values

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

Settings and error surfaces SHALL share one desktop and touch export control without a visible preview, incident picker or additional controls. Export text SHALL disclose saved board and Tune names and identifiers, discovery identifiers, firmware details, privacy exclusions, manual GitHub attachment and public visibility. Reports SHALL disclose capture limits. The backend SHALL support clearing diagnostic data while preserving product data, active native file presentation and external copies.

#### Scenario: Primary pointer and keyboard activation

- **WHEN** a user activates a reporting control with a primary pointer or keyboard
- **THEN** the action occurs once; non-primary activation and cancelled gestures do not trigger it

#### Scenario: Clear while recording

- **WHEN** the user clears diagnostics during a ride
- **THEN** retained journal/incidents and unpresented prepared reports are cleared while recording, connections and product revisions remain unchanged; later events can begin new diagnostics

### Requirement: Trace Tune review decisions

Diagnostics SHALL record bounded Tune confirmation starts, reasons for stopping or invalidation, submission and outcome, and recovery match results using only closed events. Unavailable selections SHALL identify failed checks even without submission. Reports SHALL exclude saved Tune values, descriptions and arbitrary input text.

#### Scenario: Late recovery

- **WHEN** a check follows an unconfirmed application during incident coalescing
- **THEN** the outcome remains eligible for export within the existing incident bounds even after the detailed capture window closes

#### Scenario: Confirmation stops before submission

- **WHEN** the UI cannot settle the confirming read
- **THEN** the report identifies the timeout without claiming a write occurred

## ADDED Requirements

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
