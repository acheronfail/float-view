## MODIFIED Requirements

### Requirement: Trace Tune review decisions

Diagnostics SHALL record bounded Tune confirmation starts, reasons for stopping or invalidation, submission and outcome, and recovery match results using only closed events. Unavailable selections SHALL identify failed checks even without submission. Reports SHALL exclude saved Tune values, descriptions and arbitrary input text.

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
