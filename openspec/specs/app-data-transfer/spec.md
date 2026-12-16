## Purpose

Define portable app backups, repeatable non-destructive merging and explicitly requested clearing of saved product data across supported platforms.

## Requirements

### Requirement: Versioned portable app export

Settings SHALL offer a single app export with an independently versioned manifest, current saved board profiles, saved tunes, portable preferences and completed session archives. Export SHALL preserve recording and board identities and exclude auto-connect, OS associations, controller UUIDs, checkpoints, drafts, caches and standalone diagnostics. The service SHALL require disconnection with no paused ride and use bounded native presentation or browser download.

#### Scenario: Empty and populated boards

- **WHEN** app data is exported
- **THEN** the transfer includes every saved board, including boards without recordings, using its current profile rather than a historical session snapshot

#### Scenario: Local preference exclusion

- **WHEN** the user exports app data with or without a preferred board
- **THEN** the manifest contains neither a local auto-connect identifier nor a preferred board history reference
- **AND** backup and restore screens explain that the auto-connect choice stays local

#### Scenario: Export progress and cancellation

- **WHEN** the user exports app data
- **THEN** the shared export modal shows preparation and completed-session counts and supports cancellation before native presentation

### Requirement: Repeatable app merge import

Settings SHALL offer one app-data import with an explicit preferences-import choice. Import SHALL validate the complete package before catalog mutation, add missing boards, sessions and tunes, preserve destination profiles/tunes on matching identities, and report added/skipped counts. Import SHALL preserve destination safety acknowledgement and auto-connect selection. Import SHALL neither replace the whole dataset nor connect to or configure hardware.

#### Scenario: Repeated and round-trip imports

- **WHEN** the same transfer or its imported/re-exported equivalent is imported again
- **THEN** recordings and tunes are skipped by stable identity, existing board/profile records remain intact, and no duplicates are added

#### Scenario: Import preserves local preferences

- **WHEN** a valid transfer is imported with or without portable preferences
- **THEN** the current auto-connect selection, including no selection, remains unchanged even when the imported board already has a local association
- **AND** only the portable preferences are applied when requested

#### Scenario: Earlier version 1 transfer

- **WHEN** an earlier version 1 transfer contains an auto-connect history reference
- **THEN** a reference to a board in the manifest is accepted and ignored
- **AND** a dangling reference or a non-null local auto-connect identifier fails validation before any changes

#### Scenario: Import in progress

- **WHEN** a confirmed import is being validated and merged
- **THEN** a blocking modal shows an indeterminate status until completion and the resulting summary reports added and skipped records

#### Scenario: Malformed package or interruption

- **WHEN** manifest, entries, archive validation or capacity checks fail before commit
- **THEN** destination product data is unchanged and issued temporary files are reclaimed
- **AND** interruption around catalog commit preserves files referenced by a committed catalog and reclaims unreferenced issued files on restart

### Requirement: Explicit saved-data clearing

Settings SHALL offer a separate destructive confirmation for clearing saved boards, recordings, profiles, tunes, drafts and app preferences. Clearing SHALL require a disconnected app without a paused ride or active file/maintenance workers, preserve OS permissions and exported user files, and leave diagnostics under its existing separate clear action. Logical deletion SHALL commit atomically; interrupted reclamation SHALL remain restartable.

#### Scenario: Clear and re-import

- **WHEN** the user confirms clearing and then imports a valid app transfer
- **THEN** the cleared dataset is restored through the normal merge importer without a replace-from-backup mode
- **AND** no previous pruning job or failure remains visible or blocks new pruning
