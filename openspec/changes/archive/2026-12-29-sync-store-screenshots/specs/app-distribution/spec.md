## ADDED Requirements

### Requirement: Explicit store screenshot updates

Local tooling SHALL preview generated screenshot changes without changing a listing. Only explicit application may replace the selected Float View screenshot groups for an existing locale and editable target. It SHALL validate bounded input, preserve order, skip unchanged groups, verify results and leave unrelated metadata and binary delivery untouched.

#### Scenario: Preview a changed gallery

- **WHEN** a user previews an older listing
- **THEN** the tool reports differences and discards any temporary store edit without committing

#### Scenario: Apply an ordered set

- **WHEN** an authorized user applies a complete gallery
- **THEN** the selected groups match the numbered files and repeating the operation skips matching groups

#### Scenario: Invalid input or missing target

- **WHEN** a selected folder is incomplete or a required version or locale is absent
- **THEN** the tool identifies the blocker before replacing screenshots

#### Scenario: Interrupted update

- **WHEN** processing fails or a write outcome is uncertain
- **THEN** the tool stops, reports the affected scope without credentials and directs the user to inspect state before retrying
