# Spec Delta

## ADDED Requirements

### Requirement: Temperature repeat interval

Temperature announcements SHALL share one minimum gap across all temperature sources, equal to the longer of 60 seconds and the configured announcement interval. The first qualifying temperature SHALL be eligible at the next shared attempt. Other phrases SHALL retain their existing cadence and SHALL NOT restart the temperature gap. Settings SHALL explain the minimum gap.

#### Scenario: Frequent combined speech

- **WHEN** speed, load and temperature qualify together with a five-second interval
- **THEN** speed and load can repeat every five seconds while temperature is omitted until at least 60 seconds have elapsed
- **AND** the next eligible temperature announcement uses the latest qualifying readings

#### Scenario: Source changes during the gap

- **WHEN** a different component or battery cells qualify within a minute of a motor temperature announcement
- **THEN** the change does not trigger another temperature phrase early

## MODIFIED Requirements

### Requirement: Temperature announcement eligibility

Temperature announcements SHALL require a ready active board reporting a riding state and valid readings less than two seconds old. The controller, motor and BMS circuitry SHALL share one threshold and contribute only the hottest qualifying component. The hottest reported battery cell probe SHALL qualify against its own threshold. Compare unrounded values strictly above each threshold. BMS readings SHALL belong to the active board.

#### Scenario: Several temperature readings qualify

- **WHEN** battery cells read 47 °C, the motor reads 72 °C and the controller reads 74 °C with default thresholds
- **THEN** only the battery cells qualify
- **WHEN** the motor then reads 87 °C
- **THEN** both battery cells and motor qualify

#### Scenario: Partial readings

- **WHEN** BMS readings are missing or stale
- **THEN** controller and motor readings can still qualify independently

#### Scenario: Hot board at rest

- **WHEN** ride state is idle or unknown
- **THEN** no temperature phrase starts, even in a combined announcement
- **WHEN** the board reports riding again
- **THEN** fresh qualifying temperatures can be announced at any speed once the existing cooldowns permit
