# Session Tune history

## Purpose

Preserve observed Refloat Tune values so riders can review setup changes alongside recorded telemetry.

## ADDED Requirements

### Requirement: Capture observed Tunes

Saved rides SHALL keep the first available current portable Tune and subsequent distinct observations in elapsed order, including current reads and write readbacks. Capture SHALL exclude defaults, unverified requests, board-specific fields and drafts. It SHALL require no additional polling and SHALL preserve telemetry when unavailable. Recorded values SHALL survive library edits, pruning and session archive round trips.

#### Scenario: Change during a ride

- **WHEN** the rider applies a Tune or writes individual settings
- **THEN** the session records the observed tunable values at readback time and ignores unchanged rereads

#### Scenario: Resume or reconnect

- **WHEN** current values become available again during the same ride
- **THEN** a difference from the last durable Tune is recorded at observation time without assuming when the change occurred

#### Scenario: Missing or failed read

- **WHEN** no current values are available or a write has no readback
- **THEN** recording continues without fabricating values

#### Scenario: Recording limit

- **WHEN** a ride reaches 128 recorded observations
- **THEN** review discloses the limit, previous values remain intact and telemetry continues

### Requirement: Review Tune history

Session review SHALL show recorded Tune positions on the ride timeline and let riders inspect the first observed values and each subsequent difference with elapsed time, setting names and before and after values, independently of the live board.

#### Scenario: Review a change offline

- **WHEN** a rider expands a later Tune entry
- **THEN** they can compare changed settings with the preceding observation and locate the time on the chart

#### Scenario: Older session

- **WHEN** no Tune was captured
- **THEN** review indicates missing history and other session data stays available
