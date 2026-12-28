## ADDED Requirements

### Requirement: Optional ride notifications

Ride alerts SHALL offer a persistent notificationsEnabled switch, defaulting off including for older stored settings. Settings SHALL identify system notifications without promising silence. Complete writes SHALL require a boolean. Enabling SHALL request local notification access where needed. Denial SHALL leave speech and recording available. Only automatic announcement attempts SHALL produce notifications, subject to OS delivery and independent of audio volume or voice availability.

#### Scenario: Ordinary announcements

- **WHEN** speed, load or footpad qualifies for an automatic attempt with notifications enabled
- **THEN** one local event shows the qualifying values together in preferred units at the existing cadence without building a backlog

#### Scenario: Preview

- **WHEN** the rider tests speech
- **THEN** the preview sends no notification

### Requirement: Independent warning notifications

Battery voltage and temperature SHALL each have one replaceable notification distinct from ordinary events and logging. Only confirmed running battery warnings and eligible riding temperatures SHALL appear. Repeated announcements SHALL update only their own notification in place.

#### Scenario: Both warnings active

- **WHEN** a temperature announcement repeats while voltage remains low
- **THEN** only the temperature notification updates and the voltage notification stays visible

#### Scenario: Partial recovery

- **WHEN** voltage recovers while temperature remains high
- **THEN** the voltage notification clears without changing the temperature notification

#### Scenario: End of warning

- **WHEN** a warning recovers, becomes stale or loses eligibility
- **THEN** the host clears only that warning

#### Scenario: End of delivery

- **WHEN** the rider disables notifications or the board disconnects
- **THEN** the host clears both warnings and reconnecting requires fresh eligibility

### Requirement: Current ride announcement history

The Live menu SHALL show the latest 100 automatic announcements for the current ride, newest first, with local time and original values and units. History SHALL work with notifications disabled and include muted or unavailable audio attempts. Each combined announcement SHALL produce one entry. Previews, suppressed attempts, warning maintenance and dismissals SHALL produce none.

#### Scenario: Find the latest alert

- **WHEN** Board actions opens for a saved or guest connection
- **THEN** Alert log occupies its own full-width row below Live charts and Current ride when available
- **AND** the row shows the latest alert, its age and the number of retained alerts including repeats, or “No alerts this ride” for an empty log
- **AND** a new alert updates the open menu without moving focus

#### Scenario: Check a missed announcement

- **WHEN** an automatic announcement fires while Live is hidden
- **THEN** opening Alert log shows it, and the open list updates on subsequent announcements

#### Scenario: Ride continuity

- **WHEN** the WebView reloads or the same ride reconnects within the process
- **THEN** the history remains available without replaying alerts

#### Scenario: New ride

- **WHEN** another ride begins or the service restarts
- **THEN** the previous history is absent and the empty list explains when announcements appear

### Requirement: Independent delivery controls

Ride alerts SHALL separate Spoken alerts and Notifications from shared alert types and timing. Complete writes SHALL include a boolean speechEnabled, defaulting to true for older stored data. Disabling speech SHALL stop speech, hide speech controls and preserve volume. Turning both channels off SHALL explain log-only delivery. Only enabled alert types SHALL show thresholds, except when correcting invalid edits.

#### Scenario: Notifications only

- **WHEN** speech is disabled and notifications are enabled
- **THEN** automatic alerts enter the log and request notifications without speech or audio focus

#### Scenario: Log only

- **WHEN** both channels are off
- **THEN** automatic attempts continue at their usual cadence in the log without notification or playback

#### Scenario: Notification access

- **WHEN** a rider connects without enabling notifications
- **THEN** connecting does not prompt for notification access
- **AND** enabling notifications requests unresolved access and shows inline settings recovery for denied access

### Requirement: Grouped current ride alerts

Alert log SHALL group only consecutive identical alerts with an expandable count and every original timestamp. Each row SHALL show a type icon and the latest time on the right. Battery voltage and temperature warnings SHALL be visually distinguished. Grouping SHALL preserve the underlying entries and their original units.

#### Scenario: Repeated reading

- **WHEN** two identical speed alerts are followed by a load alert and the same speed again
- **THEN** the first pair can be expanded to inspect both times and the later speed remains a separate row
