# Support Diagnostics Delta

## MODIFIED Requirements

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

### Requirement: Privacy by construction

Diagnostics SHALL use bounded fields and classified payloads. Discovery packets MAY include hardware identities, firmware text and CAN forwarding headers. Other records SHALL exclude those fields. Diagnostics SHALL exclude coordinates, traveled routes, Bluetooth identifiers, nicknames, credentials, paths and raw errors. Exports SHALL use report-local correlation and relative times. Sharing SHALL be manual.

#### Scenario: Adversarial private values

- **WHEN** device names, firmware text, OS errors, frontend errors or location-bearing or unclassified protocol responses contain private sentinel strings, coordinates, credentials or control characters
- **THEN** neither local diagnostic records, prepared summary, ZIP, filename nor GitHub URL contains those values

#### Scenario: Useful hardware model

- **WHEN** a device or firmware reports arbitrary model text
- **THEN** structured compatibility context retains only recognized normalized model/version or bounded structural facts and represents unrecognized text as unknown

#### Scenario: Uncorrelated reports

- **WHEN** reports are prepared separately for the same controller
- **THEN** their correlation fields contain no stable device alias or digest

#### Scenario: Authorized technical content

- **WHEN** configuration work or telemetry exchanges are captured
- **THEN** configuration values and actual schema identities, decoded non-location telemetry and classified packet bytes are available within unchanged event/report bounds with explicit fragment offsets and truncation disclosure

#### Scenario: Packet privacy boundary

- **WHEN** packets outside discovery contain CAN wrappers, location fields or unclassified contents
- **THEN** excluded fields are redacted or that raw packet is omitted with a closed reason; arbitrary unknown bytes are never dumped, and available decoded non-location telemetry remains eligible

#### Scenario: Controller discovery traffic

- **WHEN** the app sends or receives controller or auxiliary firmware, CAN inventory, controller CAN-ID verification or Refloat identity packets
- **THEN** the diagnostic report retains the exact classified payload bytes, including outgoing CAN forwarding headers and included firmware fields, within the existing packet and report bounds

#### Scenario: Recognized reply does not match a pending discovery request

- **WHEN** a recognized discovery reply arrives with the wrong command or reports another CAN ID during verification
- **THEN** its bytes and unexpected outcome are recorded against the pending request without completing that request

### Requirement: Single-button reporting

Settings and error surfaces SHALL share one desktop and touch export control without a visible preview, incident picker or additional controls. Export text SHALL disclose discovery identifiers, firmware details, privacy exclusions, manual GitHub attachment and public visibility. Reports SHALL disclose capture limits. The backend SHALL support clearing diagnostic data while preserving product data, active native file presentation and external copies.

#### Scenario: Primary pointer and keyboard activation

- **WHEN** a user activates a reporting control with a primary pointer or keyboard
- **THEN** the action occurs once; non-primary activation and cancelled gestures do not trigger it

#### Scenario: Clear while recording

- **WHEN** the user clears diagnostics during a ride
- **THEN** retained journal/incidents and unpresented prepared reports are cleared while recording, connections and product revisions remain unchanged; later events can begin new diagnostics
