## ADDED Requirements

### Requirement: Independent BMS charts

Session review SHALL label recorded BMS readings distinctly from controller values, use their recorded units and group individual cell voltages within the historical query limits.

#### Scenario: Board with optional BMS readings

- **WHEN** historical fields include BMS and controller readings
- **THEN** riders can inspect both sources, cell voltages, spread and balancing activity without requesting absent fields or drawing through unavailable samples

#### Scenario: Session without a BMS

- **WHEN** a session has no recorded BMS readings
- **THEN** no BMS charts or series requests are added
