## MODIFIED Requirements

### Requirement: Complete mandatory contract

Every supported backend SHALL implement the mandatory control and session-data contract. Session-group methods and `session.getDiagnostics` SHALL be absent. Exact retained historical reads use `samples`. The frontend MUST NOT negotiate or branch on optional methods or platform capabilities, except that the mandatory announcement audio state SHALL determine visibility of the iOS-only audio-lowering control and supported system voice-settings action.

#### Scenario: Supported backend

- **WHEN** Android, iOS, or macOS is declared supported
- **THEN** every mandatory control method and session-data request kind is available with the same request, result, event, and error semantics
- **AND** the backend SHALL implement the WebSocket control methods `state.get`, `diagnostics.list`, `diagnostics.capture`, `diagnostics.prepare`, `diagnostics.export`, `diagnostics.clear`, `diagnostics.uiError`, `diagnostics.report`, `uiState.get`, `uiState.set`, `bluetooth.requestPermission`, `bluetooth.scan`, `device.connect`, `device.selectController`, `device.disconnect`, `controller.shutdown`, `refloat.control.set`, `refloat.fatalError.clear`, `savedDevice.update`, `savedDevice.delete`, `settings.update`, `announcements.test`, `announcements.openVoiceSettings`, `boardProfile.get`, `boardProfile.update`, `session.list`, `session.get`, `session.marker.add`, `session.end`, `session.extendPause`, `session.export`, `session.delete`, `session.prune.preview`, `session.prune.start`, and `session.prune.cancel`, plus the authenticated session-data request kinds `series`, `samples`, `events`, `locations`, `markers`, and `connectionContexts`

#### Scenario: Unsupported method

- **WHEN** a request names a method or session-data kind outside the mandatory contract
- **THEN** the backend returns an `invalid_request` error

### Requirement: Current frontend product operations

The contract SHALL support revision-checked saved-device custom-name updates, persisted settings including nullable `historyGapThresholdSeconds`, local versioned Board Profiles, bounded cursor-paginated standalone session summaries, small session metadata retrieval, authenticated bounded historical-data queries, native export presentation, irreversible ride pruning, and deletion with platform-neutral semantics. Session groups, automatic linking, linked rides and group mutations SHALL be absent.

#### Scenario: Published historical fields

- **WHEN** the frontend requests historical data
- **THEN** `session.get` SHALL return the requested summary, ordered available numeric-field descriptors, event count, recorded/stored sample counts, prune metadata, and one published snapshot containing history revision, committed sample sequence, committed event sequence, and committed elapsed boundary, but SHALL NOT contain historical numeric points or transition collections. Historical overview series, exact or retained sample pages, and event pages SHALL use the session-data endpoint and a snapshot returned by `session.get`.
- **AND** available numeric-field descriptors SHALL include only fields with at least one non-null saved value at or before the returned committed sample sequence. Zero SHALL count as a recorded value. Availability SHALL describe the whole published session independently of map or time filters, and SHALL NOT be inferred from firmware version or current settings. Fields absent throughout the session SHALL be omitted; an available field without readings in a selected range SHALL retain the range-specific empty state.

#### Scenario: Firmware does not publish a metric

- **WHEN** a session contains no saved ATR acceleration difference or ATR speed boost values
- **THEN** session metadata omits those descriptors and session review does not offer their charts

#### Scenario: Recorded zero and filtered range

- **WHEN** a field has a saved zero value within the published boundary but no readings in the selected map or time range
- **THEN** metadata retains the field and its chart reports no readings in that range

#### Scenario: Saved board rename

- **WHEN** the frontend supplies a valid custom display name or clears the override at the current saved-device revision
- **THEN** the backend persists it and returns saved-device state with a newer revision and newly resolved display name

#### Scenario: Session review metadata

- **WHEN** the frontend requests `session.get`
- **THEN** the backend returns bounded metadata and one published snapshot in a message no larger than 65,536 UTF-8 bytes without embedding historical series or events

#### Scenario: Session catalog page

- **WHEN** the frontend requests a valid standalone session-list page with a bounded limit and optional cursor
- **THEN** the backend returns summaries ordered by `startedAt` descending with `sessionId` descending tie-breaking, plus an opaque continuation cursor when more rows remain

#### Scenario: Grouping is absent

- **WHEN** the frontend requests state, settings, or supported control methods
- **THEN** no session-group collection, automatic-linking option, linked-ride operation, or group persistence result is exposed

#### Scenario: Historical data review

- **WHEN** the frontend submits an authenticated series, samples, or events request for the returned snapshot
- **THEN** the backend returns the corresponding bounded committed history with the same platform-neutral names, units, nullability, and sequence ordering

#### Scenario: Configure history gaps

- **WHEN** the frontend persists a valid history-gap threshold in seconds or clears it to null
- **THEN** complete application state reports that value and subsequent series requests use the configured threshold or the defined derived default without platform branching
- **AND** numeric thresholds SHALL be finite and from 0.1 through 3,600 seconds. Null or absence SHALL select the derived default

#### Scenario: Diagnostic review

- **WHEN** the frontend submits a samples request for an exact bounded window around a valid elapsed time
- **THEN** the session-data endpoint returns exact pageable retained source samples without creating a separate logging or WebSocket method, equal to the original lossless stream only when the ride has not been pruned

#### Scenario: Native export

- **WHEN** the frontend requests a supported session export
- **THEN** the backend creates the export and invokes the host platform save or share presentation without frontend platform branching, disclosing any pruning policy and recorded-versus-stored counts

#### Scenario: Confirm session deletion

- **WHEN** the backend accepts `session.delete` for a completed session
- **THEN** deletion is final. The next session list, board summary and session storage total exclude it immediately, and new reads and exports cannot open it
- **AND** repeated deletion is harmless. Existing readers and exports may finish. Physical space can be released later, without exposing a cancellation operation

#### Scenario: Cancel pending deletion

- **WHEN** a client attempts to cancel an accepted deletion while an export finishes
- **THEN** the request fails with `invalid_request` and the session remains deleted
