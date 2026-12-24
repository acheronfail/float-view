# Spec Delta

## ADDED Requirements

### Requirement: iOS Live Activity Refloat actions

The Lock Screen and expanded Dynamic Island SHALL offer the opposite Refloat package action only for a fresh, eligible stopped or disabled board. The app SHALL bind the requested direction to the current connection, revalidate it through the shared Refloat controls, and display changes only from confirmed telemetry. Compact and minimal presentations SHALL remain informational.

#### Scenario: Stopped board

- **WHEN** a rider taps Disable on an eligible stopped board
- **THEN** the activity warns that balancing will be disabled and requires explicit confirmation before submitting
- **AND** cancellation or expiry sends nothing

#### Scenario: Disabled board

- **WHEN** a rider taps Enable on an eligible disabled board
- **THEN** the app requests enablement without requiring the dashboard and waits for telemetry before showing an enabled state

#### Scenario: Unavailable controls

- **WHEN** riding, starting, reconnecting, stale, incompatible or busy
- **THEN** the activity keeps informational content without an actionable control, including the existing riding load and metrics

#### Scenario: Outdated interaction

- **WHEN** a tap or confirmation arrives after loss of eligibility, connection replacement, activity dismissal or a prior submission
- **THEN** it cannot write to a different connection, reverse a previous request or bypass mutation safeguards

#### Scenario: Riding begins during a pending read

- **WHEN** a telemetry response reports riding while a package disable request waits behind that read
- **THEN** the shared scheduler cancels the queued control before transmission and clears pending state
