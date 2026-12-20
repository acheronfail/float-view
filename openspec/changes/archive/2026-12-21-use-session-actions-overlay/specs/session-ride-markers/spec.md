## MODIFIED Requirements

### Requirement: Synchronized marker review

When markers are enabled, session charts SHALL show vertical orange marker bars at their exact elapsed times on each visible time-series plot, independent of telemetry downsampling. The map SHALL show high-contrast orange marker icons distinct from the rider icon for markers with coordinates. Riders SHALL select markers directly without a separate navigator. Selection SHALL support touch, mouse, keyboard, and assistive activation.

#### Scenario: Synchronize any selection

- **WHEN** a marker is selected from any surface
- **THEN** charts and map select its elapsed time, the chart viewport reveals it and the map centres on its recorded position when present

#### Scenario: Select a chart or map marker

- **WHEN** the user activates a marker bar or map icon
- **THEN** the chart detail and map selections refer to that same marker and elapsed time

#### Scenario: Overlapping markers

- **WHEN** multiple marker times or coordinates overlap at the current zoom
- **THEN** the UI can group them visually with a count and every marker remains individually reachable by repeatedly activating the group

#### Scenario: Marker without location

- **WHEN** a time-only marker is selected
- **THEN** its chart position and detail are selected without fabricating a map icon or reserving an empty map

#### Scenario: Only marker coordinates remain

- **WHEN** a session has stored marker coordinates but no retained base track
- **THEN** the map can display those markers without inventing a route between them

## ADDED Requirements

### Requirement: Review marker visibility

Session actions SHALL offer a Show ride markers switch enabled by default for each open review. It SHALL control ride markers on plots, timeline and map without changing saved markers, fault or tune annotations, or the recorded route.

#### Scenario: Hide and restore

- **WHEN** a rider hides markers and the current ride refreshes
- **THEN** the markers remain hidden and a map supported only by markers takes no space
- **WHEN** the rider enables markers again or reopens the session
- **THEN** available markers appear again
