# Spec Delta

## ADDED Requirements

### Requirement: Versioned battery cell catalog

The system SHALL offer the profiles and voltage knots recorded in `backends/core/product-store/tests/battery-profile-data.json`, retaining source provenance and catalog version. Generic linear SHALL require an explicit manual selection or an explicitly selected named preset that resolves to that profile; it SHALL NOT be inferred from controller identity or matching electrical settings.

#### Scenario: Select Reliance RS50

- **WHEN** a user selects Reliance RS50 in Advanced with valid pack counts
- **THEN** the system saves that choice and estimates state of charge using the dedicated low-load curve

## MODIFIED Requirements

### Requirement: Explicit bounded battery profiles

Estimation SHALL require a selected profile and valid saved series and parallel counts. The display-empty voltage SHALL default to 3.0 V per cell when absent and accept only finite values at least 2.7 V and below 4.2 V. Known controller/saved series disagreement SHALL make the estimate unavailable. Guests and BMS-only connections SHALL have no board estimate.

#### Scenario: Unconfigured board

- **WHEN** a saved board has no selected cell profile or lacks a valid pack count
- **THEN** its estimate is unavailable with reason `not_configured`, without substituting the controller percentage

#### Scenario: Conflicting series counts

- **WHEN** a saved 20S profile connects to a controller reporting 18S
- **THEN** its estimate is unavailable with reason `series_mismatch`

#### Scenario: Explicit generic profile

- **WHEN** the user explicitly selects generic linear in Advanced with valid pack counts
- **THEN** the system estimates using that profile and identifies the manual generic choice as approximate

#### Scenario: Named preset resolves to generic

- **WHEN** the user explicitly selects a named preset without a dedicated curve
- **THEN** the system estimates using the preset's generic profile and valid pack counts
- **AND** Basic presents the selected battery name without approximation wording, a missing-curve warning, or extra confirmation
