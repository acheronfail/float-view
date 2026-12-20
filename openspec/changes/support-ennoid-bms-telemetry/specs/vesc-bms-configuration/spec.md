## MODIFIED Requirements

### Requirement: Standalone configuration entry point

Float View SHALL offer **Configuration** in **BMS actions** and **Configure BMS** below the telemetry for a ready standalone BMS with eligible direct firmware, in either saved or guest mode. Both controls SHALL open the same editor and load settings on demand. The [auxiliary BMS overlay](../live-board-dashboard/spec.md#requirement-auxiliary-bms-overlay) on board connections with a selected BMS with a supported configuration profile SHALL end with guidance to connect directly to edit settings.

#### Scenario: Open configuration on a standalone BMS

- **WHEN** a user opens **Configuration** from **BMS actions** or selects **Configure BMS** below the telemetry on an eligible direct BMS
- **THEN** Float View loads settings for that same connection and shows its firmware-defined editor after admission

#### Scenario: Board with an attached BMS

- **WHEN** a board connection has a configuration-capable BMS on CAN
- **THEN** the overlay shows the direct-connection guidance without a configuration control, and configuration requests for the BMS are rejected without BMS configuration traffic

#### Scenario: Telemetry-only BMS

- **WHEN** an ENNOID telemetry profile is selected on CAN or directly
- **THEN** Float View SHALL explain the read-only limitation, offer no configuration guidance or controls and reject configuration requests without device traffic
