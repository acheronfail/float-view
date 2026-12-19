## MODIFIED Requirements

### Requirement: Stock UART Remote tilt

Remote tilt SHALL use the VESC virtual joystick input on audited configurations with UART tilt enabled and both VESC Nunchuk motor output and Refloat remote move disabled. The backend SHALL verify the configuration and require fresh normal balancing telemetry for held input. The firmware SHALL remain responsible for UART input and expiry.

#### Scenario: Audited version-specific settings

- **WHEN** an exact audited Refloat release runs on VESC 6.02, 6.05, 6.06 or 7.00
- **THEN** the backend checks the corresponding App Cfg layout and the Refloat release's move limit before admitting UART tilt

#### Scenario: Unsupported or unverified setup

- **WHEN** the selected controller's versions or current settings cannot establish the supported UART tilt configuration
- **THEN** the backend sends no virtual joystick input

#### Scenario: Shared UART state

- **WHEN** both a receiver and the app send UART remote input
- **THEN** the app leaves arbitration to the stock firmware and makes no receiver-priority assumption

#### Scenario: Stable 1.2.4 and 1.3.2

- **WHEN** stable Refloat 1.2.4 or 1.3.2 reports an otherwise eligible UART tilt setup
- **THEN** the backend admits tilt only with zero remote throttle current on 1.2.4 or zero remote move speed on 1.3.2
- **AND** sharing a schema with either release does not qualify an unaudited version for tilt
