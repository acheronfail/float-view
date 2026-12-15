## MODIFIED Requirements

### Requirement: Session energy chart

The energy chart SHALL load the recorded drawn and recovered watt-hour counters separately from ordinary series, using [exact retained sample pages](../backend-contract/spec.md#requirement-exact-samples-and-pageable-transition-events) from session start through the requested end. It SHALL measure each counter's change from the first sample with valid readings for all recorded energy counters. Zooming and map filtering SHALL preserve this baseline.

#### Scenario: Derive net energy before chart reduction

- **WHEN** both counters are recorded
- **THEN** review computes `netEnergyWh` as energy drawn minus energy recovered at each valid sample before reducing the lines for display, preserving net peaks and negative values
- **AND** only recorded counters are requested from the backend

#### Scenario: Only one counter recorded

- **WHEN** the session contains only one energy counter
- **THEN** the chart shows its change without a net energy line

#### Scenario: Missing readings and counter resets

- **WHEN** a counter reading is missing
- **THEN** the affected line and any net line break at that sample
- **WHEN** a counter decreases
- **THEN** its line and any net line stop for the rest of the session while the unaffected counter remains available

#### Scenario: Energy continuity across pages

- **WHEN** drawing energy lines from one or more pages
- **THEN** the chart SHALL follow the [historical continuity setting](#requirement-configurable-historical-continuity-threshold), using exact sample gap flags in automatic mode and elapsed differences for an explicit threshold
