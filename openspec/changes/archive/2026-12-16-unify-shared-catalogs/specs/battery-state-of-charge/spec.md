## MODIFIED Requirements

### Requirement: Versioned battery cell catalog

The system SHALL offer the profiles and voltage knots recorded in `backends/core/product-store/src/battery-profile-data.json`, retaining source provenance and catalog version. Generic linear SHALL require an explicit manual selection or an explicitly selected named preset that resolves to that profile; it SHALL NOT be inferred from controller identity or matching electrical settings.

#### Scenario: Select Reliance RS50

- **WHEN** a user selects Reliance RS50 in Advanced with valid pack counts
- **THEN** the system saves that choice and estimates state of charge using the dedicated low-load curve
