## MODIFIED Requirements

### Requirement: Native board identity, archive, and forget parity

The shared Rust service selected by Apple and Android SHALL derive the same versioned stable opaque board identity from the same meaningful VESC identity, keep raw firmware and local platform identifiers out of portable archives, and allow imported boards to exist with a nullable local platform association.

#### Scenario: Preserve portable board associations

- **WHEN** a board archive is imported
- **THEN** archive import SHALL merge sessions into a matching `deviceHistoryId` or create a configurable board entry before attaching them.

#### Scenario: Cross-platform board identity

- **WHEN** equivalent VESC identity data is observed by Apple and Android
- **THEN** both hosts resolve the same stable opaque board identity without exposing the raw identifier

#### Scenario: Imported board without discovery

- **WHEN** either host imports an archive for a board with no local platform association
- **THEN** the board appears in Sessions, remains configurable, and does not become connectable until Home discovers and explicitly saves a matching board

#### Scenario: Forget parity

- **WHEN** an inactive board is forgotten on either host
- **THEN** both hosts follow the [shared deletion and cleanup rules](../backend-contract/spec.md#requirement-irreversible-saved-board-deletion)
