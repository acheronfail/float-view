## ADDED Requirements

### Requirement: Historical chart time display

The session review menu SHALL offer a **Show ride time** toggle under Chart display. By default, chart tooltips SHALL show elapsed session time. When enabled, all chart tooltips, including elevation, SHALL show accumulated riding time. The choice SHALL apply to the open review. Inspection, chart geometry, map synchronization and recording-break annotations SHALL continue to use the session timeline.

#### Scenario: Inspect after a stop or reconnect

- **WHEN** the rider switches the tooltip to Ride time
- **THEN** tooltip timestamps exclude idle time and recording interruptions while preserving the shared inspected point
- **AND** switching back restores the session timestamp

#### Scenario: Pruned or unavailable data

- **WHEN** the riding clock is reconstructed from pruned samples
- **THEN** the tooltip identifies the result as estimated
- **WHEN** the riding clock is loading or unavailable
- **THEN** the tooltip indicates that state without presenting session time as ride time
