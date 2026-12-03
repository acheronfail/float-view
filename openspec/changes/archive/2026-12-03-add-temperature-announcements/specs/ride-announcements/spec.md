## ADDED Requirements

### Requirement: Temperature announcement controls

Ride announcements SHALL include a Temperature Off / On control, off by default. When on, it SHALL show sliders for battery cells (30–60 °C, default 45 °C) and controller, motor and BMS circuitry (50–100 °C, default 75 °C). Both SHALL use whole Celsius steps, display the selected temperature units and autosave. Turning off SHALL hide the sliders and retain their values.

#### Scenario: Adjust temperature thresholds

- **WHEN** a rider enables Temperature and adjusts either slider by touch, pointer or keyboard
- **THEN** the selected threshold saves, survives restart and is displayed in the rider's temperature units

#### Scenario: Read existing supported settings

- **WHEN** supported saved settings omit temperature fields
- **THEN** the missing fields take the default values and existing preferences are preserved

#### Scenario: Reject invalid settings

- **WHEN** a settings update supplies an incomplete announcement configuration or a temperature threshold outside its range
- **THEN** the update fails without changing the saved configuration

### Requirement: Temperature announcement eligibility

Temperature announcements SHALL use valid readings less than two seconds old for the ready active board. The controller, motor and BMS circuitry SHALL share one threshold and contribute only the hottest qualifying component. The hottest reported battery cell probe SHALL qualify against its own threshold. Compare unrounded values strictly above each threshold. BMS readings SHALL belong to the active board.

#### Scenario: Several temperature readings qualify

- **WHEN** battery cells read 47 °C, the motor reads 72 °C and the controller reads 74 °C with default thresholds
- **THEN** only the battery cells qualify
- **WHEN** the motor then reads 87 °C
- **THEN** both battery cells and motor qualify

#### Scenario: Partial readings

- **WHEN** BMS readings are missing or stale
- **THEN** controller and motor readings can still qualify independently

### Requirement: Temperature announcement playback

Temperature speech SHALL use the shared ride announcement cooldown and speech slot. It SHALL name each qualifying group and say “temp” and its rounded value in the selected units without speaking the unit, with battery cells first when both qualify. The BMS circuitry label in speech SHALL be “BMS”. Temperature speech SHALL precede other phrases in a shared utterance. Battery voltage warning priority SHALL still apply.

#### Scenario: Both groups qualify at a due attempt

- **WHEN** battery cells and a component qualify at the next eligible attempt
- **THEN** one utterance can say “Battery cell temp, 47, Motor temp, 87” in Celsius

#### Scenario: Cooling or disabling

- **WHEN** temperatures stop qualifying or the temperature control is off
- **THEN** subsequent attempts omit those phrases
