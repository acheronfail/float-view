## MODIFIED Requirements

### Requirement: Irreversible saved-board deletion

`savedDevice.delete` SHALL return `Accepted` once the board, Board Profile and private routing metadata are durably removed and all sessions owned by its `deviceHistoryId` are hidden from new reads and exports. This irreversible operation SHALL clear any matching auto-connect selection and advance the catalog revision once. Physical cleanup SHALL follow the reader and export rules for session deletion.

#### Scenario: Repeat deletion

- **WHEN** a valid identifier names an absent board, including during pending cleanup
- **THEN** the method returns `{ accepted: true }` without further changes

#### Scenario: Delete inactive board

- **WHEN** the frontend requests `savedDevice.delete` for an inactive saved board
- **THEN** the backend commits removal atomically and returns `{ accepted: true }` without waiting for existing readers or exports

#### Scenario: Failed removal or cleanup

- **WHEN** the removal transaction fails
- **THEN** the request fails and the board, sessions and auto-connect selection remain unchanged
- **WHEN** file cleanup fails after commit
- **THEN** deletion remains successful, the backend records a diagnostic and retries pending cleanup with bounded frequency, including recovery after restart

#### Scenario: Active board deletion is rejected

- **WHEN** `savedDevice.delete` targets a board that is connected or has a paused ride
- **THEN** the backend returns `invalid_state` and leaves the board, profile, routing metadata, and sessions unchanged

#### Scenario: Delete updates authoritative state

- **WHEN** an inactive board deletion completes
- **THEN** the next complete state and board-scoped session requests omit the deleted board and its sessions, while other boards remain available
