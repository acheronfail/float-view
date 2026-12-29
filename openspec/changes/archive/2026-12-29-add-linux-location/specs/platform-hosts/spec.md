## ADDED Requirements

### Requirement: Linux native location

The Linux host SHALL resolve native location access independently of Bluetooth. It SHALL start position delivery only for shared ride or calibration requests, discard any observations during permission checks and stop on cancellation, replacement or shutdown. It SHALL preserve reported measurement uncertainty and SHALL NOT invent missing data, log coordinates or change desktop privacy settings.

#### Scenario: Permission and recovery

- **WHEN** the user requests access with a working provider
- **THEN** the host resolves the desktop decision and ends the permission check without persisting a point
- **AND** a denied request leaves board logging available and supports an explicit retry

#### Scenario: Current capture

- **WHEN** authorized ride recording or calibration requests location
- **THEN** valid observations belong only to the current capture and remain independent of the frontend
- **AND** superseded, malformed and duplicate observations cannot advance the route

#### Scenario: Provider unavailable

- **WHEN** services are disabled, the provider is lost or a request fails to resolve in time
- **THEN** the host reports the loss of access and bounds pending work without blocking Bluetooth
