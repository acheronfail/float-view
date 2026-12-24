## MODIFIED Requirements

### Requirement: Route-correct telemetry lifecycle

The backend SHALL serialize discovery and telemetry requests except for the auxiliary scan overlap in vesc-bms-telemetry, start polling only after the selected route and compatibility family are complete, and repeat route validation and layout negotiation after reconnect before resuming samples. Saved mode SHALL feed the durable session pipeline. Guest mode SHALL provide bounded live samples without ride history. Diagnostic capture is independent of tracking mode.

#### Scenario: Direct saved telemetry

- **WHEN** a supported saved-mode direct controller completes Refloat negotiation
- **THEN** direct polling produces persisted live samples and an automatic durable session

#### Scenario: Direct guest telemetry

- **WHEN** a supported guest-mode direct controller completes Refloat negotiation
- **THEN** direct polling produces live samples without a durable session, location track, or catalog update

#### Scenario: CAN saved telemetry

- **WHEN** a supported saved-mode CAN controller completes Refloat negotiation
- **THEN** polling remains forwarded to the selected CAN ID and samples are attributed to that saved board

#### Scenario: CAN guest telemetry

- **WHEN** a supported guest-mode CAN controller completes Refloat negotiation
- **THEN** polling remains forwarded to the selected CAN ID and live samples do not enter ride history

#### Scenario: Reconnect changes discovery generation

- **WHEN** BLE disconnects during identification or telemetry and later reconnects
- **THEN** stale responses from the old generation are ignored and the new generation validates its route before polling resumes with the retained tracking mode

#### Scenario: Reconnect reaches another controller

- **WHEN** reconnect cannot establish that the selected controller is the same controller that owns an active saved session
- **THEN** the backend closes that session as interrupted, fails with `controller_changed`, and appends no sample from the replacement controller; a guest reconnect uses the same bounded validation without creating history
