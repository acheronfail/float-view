## MODIFIED Requirements

### Requirement: Session energy chart

The energy chart SHALL load the recorded drawn and recovered watt-hour counters separately from ordinary series, using [exact retained sample pages](../backend-contract/spec.md#requirement-exact-samples-and-pageable-transition-events) from session start through the requested end. It SHALL accumulate increases independently from the first sample with all recorded counters valid. Zooming and map filtering SHALL preserve the session totals at each timestamp.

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
- **THEN** the affected line and any net line break at the reset and resume with the accumulated energy preserved
- **AND** the lower reading becomes that counter's new baseline without adding energy for the reset, while an unaffected counter continues independently
- **AND** review indicates visible resets and explains that totals include only recorded increases

#### Scenario: Reset outside the selected range

- **WHEN** one or both counters reset before a zoomed window or between included map intervals
- **THEN** the chart includes observed increases before and after every reset in the running totals and retains the gaps between displayed intervals

#### Scenario: Energy continuity across pages

- **WHEN** drawing energy lines from one or more pages
- **THEN** the chart SHALL follow the [historical continuity setting](#requirement-configurable-historical-continuity-threshold), using exact sample gap flags in automatic mode and elapsed differences for an explicit threshold
