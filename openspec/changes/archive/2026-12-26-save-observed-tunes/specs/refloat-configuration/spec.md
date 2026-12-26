## MODIFIED Requirements

### Requirement: Fresh saved-Tune capture

Creating or updating a Tune from current board values SHALL require the latest authoritative normal-mode current revision, including eligible read-only startup settings, and reject stale or flywheel-temporary values. Complete typed portable values SHALL remain bounded and schema-validated. Family equivalence SHALL NOT relax revision, value or mode validation.

#### Scenario: Stale source

- **WHEN** a caller saves current values from an old revision or flywheel mode
- **THEN** the request fails without modifying the saved Tune
