## MODIFIED Requirements

### Requirement: Archive identity and board lifecycle conformance

The canonical suite SHALL verify stable opaque board identity, archive import association, configurable undiscovered boards, Home-only connection initiation, and irreversible board forgetting across the mock and native targets. It SHALL verify that portable archives omit raw VESC firmware identifiers, Apple UUIDs, Android addresses, and private controller-route UUIDs.

#### Scenario: Archive merges into existing board

- **WHEN** a session archive is imported after a saved board with the same `deviceHistoryId` already exists
- **THEN** every target attaches the imported sessions to that board without creating a duplicate

#### Scenario: Archive creates configurable board

- **WHEN** a session archive is imported for an unknown `deviceHistoryId`
- **THEN** every target creates a board entry with no local platform association, exposes it in Sessions, and makes it configurable despite zero local discovery

#### Scenario: Invalid archive identity

- **WHEN** conformance imports an archive with a missing or malformed `deviceHistoryId`
- **THEN** every target rejects the archive before creating a board or inserting a session

#### Scenario: Home owns connection initiation

- **WHEN** an imported board is absent from a Home scan
- **THEN** its history and configuration work without starting Bluetooth, and only an explicit Home save-and-connect operation can bind a local association

#### Scenario: Forget board cleanup

- **WHEN** conformance confirms Forget board for an inactive board
- **THEN** every target hides the board and its history immediately, preserves other boards and accepts a repeat request without advancing the catalog revision

#### Scenario: Active board cannot be forgotten

- **WHEN** conformance requests Forget board while that board is connected or has a paused ride
- **THEN** every target returns `invalid_state` and preserves the board and all sessions
