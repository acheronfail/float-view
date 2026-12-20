## MODIFIED Requirements

### Requirement: Conditional BMS menu action

The shared live-board menu SHALL contain one `BMS` action for detected supported or unsupported BMS identities and discovery failures in the current generation. It SHALL omit it during an empty search and when status is `not_found`. The same frontend behavior SHALL apply on desktop and touch clients without platform branching.

#### Scenario: BMS becomes detected

- **WHEN** auxiliary discovery identifies a direct or CAN-routed VBMS
- **THEN** the next authoritative state causes the live menu to expose the BMS action

#### Scenario: No BMS detected

- **WHEN** auxiliary discovery is incomplete without a candidate or completes as `not_found`
- **THEN** the live menu contains no BMS action and controller telemetry remains unchanged

#### Scenario: Ambiguous or unavailable BMS

- **WHEN** detected BMS state is `ambiguous` or `unavailable`
- **THEN** the BMS action remains available so the user can inspect status and corrective guidance

#### Scenario: Unsupported BMS details

- **WHEN** the user opens BMS for recognized unsupported firmware
- **THEN** the overlay explains the limitation, lists hardware, firmware and CAN ID, offers log export and suggests checking cell voltages in VESC Tool without empty readings, waiting prompts or configuration advice
- **AND** the unsupported device does not enable BMS charts

#### Scenario: Waiting for readings

- **WHEN** the BMS overlay has no current readings
- **THEN** waiting for a response is shown only for a selected route awaiting its first read, and unavailable readings distinguish automatic retries from a missing route
