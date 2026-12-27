## MODIFIED Requirements

### Requirement: Compact confirmed recording breaks

Ride charts SHALL collapse only recorded breaks longer than 60 seconds into narrow dashed separators with visible labels and accessible original elapsed endpoints and missing durations. Traces SHALL remain disconnected. Field charts, markers, fault markers, inspection, selections, zoom and pan SHALL share the same time mapping, preserving original elapsed timestamps in labels, requests and map synchronization.

#### Scenario: Pause evidence

- **WHEN** a recorded break lasts 60 seconds or less, including a deliberate pause
- **THEN** its original width and disconnected traces remain without a separator
- **AND** duration and telemetry never establish intent or change the saved reason

#### Scenario: Rest within a ride

- **WHEN** a ride includes a persisted deliberate pause longer than 60 seconds
- **THEN** charts replace its empty width with a Paused separator
- **AND** inspection on either side reports original ride times without connecting the traces

#### Scenario: Automatic or unknown interruption

- **WHEN** a recording boundary spans more than 60 seconds after connection loss or with an unknown or absent reason
- **THEN** charts replace its empty width with a Disconnected separator
- **AND** a session with a brief battery check before the interruption opens at full range with both recorded segments and no automatic zoom

#### Scenario: Short unconfirmed delay

- **WHEN** samples have a timing delay, missing values or stationary time without a recording boundary
- **THEN** their original width and existing trace breaks remain without a separator regardless of duration

#### Scenario: Interactions and filters

- **WHEN** the user inspects, selects, zooms, pans or filters a ride containing pauses and disconnects
- **THEN** charts and map selection remain synchronized to original ride times
- **AND** breaks outside the visible range do not produce separators
- **AND** a range containing only missing time shows no fabricated readings
