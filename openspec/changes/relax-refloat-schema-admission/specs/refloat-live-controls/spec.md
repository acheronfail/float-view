## ADDED Requirements

### Requirement: Independent limited lighting compatibility

The backend SHALL keep audited control profiles and qualify modern lighting separately on a validated limited Refloat connection. It SHALL issue one zero-mask command-20 query on the selected route per generation, validate the exact reply before exposing lighting, and report lighting writability separately from other controls.

#### Scenario: Lighting qualifies

- **WHEN** the current selected route returns a valid lighting status for the limited probe
- **THEN** LEDs and headlights are available and may be toggled on a writable controller in fresh normal mode
- **AND** each change sets only the requested bit and completes after the returned state confirms the request

#### Scenario: Lighting does not qualify

- **WHEN** the probe times out or returns malformed or unrelated data
- **THEN** lighting remains unavailable, telemetry and configuration retain their own availability, and no alternate command is attempted
- **AND** legacy command 202 continues to be selected only by an applicable audited profile

#### Scenario: Other limited mutations are denied

- **WHEN** a caller requests package or flywheel changes, fatal clear, remote tilt, wheel diameter, firmware recording or controller shutdown on a limited connection
- **THEN** the backend rejects the operation with `invalid_state` and emits no device mutation for it

#### Scenario: Queued or stale request

- **WHEN** a lighting write loses generation, selected-route or fresh normal-mode authority before submission
- **THEN** the backend sends no lighting mutation

#### Scenario: Audited behavior remains intact

- **WHEN** an audited beta2/beta3 or other existing verified profile is active
- **THEN** its exact controls, timeout and freshness checks, flywheel-disable escape and mandatory configuration readback retain their existing semantics
