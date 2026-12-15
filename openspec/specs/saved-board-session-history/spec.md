# saved-board-session-history Specification

## Purpose

Define saved-board session history, its bounded navigation and persistence, and the separation between saved recording and guest connections.

## Requirements

### Requirement: Sessions is the saved-board index

The Sessions route SHALL show only the user's saved boards, using bounded board identity and derived history summary data. It MUST NOT show a global `All sessions` list, a second session sub-tab, or an unscoped date-grouped session feed. An empty saved-board collection SHALL explain that saving a board is required for session history.

#### Scenario: Saved boards are listed

- **WHEN** the user opens Sessions
- **THEN** the route renders each saved board with its resolved name and bounded summary, and no standalone global session list

#### Scenario: No saved boards

- **WHEN** the user opens Sessions without saved boards
- **THEN** the route renders an empty state that explains guest rides are not retained and offers the normal connection flow

#### Scenario: Board summary remains bounded

- **WHEN** a saved board has history
- **THEN** its index summary contains session count, total riding time, total distance when available, and most recent session time, with no maximum-speed or active/in-progress count

### Requirement: Saved boards remain available without discovery

The Sessions saved-board index and each board-history route SHALL remain usable when a saved board has no currently discovered local Bluetooth association. The board may be renamed and configured from its history route, but only Home discovery SHALL initiate a connection. A board-history route SHALL NOT offer a connect action for an undiscovered board.

#### Scenario: Configure an undiscovered board

- **WHEN** a saved or imported board is not present in the current Home scan
- **THEN** it remains visible in Sessions and its Board Profile can be opened and edited without starting a connection

#### Scenario: Connection starts from Home

- **WHEN** the user wants to connect to a saved board
- **THEN** the user uses a discovered Home result and the backend receives the connection intent from the Home flow, rather than from the board-history route

#### Scenario: Empty imported board

- **WHEN** an imported board has no retained sessions and no local discovery association
- **THEN** it still appears in Sessions with an empty summary and remains configurable

### Requirement: Saved board history route

Selecting a saved board from Sessions SHALL open a subordinate board-history route. The route SHALL show the selected board's overall summary and its sessions filtered to that board, grouped by the user's local calendar date. The grouping SHALL be a presentation of the bounded board-scoped session pages and SHALL NOT create a second persisted grouping model.

#### Scenario: Open Board A history

- **WHEN** the user selects `Board A` in Sessions
- **THEN** the board route shows `Board A`'s overall summary followed by only `Board A` sessions grouped under local dates

#### Scenario: Continue board history

- **WHEN** more sessions exist for the selected board than fit in one page
- **THEN** the route requests the next bounded board-scoped page and appends it without duplicating sessions or changing date-group order

#### Scenario: Other boards are excluded

- **WHEN** a session belongs to another saved board
- **THEN** it is absent from the selected board's history route and summary

#### Scenario: Session detail return

- **WHEN** the user opens a session from a saved board's history and then returns
- **THEN** the detail view returns to that board's history route with the board selection and loaded page context intact when possible

### Requirement: Board history configuration menu

The board-history menu SHALL provide one accessible Configure board action that opens the shared [Board Profile editor](../app-navigation/spec.md#requirement-routed-saved-board-configuration) for that saved board. Board configuration SHALL remain a subordinate action without a Boards primary tab.

#### Scenario: Configure Board A from history

- **WHEN** the user opens the board menu and selects configuration
- **THEN** the Board Profile editor opens for `Board A` with its current authoritative values

#### Scenario: Configuration dismissal

- **WHEN** the user closes the editor
- **THEN** the user returns to the same board-history route and any changed name or profile value is reflected in the board header and subsequent connection flow

#### Scenario: Missing board during configuration

- **WHEN** the board is deleted or becomes unavailable before the editor loads
- **THEN** the editor closes, the route reports the bounded not-found state, and the user returns to Sessions without reconnecting the backend

### Requirement: Forget board removes owned history

The board-history header menu SHALL provide a `Forget board` item for an inactive saved board. Selecting it SHALL show a destructive confirmation that says the board and all saved sessions for that board will be removed and the action cannot be undone. The backend SHALL remove the saved board, its Board Profile and private routing metadata, and every session owned by that board's history identity as one irreversible operation. The frontend SHALL return to Sessions after accepted deletion.

#### Scenario: Confirm Forget board

- **WHEN** the user confirms `Forget board` for `Board A`
- **THEN** the backend removes `Board A` and all of its saved sessions, the board disappears from Sessions, and no other board or session is changed

#### Scenario: Cancel Forget board

- **WHEN** the user cancels the destructive confirmation
- **THEN** the board and all of its saved sessions remain unchanged

#### Scenario: Active board cannot be forgotten

- **WHEN** `Board A` has an active connection
- **THEN** the Forget board menu item is unavailable and a direct or raced delete request fails with `invalid_state` without removing data

### Requirement: Session archive import preserves board ownership

Session archive export SHALL include the stable opaque board identity and the bounded board snapshot required for cross-platform import, but MUST NOT include private VESC device identifiers (including controller UUIDs), Bluetooth addresses, Apple or Android platform identifiers, or private controller-route UUIDs. Import SHALL associate every session with the board represented by that identity. When a matching saved board exists, imported sessions SHALL be added to that board's history; otherwise import SHALL create a saved-board entry with the imported board snapshot and no local platform association before adding the sessions. Recorded public firmware versions, hardware/firmware names and direct/CAN routing SHALL be preserved as session provenance and SHALL NOT be used to infer board ownership or local discovery associations.

#### Scenario: Import into an existing board

- **WHEN** an archive's stable board identity matches a saved board
- **THEN** imported sessions appear in that board's date-grouped history without creating a duplicate board

#### Scenario: Import creates a board entry

- **WHEN** an archive's stable board identity has no matching saved board
- **THEN** import creates a configurable board entry and places the imported sessions in its history even though the board is not locally discoverable

#### Scenario: Import without stable identity

- **WHEN** an archive has no valid stable board identity
- **THEN** import fails without guessing a board or partially adding sessions

#### Scenario: Import does not expose raw identity

- **WHEN** a session archive is exported or imported
- **THEN** the portable archive contains the stable opaque board identity for ownership, public recorded firmware/version and direct/CAN connection context when available, and no private hardware or platform identifier

#### Scenario: Firmware context does not identify ownership

- **WHEN** two boards share firmware versions, hardware names or a CAN ID
- **THEN** import preserves those context facts but associates sessions only through the archive's stable opaque board identity

### Requirement: Known and unknown board connection choices

Selecting a known saved device SHALL connect directly in saved mode. Selecting an unknown device SHALL present a dialog that names the device, offers Save and connect and Connect once, and explains the persistence consequence alongside each action. A separate Cancel control SHALL dismiss the dialog without selecting a connection mode.

#### Scenario: Known saved board

- **WHEN** the user selects a discovered board whose local association matches a saved board
- **THEN** the backend is asked to connect in saved mode and the frontend opens LiveView without a save prompt

#### Scenario: Unknown device prompt

- **WHEN** the user selects a discovered device with no saved match
- **THEN** the frontend asks `Connect to <device name>?` and does not start connecting until the user chooses a mode
- **AND** Save and connect explains that the device is remembered and saved boards record rides, while Connect once explains that it is live-only and saves nothing

#### Scenario: Dismiss the connection prompt

- **WHEN** the user selects the corner Cancel control or uses Escape, Back, or the backdrop
- **THEN** the dialog closes, no device is saved, no connection is started, and discovery remains usable

#### Scenario: Guest connection

- **WHEN** the user selects Connect once
- **THEN** the backend connects in guest mode, LiveView displays live telemetry including current-ride distance when Refloat supplies it, and no board, session, ride sample, location, controller preference, or learned routing hint is durably written

#### Scenario: Save and connect

- **WHEN** the user selects Save and connect
- **THEN** the backend creates the saved-board identity before application readiness, connects in saved mode, and enables the existing durable session and ride logging behavior

#### Scenario: Save binds an imported board

- **WHEN** a save-and-connect operation produces a stable logical identity that already belongs to an imported saved board
- **THEN** the backend attaches the local discovery association to that board and does not create a duplicate board or split its session history

### Requirement: Guest live flow is fully usable

Guest mode SHALL retain the normal bounded connection lifecycle, including firmware identification, direct-or-CAN routing, controller selection, telemetry polling, reconnect, and explicit disconnect. Guest mode SHALL clearly communicate that the live data is temporary and SHALL not expose Board Profile editing or saved-board history actions.

#### Scenario: Guest controller selection

- **WHEN** guest discovery finds multiple controllers
- **THEN** LiveView presents the same bounded controller choice and the selected route is held only for the active connection

#### Scenario: Guest reconnect

- **WHEN** a guest connection temporarily disconnects
- **THEN** the backend retries the guest generation without creating a saved board or session, and LiveView recovers the guest state

#### Scenario: Guest disconnect

- **WHEN** the user disconnects a guest connection
- **THEN** the active connection is removed and no guest history appears in Sessions

### Requirement: Board history uses one durable source

Board summaries and board-scoped session lists SHALL be derived from the existing saved-device/session catalog and SHALL use bounded cursor context. The implementation MUST NOT add a separate aggregate table, global history cache, or platform-specific frontend data source. Catalog or summary invalidation SHALL refresh the affected board index and route without requiring a full application reload.

#### Scenario: Board catalog update

- **WHEN** a saved session is completed, deleted, or pruned
- **THEN** the relevant board summary and board-history list update from authoritative catalog state

#### Scenario: Stale board page

- **WHEN** a board-history cursor no longer matches the catalog revision or board filter
- **THEN** the backend returns the standard bounded conflict and the frontend restarts that board's first page

### Requirement: Session pruning controls and outcomes

Sessions SHALL offer Prune all across saved boards. Session detail SHALL offer pruning for one eligible ride. The [pruning contract](../backend-contract/spec.md#requirement-irreversible-bounded-ride-pruning) governs which rides can change. The UI SHALL distinguish estimated savings before pruning from measured recovery afterward.

#### Scenario: Review a batch preview

- **WHEN** the [batch preview](../backend-contract/spec.md#requirement-batch-pruning-eligibility-and-savings) completes
- **THEN** the dialog shows eligible and skipped counts and estimated recoverable space, or states that the estimate is unavailable
- **AND** if no rides qualify, including an empty batch, it explains why, disables confirmation and allows another preview after the resolution changes

#### Scenario: Preview or confirmation fails

- **WHEN** a ride cannot be read or the service rejects a stale preview
- **THEN** the dialog shows the error and allows a fresh preview without treating the failure as a skip

#### Scenario: Decide whether to resume

- **WHEN** the service [awaits a restart decision](../backend-contract/spec.md#requirement-explicit-batch-restart-decision)
- **THEN** the UI explains that committed changes remain and offers Resume and Stop without choosing automatically
- **AND** after the user stops the batch, the prompt does not return for that operation

#### Scenario: Report the outcome

- **WHEN** pruning completes, stops or is cancelled
- **THEN** a dismissible summary shows the [outcome](../backend-contract/spec.md#requirement-prune-completion-and-deferred-space-recovery), counts of pruned and unchanged sessions, and recovered space when measured
- **AND** deferred or incomplete cleanup is reported without a blocking alert. A storage failure shows actionable guidance alongside committed progress

### Requirement: Export all board sessions

The board-history menu SHALL offer Export all as Float View archives or CSV ZIPs. Each action SHALL deliver one ZIP containing individual exports of every non-active session belonging to that board at request time, independently of loaded history pages. The UI SHALL explain that active recordings are skipped, disable export for empty history and while busy, and report success or failure.

#### Scenario: Export beyond the visible page

- **WHEN** the user exports a board with more sessions than the loaded history page
- **THEN** the ZIP contains every eligible session for that board, excludes other boards and active recordings, and uses the chosen individual export format

#### Scenario: Recording or empty history

- **WHEN** the selected board has an active recording or no exportable sessions
- **THEN** recording continues unchanged and no partial or empty bundle is presented as success

### Requirement: Bulk export progress dialog

Board export SHALL open an accessible modal immediately and block repeated activation. It SHALL show preparation status followed by completed and total session counts, offer Cancel during preparation, and remain open while accepted cancellation stops the worker. Success, cancellation and failure SHALL be distinct. Dismissal during preparation SHALL request cancellation, and native save/share cancellation SHALL remain available after preparation.

#### Scenario: Cancel preparation

- **WHEN** the user cancels a board export while its worker is running
- **THEN** the dialog reports cancellation in progress until cleanup finishes, no partial file is downloaded or presented, and another export can subsequently start

#### Scenario: Insufficient storage for export

- **WHEN** the [bulk export storage check](../backend-contract/spec.md#requirement-bulk-export-disk-admission) fails or encoding runs out of space
- **THEN** the error tells the user to free storage before retrying

#### Scenario: Large session encoding

- **WHEN** one session takes a long time to encode
- **THEN** the dialog retains honest completed-session counts and does not fabricate within-session percentages

### Requirement: Verified controllers determine saved-board ownership

Saved activation SHALL require a meaningful selected controller UUID and resolve board ownership by its derived portable identity. It SHALL reuse an exact saved/imported match or create a separate board with default configuration. A local Bluetooth association SHALL be a reconnect hint and SHALL NOT override verified identity. Reassociation SHALL atomically detach that transport from any other board, preserving existing board identities, profiles and history.

#### Scenario: Unknown controller on a familiar transport

- **WHEN** a familiar Bluetooth transport identifies a controller UUID with no saved match
- **THEN** activation creates a separate board and its future sessions use that board's identity and default configuration
- **AND** the previous board retains its identity, configuration and history with no local association

#### Scenario: Known controller on another board's transport

- **WHEN** a verified controller matches an existing or imported board while the local transport is associated with another board
- **THEN** activation reuses the exact UUID match and atomically moves the local association without merging histories or copying profiles

#### Scenario: Same controller through a new transport

- **WHEN** an existing controller is verified through a different local Bluetooth identifier
- **THEN** its board and history remain the same and its local reconnect association is refreshed

#### Scenario: Missing or invalid identification

- **WHEN** saved activation lacks a meaningful controller UUID
- **THEN** it fails without creating a board or changing an existing association, configuration or session ownership

#### Scenario: Reassociation fails

- **WHEN** board capacity or a catalog failure prevents creation or association
- **THEN** the entire reassociation rolls back and the former association and owned data remain intact

#### Scenario: Supported stored identities

- **WHEN** supported stored or imported history has an opaque identity that does not match the verified controller
- **THEN** it remains supported and intact without automatic renaming, merging or deletion

### Requirement: Portable recording identity survives import

A supported session archive's recording UUID SHALL survive import and subsequent re-export. Import of an existing recording ID on the same board SHALL retain the destination recording in full, including its pruning state, and reuse its ID. An existing ID belonging to another board SHALL fail without reassignment. Existing supported stored sessions SHALL remain intact; earlier duplicates with unrelated IDs SHALL NOT be inferred or merged by timestamps or sample similarity.

#### Scenario: Re-import an individual archive

- **WHEN** a session archive is imported twice or exported again after import
- **THEN** its recording ID remains stable and importing it again creates no second session
