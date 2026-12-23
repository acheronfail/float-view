## MODIFIED Requirements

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

### Requirement: Single-button reporting

Settings and error surfaces SHALL share a single desktop and touch export control without a preview or incident picker. Disclose board, Tune and Bluetooth names and IDs, Tune values, discovery IDs, firmware details, error messages and stacks, exclusions and manual public GitHub attachment. Reports SHALL disclose capture limits. The backend SHALL support clearing diagnostics while preserving product data, active file presentation and external copies.

#### Scenario: Primary pointer and keyboard activation

- **WHEN** a user activates a reporting control with a primary pointer or keyboard
- **THEN** the action occurs once; non-primary activation and cancelled gestures do not trigger it

#### Scenario: Clear while recording

- **WHEN** the user clears diagnostics during a ride
- **THEN** retained journal/incidents and unpresented prepared reports are cleared while recording, connections and product revisions remain unchanged; later events can begin new diagnostics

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
