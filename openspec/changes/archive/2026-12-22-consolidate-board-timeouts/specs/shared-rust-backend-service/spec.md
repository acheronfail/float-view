## ADDED Requirements

### Requirement: Bounded board operations across callers

The service SHALL bound a board operation separately from individual replies. Service waits SHALL allow for scheduling around ordinary reads and control confirmation. Verified writes SHALL allow all required phases plus scheduling time. Opening BMS settings SHALL bound each schema chunk and the whole wait. Loopback and default client waits SHALL allow time to return the service result. One-way acceptance SHALL remain distinct from board confirmation.

#### Scenario: Slow valid replies

- **WHEN** a queued read or a verified write completes within its scheduling allowance and individual reply limits
- **THEN** the caller receives its result even when the total elapsed time exceeds one reply limit

#### Scenario: Slow schema download

- **WHEN** a BMS schema download takes longer than the ordinary connection I/O timeout while staying inside its chunk and total limits
- **THEN** the caller receives the complete schema summary

#### Scenario: Missing verification or connection loss

- **WHEN** verification expires or a replacement connection invalidates the request
- **THEN** the caller cannot receive verified success from a late reply and the service never automatically repeats the write
