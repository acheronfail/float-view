## ADDED Requirements

### Requirement: Whole ride overview

Session review SHALL show a collapsible Ride summary after faults and before the sticky map and scrollable charts. It SHALL open expanded for finished sessions and collapsed for Current ride. Whole-ride figures SHALL use preferred units and remain independent of chart zoom, visibility and map filtering.

#### Scenario: Open and inspect

- **WHEN** a rider opens a session
- **THEN** local start and available end times, ride and total durations, distance, max speed, max duty and sample count are available from metadata
- **AND** the header offers Expand or Collapse and both views keep distance, maximum speed, ride time and total time in the same positions
- **AND** all groups of readings share the same column alignment at each screen size
- **WHEN** a linked statistic is activated by primary pointer, keyboard or assistive input
- **THEN** its chart receives focus below the sticky controls without changing the chart range

#### Scenario: Extended readings

- **WHEN** data is available
- **THEN** the summary shows average riding speed, estimated battery and voltage changes, minimum voltage, consumed, recovered and net energy, net energy per positive distance, maximum temperatures, peak draw and regen power
- **AND** estimated elevation gain and loss suppress small fluctuations and never span missing altitude or route gaps

#### Scenario: Incomplete or growing history

- **WHEN** a ride refreshes or contains gaps or reduced history
- **THEN** the summary retains its expansion state, uses the loaded snapshot and indicates incomplete or reduced data
- **AND** unavailable readings are omitted or marked unavailable and failed extended reads allow retry without blocking the charts
