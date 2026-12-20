## ADDED Requirements

### Requirement: Trace Tune review decisions

Diagnostics SHALL record bounded Tune confirmation starts, reasons for stopping or invalidation, submission and outcome, and recovery match results using only closed events. Tune reports SHALL exclude Tune names, values, device identifiers and free text.

#### Scenario: Late recovery

- **WHEN** a check follows an unconfirmed application during incident coalescing
- **THEN** the outcome remains eligible for export within the existing incident bounds even after the detailed capture window closes

#### Scenario: Confirmation stops before submission

- **WHEN** the UI cannot settle the confirming read
- **THEN** the report identifies the timeout without claiming a write occurred
