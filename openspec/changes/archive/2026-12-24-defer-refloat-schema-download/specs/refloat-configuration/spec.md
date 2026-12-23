## ADDED Requirements

### Requirement: Read-only startup observations

On a cache miss the backend SHALL support reading current values without first downloading XML for all 23 layouts in the audited release corpus. It SHALL require a known reported version and signature pair, exact decoding and normal current-read eligibility. These observations SHALL support existing voltage warnings, Remote Tilt checks and saved Tune history without establishing a schema fingerprint or granting mutation authority.

#### Scenario: Recognized layout

- **WHEN** a cold connection returns complete matching values on a direct or forwarded route
- **THEN** Live can use them without command 92 and no editor revision or Tune permission is granted

#### Scenario: Unknown or unusable layout

- **WHEN** the version, signature or complete values cannot establish a safe observation
- **THEN** the backend falls back to bounded schema acquisition without guessing values or extending permissions

#### Scenario: New generation or prohibited mode

- **WHEN** the connection changes or current values are prohibited
- **THEN** prior observations cannot authorize or supply readings for the new state

#### Scenario: Release coverage

- **WHEN** a tagged release is added or changes
- **THEN** the audit checks the decoder against source fields, scaling, Tune presentation and complete signed values and rejects incompatible reuse
