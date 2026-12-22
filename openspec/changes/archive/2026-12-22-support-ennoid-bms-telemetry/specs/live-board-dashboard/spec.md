## MODIFIED Requirements

### Requirement: Auxiliary BMS overlay

The BMS action SHALL open a [full-screen overlay](../../../../../specs/app-navigation/spec.md#requirement-full-screen-overlays) showing authoritative route, status, freshness, voltage, current, state of charge and health, cell voltages and balancing, sensor and device temperatures, humidity, pressure, session and lifetime counters, and optional data version and status. Values SHALL use configured units where applicable and explicit placeholders for unavailable readings.

#### Scenario: Attached BMS values

- **WHEN** the BMS overlay opens with an attached complete snapshot
- **THEN** readings have stable labels and bounded cell voltage rows follow the reported cell order

#### Scenario: Version 1 BMS temperatures

- **WHEN** VBMS data version 1 reports the five fixed temperature readings
- **THEN** the temperature section groups the coldest and hottest cell probe readings and the individual probes under Battery cells, with individual probes in reported order
- **AND** the chip, MOSFET, ambient, and humidity sensor temperatures appear under BMS and environment, with chip and hottest-cell readings shown once each
- **AND** unavailable temperatures retain a visible placeholder

#### Scenario: Other BMS temperature layouts

- **WHEN** the data version is absent or unrecognized, or version 1 reports fewer than five temperature entries
- **THEN** the temperature section numbers the sensor readings in source order and shows the separate IC, highest cell, and humidity sensor readings

#### Scenario: Stale retained values

- **WHEN** status is unavailable and a prior snapshot remains
- **THEN** the overlay visibly marks the values stale and shows their age rather than presenting them as current

#### Scenario: Multiple BMS candidates

- **WHEN** status is ambiguous
- **THEN** the overlay lists bounded CAN-ID-sorted display-safe candidates, polls none, and directs the user to set `preferredBmsCanId` in Board Profile

#### Scenario: Frontend recreation with open route

- **WHEN** the WebView is recreated and navigates back to the live board while detected BMS state remains authoritative
- **THEN** the menu and newly opened overlay reconstruct without requesting historical or platform-specific BMS data

#### Scenario: ENNOID telemetry

- **WHEN** an ENNOID BMS reports values
- **THEN** the overlay SHALL show indexed temperature probes and omit unavailable IC temperature, health and pressure without substituting zero
