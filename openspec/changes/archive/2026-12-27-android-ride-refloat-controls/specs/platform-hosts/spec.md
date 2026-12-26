## ADDED Requirements

### Requirement: Android ride notification Refloat actions

Android SHALL offer Refloat controls on the current ride notification only while the shared service authorizes the corresponding action. Changes SHALL require an unlocked device and use the existing shared control path. The notification SHALL retain the independent Disconnect action and work without Live Update promotion.

#### Scenario: Stopped board
- **WHEN** a rider taps Disable for an eligible stopped board
- **THEN** the notification warns that balancing will be disabled and offers Cancel and Confirm for ten seconds
- **AND** only a fresh Confirm may request disablement, while Cancel or expiry sends nothing

#### Scenario: Disabled board
- **WHEN** a rider taps Enable for an eligible disabled board
- **THEN** the notification requests enablement without opening the dashboard and reflects the result only from telemetry

#### Scenario: Revoked or repeated tap
- **WHEN** a tap is repeated or arrives after dismissal, disconnection, connection replacement, loss of eligibility or service recreation
- **THEN** it cannot submit a control or confirm another interaction

#### Scenario: Informational presentation
- **WHEN** riding, starting, reconnecting, stale, incompatible or busy
- **THEN** the notification retains existing status or riding metrics without Refloat actions
- **AND** Disconnect retains its stop and disconnect behavior
