# Live Board Dashboard Specification

## Purpose

Define the focused live-board experience, including responsive telemetry, connection and session state, board configuration, and safe disconnect controls.

## Requirements

### Requirement: Focused responsive live dashboard

The live-board screen SHALL remain subordinate without primary tabs. Live SHALL retain its fixed responsive widgets and five configurable boxes; Detailed SHALL group supported telemetry at stable readable positions; Custom SHALL use the saved board's configured widgets. All views SHALL keep unavailable placeholders and readable narrow layouts. Custom SHALL NOT be required to contain every telemetry field.

#### Scenario: First live sample

- **WHEN** a connected board publishes its first live sample
- **THEN** the selected view replaces applicable placeholders with available readings without changing configured widget order

#### Scenario: Before the first sample

- **WHEN** a connection is active but no sample is available
- **THEN** the selected view's structure remains visible with placeholders and without layout movement

#### Scenario: Narrow viewport

- **WHEN** the selected view is rendered on a narrow mobile viewport
- **THEN** its readings remain readable without horizontal page scrolling or unintended omission

#### Scenario: Future telemetry field

- **WHEN** the contract gains another supported live telemetry field
- **THEN** Detailed assigns it an intentional group rather than a catch-all field bucket, and existing custom layouts remain unchanged

### Requirement: Live connection-state presentation

The dashboard SHALL show the resolved board name, connection state, controller route, VESC and Refloat versions and VESC access mode when known. It SHALL label direct routes as direct and CAN routes with their CAN ID. Only `ready` connections SHALL show readings at normal brightness. Other states SHALL retain and dim the latest sample. The dashboard SHALL hide private controller identifiers and limit sample age to [Detailed view](#requirement-detailed-sample-timing).

#### Scenario: Direct connection

- **WHEN** authoritative state reports a ready direct controller
- **THEN** the live firmware information identifies the controller connection as direct

#### Scenario: CAN connection

- **WHEN** authoritative state reports a ready controller on CAN ID `42`
- **THEN** the live firmware information identifies the connection as CAN ID `42`

#### Scenario: Test firmware access label

- **WHEN** authoritative firmware information reports an audited nonzero test-version marker
- **THEN** the live firmware information shows `Read/write` beside the VESC and Refloat versions

#### Scenario: Read-only firmware access

- **WHEN** the controller provides read-only access
- **THEN** the live firmware information shows a generic read-only label

#### Scenario: Transient reconnect

- **WHEN** a ready connection enters `reconnecting`
- **THEN** the status changes to reconnecting and the latest readings remain visible with dimmed presentation

#### Scenario: Reconnect succeeds

- **WHEN** a reconnecting connection returns to `ready`
- **THEN** the status returns to connected and readings return to normal presentation as persisted updates resume

#### Scenario: Unsupported firmware

- **WHEN** firmware identity is known and marked unsupported
- **THEN** the live view presents the stable unsupported-controller or unsupported-Refloat issue, starts no polling or new session, and retains any previously persisted sample in dimmed presentation

#### Scenario: Recoverable connection failure

- **WHEN** authoritative state contains a failed active connection and connection issue
- **THEN** the live view explains that bounded issue, keeps board configuration and disconnect available, and offers retry for the same device

#### Scenario: Retry after configuration

- **WHEN** the user corrects or clears the preferred CAN ID and activates retry
- **THEN** the frontend sends `device.connect` for the same failed `deviceId` once and follows the new authoritative generation

#### Scenario: Incomplete Board Profile

- **WHEN** the connected board's profile is incomplete
- **THEN** profile completeness does not block or add a warning to the live dashboard

### Requirement: Active-session live summary

For saved connections, Detailed view SHALL show an Active session section with sample count, ride time, total time, distance, maximum speed and maximum duty cycle. The values SHALL come from the same authoritative snapshot as the latest persisted sample. For guest connections, Detailed view SHALL omit the entire Active session section and keep live telemetry available.

#### Scenario: Persisted sample updates summary

- **WHEN** a saved-mode sample is successfully persisted
- **THEN** the dashboard receives the resulting latest sample and current active-session aggregates in one newer authoritative snapshot

#### Scenario: Guest sample updates live view

- **WHEN** a guest sample is published for live display
- **THEN** the dashboard updates its telemetry and may show current-ride `distanceM` when Refloat supplies it, without fabricating session aggregates or a lifetime odometer value
- **AND** Board actions and [Live charts](#requirement-live-charts-overlay) explain that guest rides are not saved. Detailed view shows no session rows or placeholders

#### Scenario: Unavailable aggregate

- **WHEN** an optional saved-session aggregate has not been established
- **THEN** its assigned cell displays a placeholder. A measured zero remains visible as zero

### Requirement: Momentary Remote tilt surface

The Live Refloat menu SHALL expose Remote tilt for capability-supported boards across all Live views. Opening it SHALL send no input. The control SHALL start centered and display the board-reported tilt angle when available. Release, cancellation, loss of availability, close and lifecycle interruption SHALL center the control and end the gesture. The view SHALL show actionable availability when an eligible board is temporarily blocked.

#### Scenario: Hold and release

- **WHEN** the rider begins a fresh primary gesture, drags from its origin and then releases
- **THEN** the control follows displacement, springs to center and requests neutral without waiting for the next periodic update

#### Scenario: Default slider direction

- **WHEN** Remote tilt opens with its default direction
- **THEN** moving up lowers the nose and moving down raises it

#### Scenario: Touch drag anywhere on the rail

- **WHEN** a touch gesture starts anywhere within the slider rail
- **THEN** it controls the slider without scrolling the panel, even if the panel can otherwise scroll

#### Scenario: Reverse slider direction

- **WHEN** the user enables Reverse slider direction
- **THEN** the labels and gesture mapping swap, any active gesture ends, and changing the option supplies no new tilt input

#### Scenario: Restore the saved slider direction

- **WHEN** the user returns to Remote tilt after recreating the frontend or restarting the app
- **THEN** the panel uses the saved app-wide slider direction and opens centered

#### Scenario: Stock UART arbitration

- **WHEN** the rider opens Remote tilt on a compatible board
- **THEN** the panel explains that phone input shares the board's UART remote input

#### Scenario: Prepare Refloat settings in the app

- **WHEN** the connected board needs Refloat setup
- **THEN** the panel overlays the setup action on the disabled rail and offers to prepare the settings in the in-app editor for review before writing

### Requirement: Extensible live action menu

The live header SHALL open one accessible Board actions overlay. Actions SHALL use shared line icons and grouped cards, with dashboard choices first and Back to app and Done in the header. Refloat and controller mutations SHALL respect authoritative readiness, pending state and confirmation. The overlay SHALL contain focus and support keyboard, assistive and primary-pointer activation.

#### Scenario: Open menu

- **WHEN** the user activates the live header menu trigger on a ready writable connection
- **THEN** a keyboard- and pointer-operable menu presents the applicable Refloat controls with confirmed state alongside the current view, configuration and connection actions
- **AND** the selected dashboard choice has a distinct fill and outline

#### Scenario: Saved identity pending

- **WHEN** an active connection has not yet produced a saved-device identity
- **THEN** Board profile is unavailable while applicable live-only Refloat controls, connection state, and disconnect remain usable

#### Scenario: Lighting unavailable

- **WHEN** Refloat INFO reports no lighting capability
- **THEN** the corresponding menu switches are omitted, configured lighting boxes show unavailable state and no lighting request is issued

#### Scenario: Read-only or reconnecting connection

- **WHEN** firmware is read-only or the active connection is not ready
- **THEN** Refloat mutation actions are visibly unavailable while their last confirmed state may remain displayed and disconnect remains usable
- **AND** a pending Refloat or controller mutation keeps its control unavailable until it settles

#### Scenario: Confirm package disablement

- **WHEN** the user chooses to disable an idle enabled Refloat package
- **THEN** an explicit warning explains that balancing will be disabled and sends the request only after confirmation

#### Scenario: Confirm flywheel engagement

- **WHEN** the user chooses to enable flywheel from an eligible idle normal state
- **THEN** an explicit warning requires the board to be disengaged, nose-up, and balanced before confirmation sends the request

#### Scenario: Flywheel mode actions

- **WHEN** authoritative state reports active flywheel mode
- **THEN** a non-dismissible modal overlay blocks the normal application, explains that the board must be disengaged, and presents a single **Disable** button that can issue only the flywheel-disable request

#### Scenario: Flywheel disable remains pending or fails

- **WHEN** Disable is activated while its mutation is pending or the exact command cannot be transmitted or confirmed
- **THEN** no other application action becomes available and the overlay remains until fresh authoritative telemetry reports flywheel disabled

#### Scenario: Clearable fatal latch

- **WHEN** authoritative state reports a latched Refloat fatal error and no active firmware fault
- **THEN** the Faults and errors action opens fault details, which offer Clear fatal error when the latch is clearable and remove it after a confirmed clear

#### Scenario: Primary and keyboard activation

- **WHEN** a Refloat action is activated by primary pointer or keyboard/assistive click
- **THEN** exactly one backend request is issued, while non-primary activation, pointer cancellation and the guarded synthetic click do not activate it again

#### Scenario: Confirm controller shutdown

- **WHEN** the user chooses Shut down controller on an eligible idle connection
- **THEN** a modal warns that not every controller supports software shutdown, that unsupported hardware may remain on, and that the board must be stationary before **Shut down** sends exactly one request while **Cancel** sends none

#### Scenario: Shutdown transmission is not power confirmation

- **WHEN** the backend accepts a shutdown command but the connection remains available
- **THEN** the frontend does not claim that power-off succeeded and continues to render the authoritative connection after pending intent clears

#### Scenario: Shutdown causes transport loss

- **WHEN** an accepted shutdown powers off the controller and its attached transport
- **THEN** the live view exits through the normal user-initiated disconnect presentation without showing an automatic-reconnect failure

#### Scenario: Fault and location actions

- **WHEN** firmware fault, IMU timeout or a fatal latch remains active
- **THEN** Faults and errors appears as a warning in the board section
- **WHEN** there are only retained fault occurrences
- **THEN** the same action is shown with neutral styling
- **WHEN** neither current nor retained faults exist
- **THEN** the action is omitted
- **WHEN** a saved connection lacks location authorization
- **THEN** Ride location appears as a warning in the board section

#### Scenario: Direct shortcuts and connection actions

- **WHEN** a connected rider opens Board actions
- **THEN** applicable lighting, Remote tilt, package, Tunes and Refloat configuration actions are directly accessible
- **AND** Disconnect and Shut down share one split row, and ride finalization remains available through the paused ride or session surfaces
- **AND** Back to app opens Sessions without changing the connection

### Requirement: Live board configuration

Board profile SHALL open the shared [Board Profile editor](../app-navigation/spec.md#requirement-routed-saved-board-configuration) over Live for the identified active board.

#### Scenario: Open live configuration

- **WHEN** the user selects Board profile
- **THEN** the editor shows the board's resolved name, editable custom name, read-only platform Bluetooth identifier when available, optional preferred CAN ID and remaining Board Profile fields

#### Scenario: Reconnecting while configuring

- **WHEN** the active connection begins reconnecting while its editor is open
- **THEN** local board configuration remains usable and the underlying live status reflects reconnecting

### Requirement: Conditional disconnect confirmation

Disconnect SHALL proceed without confirmation only when the latest persisted ride state is exactly `idle`. Disconnect SHALL pause eligible saved rides. The live menu SHALL omit End ride. Ride finalization remains available from supported ride and session surfaces. A non-idle, unknown, or unavailable latest ride state SHALL require explicit confirmation before the disconnect request is sent.

#### Scenario: Idle disconnect

- **WHEN** the latest persisted ride state is `idle` and the user selects Disconnect
- **THEN** the frontend requests disconnect immediately and returns Home after authoritative state removes the active connection

#### Scenario: Riding disconnect

- **WHEN** the latest persisted ride state is not `idle` and the user selects Disconnect
- **THEN** the frontend requests confirmation and disconnects only after the user confirms

#### Scenario: No live sample

- **WHEN** no latest persisted sample is available and the user selects Disconnect
- **THEN** the frontend requests confirmation before disconnecting

### Requirement: Ambiguous controller prompt

The shared live view SHALL present an accessible modal controller-selection prompt whenever authoritative state is `selecting_controller`. It SHALL state how many VESC controllers were found, list every CAN-ID-sorted candidate's CAN ID and available display-safe identifying information, identify unsupported VESC versions, and require an explicit supported choice before sending `device.selectController`. Disconnect MUST remain available.

#### Scenario: Two controllers found

- **WHEN** state contains two current controller candidates
- **THEN** the prompt explains that two VESC controllers were found and renders both CAN IDs with their available hardware/model, firmware name, and VESC version

#### Scenario: Unsupported candidate

- **WHEN** a candidate has `vescSupported` false
- **THEN** the prompt keeps it visible with an unsupported explanation and disables its selection control

#### Scenario: Candidate activated

- **WHEN** the user activates one candidate with a primary pointer or keyboard
- **THEN** the frontend sends one selection request, prevents duplicate activation while pending, and follows subsequent authoritative state

### Requirement: Detailed sample timing

In Source availability, Detailed view SHALL show Realtime sample as the local observation time (`HH:mm:ss.SSS`) and Slow sample as the age of the latest slow reading relative to the device clock. Age SHALL update while the sample is retained, even without new telemetry. The same rules apply to [compact and selectable readings](../refloat-telemetry-pipeline/spec.md#requirement-durable-detailed-telemetry-lifecycle).

#### Scenario: Retained sample during reconnect

- **WHEN** the device reconnects with no new readings for five seconds
- **THEN** the realtime timestamp stays fixed and a slow reading that was 250 ms old is now 5.25 seconds old, rounded for display

#### Scenario: Missing or invalid timestamps

- **WHEN** either timestamp is missing or invalid
- **THEN** its row shows `Unavailable` independently of the other row
- **AND** a slow observation in the future shows `Unavailable` until the device clock catches up

### Requirement: Detailed live board telemetry

The shared live dashboard SHALL present available detailed telemetry in coherent groups for motion, electrical load, temperatures, rider input, control contributions, and accumulated values. It SHALL clearly distinguish measured, requested, directional, filtered, booster, and field-weakening currents in amperes and duty as a ratio. It SHALL NOT derive or display torque or current utilization. Missing values SHALL display as unavailable rather than zero.

#### Scenario: Detailed dynamic session

- **WHEN** a Refloat 1.2.3 session supplies full dynamic telemetry
- **THEN** the dashboard can display its IMU, footpad, current, ATR, tilt, remote, and core motor values without platform branching

#### Scenario: Legacy unavailable value

- **WHEN** the selected legacy detail level does not provide a field shown by the dashboard
- **THEN** that field is hidden or marked unavailable and is not displayed as zero

### Requirement: Shared charging indication

The Live header, Live and Custom battery widgets and Detailed view SHALL use the same charging state. Charging requires a ready board and either the Refloat charging flag or an attached BMS reporting `CHARGING` in a fresh snapshot. Current alone SHALL NOT imply charging. Detailed view SHALL show the combined state as Charging and the raw firmware flag separately as Refloat charging.

#### Scenario: Only the BMS reports charging

- **WHEN** Refloat reports no charging and the attached BMS reports `CHARGING` in a fresh snapshot
- **THEN** the header and battery widgets indicate charging even at zero measured current
- **AND** Detailed view shows Charging as active and Refloat charging as inactive

#### Scenario: BMS freshness changes

- **WHEN** the BMS snapshot reaches five seconds old, has an invalid or future timestamp, or the BMS is no longer attached
- **THEN** it no longer contributes to charging, even when no new snapshot arrives
- **AND** a ready board can still indicate charging through Refloat

#### Scenario: Retained sample during reconnection

- **WHEN** the connection leaves the ready state with a retained charging flag
- **THEN** the combined charging indication stays inactive until the connection is ready

#### Scenario: Alerts while charging

- **WHEN** the ready board reports charging and an active alert
- **THEN** firmware faults and IMU timeouts take priority in the header and [voltage warnings](#requirement-live-battery-voltage-warning-presentation) take priority in battery widgets

### Requirement: Live semantic board states

The live experience SHALL surface package state and mode, footpad state, wheelslip, darkride, charging, stop condition, setpoint adjustment or pushback type, alert reason, and bounded firmware fault with accessible text and non-color-only distinctions.

#### Scenario: Duty pushback

- **WHEN** telemetry reports running state, duty pushback, and a duty alert reason
- **THEN** the live view identifies duty pushback distinctly from high-voltage, low-voltage, temperature, speed, and firmware-fault states

#### Scenario: Wheelslip and footpad

- **WHEN** wheelslip is active and only one footpad side is engaged
- **THEN** both states are conveyed accessibly and neither is inferred solely from current or speed

### Requirement: Detailed historical telemetry review

Session review SHALL expose metadata first, then the same supported detailed fields through bounded authenticated columnar series and sample-window requests, plus observed semantic transitions through chronological event pages. It SHALL preserve nullability and units, allow inspection of fixture-generated scenes after disconnect, cap each data request to 16 fields/1,024 buckets/65,536 observations, cap sample pages at 2,000 rows and event pages at 500 rows, and disclose retained/pruned history metadata. The review SHALL compose compatible fields into metadata-defined visual chart groups without changing the independent field columns returned by the data service. Each chart group SHALL use one y-axis: either an explicitly defined fixed domain or a deterministic domain derived from all finite values in the group, including lines currently hidden from view. Display formatting SHALL be consistent between axis labels and tooltip values; bounded ratio fields SHALL be able to show their semantic percentage range without changing transported values. A multi-field group SHALL render one line per field and a legend below the plot. During inspection, each chart group SHALL render one tooltip at the shared elapsed position, with one newline-separated, field-colored value line for each visible field and a marker at that field’s corresponding y-position.

#### Scenario: Review field weakening

- **WHEN** a session includes field-weakening current and high duty
- **THEN** historical detail shows both raw series in their contract units, with each field assigned to its metadata-defined chart group

#### Scenario: Review bounded duty cycle

- **WHEN** a session contains duty-cycle ratios within the normal bounded range
- **THEN** the duty-cycle chart always includes `0%` and `100%` as its axis endpoints and tooltip values use the same percentage formatting

#### Scenario: Compare temperatures

- **WHEN** a session contains motor temperature and controller temperature
- **THEN** both fields appear as separate colored lines in one temperature chart with one shared °C axis, a legend underneath, and one consolidated tooltip containing separate colored lines for both values

#### Scenario: Hidden line does not change the shared scale

- **WHEN** one line in a multi-field chart is hidden through its legend
- **THEN** the remaining line is omitted from the SVG while the chart domain, ticks, viewport, series requests, and other line states remain stable

#### Scenario: Missing or unavailable field

- **WHEN** a requested group column is absent, null, or split by a continuity gap
- **THEN** the affected line remains unavailable or broken without being replaced by zero, connected across the gap, or allowed to block other loaded lines in the group

#### Scenario: Recreated session route

- **WHEN** the session route or frontend controller is recreated
- **THEN** metadata-defined grouping and axis policies are rebuilt, all lines start visible, and no prior route’s hidden-line state or stale geometry is applied

### Requirement: Detailed telemetry interactions

Any interactive telemetry disclosure, group selector, chart control, session annotation control, or historical chart legend SHALL use native semantics, appropriate `touch-action`, primary Pointer Events with cancellation, and a guarded keyboard and assistive-technology click path without double activation. A chart legend item SHALL expose whether its associated line is visible, SHALL toggle only that line, and SHALL remain operable on desktop and touch clients. Hidden legend items SHALL be visibly greyed and struck through and SHALL also expose an equivalent non-color state. Legend state SHALL not change historical request bounds, viewport state, or backend data.

#### Scenario: Touch disclosure

- **WHEN** a primary touch pointer opens a detailed telemetry group in a frequently updating live view
- **THEN** it opens exactly once and remains operable while samples continue updating

#### Scenario: Non-primary activation

- **WHEN** a non-primary pointer or cancelled gesture targets a detailed telemetry control
- **THEN** no action is performed

#### Scenario: Prompt recovered

- **WHEN** the frontend is recreated while selection remains pending
- **THEN** the prompt is reconstructed from `state.get` without starting another connection or discovery request

#### Scenario: User disconnects instead

- **WHEN** the user chooses to disconnect while the prompt is visible
- **THEN** the frontend requests disconnection and closes the prompt when authoritative state removes the active connection

#### Scenario: Show or hide one chart line

- **WHEN** the user activates a legend item with a primary pointer, touch, keyboard, or assistive technology
- **THEN** the associated line toggles exactly once, the legend exposes the new pressed/visibility state, and all other lines remain unchanged

#### Scenario: Hidden legend item remains discoverable

- **WHEN** a line is hidden
- **THEN** its legend label remains present, greyed, and struck through, with accessible text indicating that activation will show the line again

#### Scenario: Hide every line

- **WHEN** the user hides every line in a multi-field chart
- **THEN** the chart and legend remain available, no line is rendered, and any legend item can restore its line without changing the shared viewport

#### Scenario: Consolidated multi-line tooltip

- **WHEN** inspection is active on a chart with multiple visible lines
- **THEN** exactly one tooltip is rendered for that chart, its value lines are separated vertically and colored to match their line tokens, and each value has a marker at the same elapsed x-position

### Requirement: Progressive responsive SVG chart groups

One route-scoped session controller SHALL own metadata, history revision, captured gap policy, the shared elapsed viewport, request generations, bounded cache, and independent loading/error state for series groups and events. After measuring a positive width it SHALL load the first visible stable group, use one reusable intersection boundary to prefetch nearby stable or extension groups for the current viewport, and abort or ignore obsolete work on resize, snapshot or revision replacement, gap-policy change, navigation, or frontend recreation. Stable groups SHALL contain at most nine fields and negotiated extensions SHALL be chunked into groups of at most eight. Cache ownership SHALL be bounded by both entry count and decoded bytes.

#### Scenario: Initial visible group

- **WHEN** metadata is available and the first chart group has a positive measured width
- **THEN** that group is requested before offscreen groups and produces a useful overview without waiting for the complete catalog

#### Scenario: Scroll to a later group

- **WHEN** a later group approaches the viewport after zoom or pan changed the shared range
- **THEN** the reusable loader requests that group for the newest snapshot, range, and measured resolution rather than the original overview

#### Scenario: Responsive resize

- **WHEN** the chart width changes repeatedly during layout or orientation changes
- **THEN** integer CSS-pixel bucket targets are coalesced and geometry converges on the latest width without fetching lossless history or duplicating equivalent requests

#### Scenario: Frontend recreation

- **WHEN** the WebView or route controller is replaced
- **THEN** native logging continues, obsolete requests/cache are released, and a new controller reconstructs metadata and visible history from the backend

### Requirement: Shared bounded historical viewport

All loaded charts SHALL share one inclusive elapsed viewport bounded by the published session range with a minimum one-millisecond span. Visible native buttons SHALL provide zoom in/out, pan earlier/later, and full-duration reset. During a pan or pinch, current bounded paths SHALL provide animation-frame transform/clip feedback without a series request per pointer move; after input settles, the controller SHALL abort the prior generation, request refined current-resolution geometry, and render only a response matching the newest session, history revision, snapshot, gap policy, fields, range, buckets, and generation. An uncached settled pan or zoom SHALL target 250 milliseconds on the iPhone 12 and Samsung Galaxy S9 reference devices; exceeding the target SHALL NOT turn a bounded cancellable operation into a correctness failure.

#### Scenario: Pinch into a short incident

- **WHEN** two touch contacts narrow a four-hour overview to a short elapsed range
- **THEN** the current SVG responds during the gesture and the settled chart replaces it with extrema-preserving range data within the target

#### Scenario: Range zoom

- **WHEN** a background drag selects an elapsed range near either session edge
- **THEN** the selected range remains clamped to the published session bounds, superseded work is cancelled, and the newest matching response wins

#### Scenario: Full-range reset

- **WHEN** reset is activated by pointer, keyboard, or assistive technology
- **THEN** all chart groups return to the published complete elapsed range through the same bounded request model

### Requirement: Synchronous crosshair tooltip presentation

Crosshair position SHALL map to elapsed time, and each loaded chart group SHALL derive its tooltip values synchronously from the loaded series at that position. One shared crosshair SHALL synchronize elapsed position across the charts without issuing an exact-value lookup request. Tooltips SHALL show the field label, formatted value, and unit, remain within the visible viewport, keep the inspected field markers visible, and not intercept plot pointers. Pointer leave SHALL dismiss the inspection, and newer series geometry SHALL keep the crosshair and tooltip position coherent.

#### Scenario: Shared chart inspection

- **WHEN** pointer or touch inspection activates an elapsed position
- **THEN** every chart with loaded data renders its own tooltip from the corresponding loaded series values at the shared position

#### Scenario: Tooltip near an edge

- **WHEN** inspection occurs near a chart edge
- **THEN** the tooltip repositions within the visible chart viewport without obscuring or capturing the plot pointer

### Requirement: Historical chart time display

The session review menu SHALL offer a **Show ride time** toggle under Chart display. By default, chart tooltips SHALL show elapsed session time. When enabled, all chart tooltips, including elevation, SHALL show accumulated riding time. The choice SHALL apply to the open review. Inspection, chart geometry, map synchronization and recording-break annotations SHALL continue to use the session timeline.

#### Scenario: Inspect after a stop or reconnect

- **WHEN** the rider switches the tooltip to Ride time
- **THEN** tooltip timestamps exclude idle time and recording interruptions while preserving the shared inspected point
- **AND** switching back restores the session timestamp

#### Scenario: Pruned or unavailable data

- **WHEN** the riding clock is reconstructed from pruned samples
- **THEN** the tooltip identifies the result as estimated
- **WHEN** the riding clock is loading or unavailable
- **THEN** the tooltip indicates that state without presenting session time as ride time

### Requirement: Range-bound historical transition pages

The session feature SHALL request chronological transition pages for the current history revision, snapshot, and visible elapsed range, preserve deterministic order without duplicate rows, expose explicit continuation controls, and discard the cursor/page collection when the revision, snapshot, or range changes. It SHALL never automatically accumulate all session transitions in memory.

#### Scenario: Continue events

- **WHEN** more than 500 transitions exist in the visible range and the user requests continuation
- **THEN** the next validated page appends in chronological order without duplicates or loss

#### Scenario: Viewport changes during paging

- **WHEN** the user pans or zooms after one or more event pages loaded
- **THEN** old pages and cursors cannot populate the new range and the first new-range page becomes authoritative

### Requirement: Completed and growing session query compatibility

The route-scoped controller SHALL use one published metadata revision and snapshot for every historical request and SHALL be able to replace either with newer metadata without replacing its querying, caching, rendering, tooltip, or event model. A history-revision change SHALL abort and discard every older cache entry, cursor, and series response before refreshing. This change SHALL continue to enter history through the sessions screen; presenting active-session history from the live screen and presenting ride-prune controls are deferred.

#### Scenario: Completed session

- **WHEN** the user opens a completed session
- **THEN** overview, zoom, retained-window, and event queries use its stable final revision and boundary and disclose whether the ride was pruned

#### Scenario: Future active-session entry point

- **WHEN** a future live-screen feature supplies newer active-session metadata
- **THEN** the existing historical controller can refresh the growing ride through the same protocol and rendering model

#### Scenario: Ride pruned outside the route

- **WHEN** refreshed metadata reports a newer history revision
- **THEN** the controller rejects every stale result and reconstructs the viewport from retained history without claiming that removed samples remain exact

### Requirement: Configurable historical continuity threshold

The shared settings UI SHALL expose an optional history-gap threshold stored in seconds. It SHALL accept only finite values from 0.1 through 3,600, SHALL allow the value to be cleared to automatic mode, and SHALL explain that automatic mode uses ride phase, persistence cadence, and retained pruning resolution. A settings revision SHALL invalidate series geometry whose cache key captured another gap policy without invalidating retained sample rows solely because continuity presentation changed.

#### Scenario: Set explicit threshold

- **WHEN** a user saves a valid threshold in seconds
- **THEN** subsequent chart requests and cache keys capture that value and gaps appear wherever an elapsed delta exceeds it

#### Scenario: Restore automatic gaps

- **WHEN** the user clears the configured value
- **THEN** subsequent charts use the phase- and resolution-aware derived default and explain that automatic mode is active

### Requirement: Live location option and warning

The live dashboard SHALL present a small non-blocking location option or warning whenever recording is disabled, permission is unresolved/denied, or location is unavailable while a board is connected. The warning SHALL not obscure board telemetry or prevent disconnect/configuration actions.

#### Scenario: Recording disabled

- **WHEN** a board is connected and `locationRecordingEnabled` is false
- **THEN** the live view offers the location-recording option without claiming that permission is missing

#### Scenario: Permission required

- **WHEN** recording is enabled but location permission is unresolved or denied
- **THEN** the live view shows a compact warning that identifies location recording as unavailable and provides the permission action

#### Scenario: Board-only fallback

- **WHEN** the user leaves location disabled or declines permission
- **THEN** the live dashboard continues presenting current board telemetry and session summaries with no map requirement

### Requirement: Re-prompt or settings activation

Activating the live location option/warning SHALL invoke the shared contract permission action. The frontend SHALL not perform platform detection; the backend SHALL choose an OS re-prompt when possible or platform settings navigation otherwise.

#### Scenario: Re-prompt available

- **WHEN** the user activates the warning and the OS allows another permission prompt
- **THEN** the native backend presents the prompt and publishes the resulting status

#### Scenario: Settings required

- **WHEN** the user activates the warning after a permanent denial or restricted state
- **THEN** the native backend presents the platform settings destination or reports a bounded unavailable error while board logging remains active

### Requirement: Location status recovery

The live dashboard SHALL derive its warning and option from complete authoritative state and SHALL recover it after a frontend recreation without storing permission state only in the WebView.

#### Scenario: Recreated live view

- **WHEN** the live WebView reconnects during an active session
- **THEN** it renders the current location status/action availability from `state.get` and does not require a new board connection

### Requirement: Conditional BMS menu action

The shared live-board menu SHALL contain one `BMS` action after at least one VBMS identity has been detected in the current connection generation and SHALL omit it while no BMS identity is known or status is `not_found`. The same frontend behavior SHALL apply on desktop and touch clients without platform branching.

#### Scenario: BMS becomes detected

- **WHEN** auxiliary discovery identifies a direct or CAN-routed VBMS
- **THEN** the next authoritative state causes the live menu to expose the BMS action

#### Scenario: No BMS detected

- **WHEN** auxiliary discovery is incomplete without a candidate or completes as `not_found`
- **THEN** the live menu contains no BMS action and controller telemetry remains unchanged

#### Scenario: Ambiguous or unavailable BMS

- **WHEN** detected BMS state is `ambiguous` or `unavailable`
- **THEN** the BMS action remains available so the user can inspect status and corrective guidance

### Requirement: Auxiliary BMS overlay

The BMS action SHALL open a [full-screen overlay](../app-navigation/spec.md#requirement-full-screen-overlays) showing authoritative route, status, freshness, voltage, current, state of charge and health, cell voltages and balancing, sensor and device temperatures, humidity, pressure, session and lifetime counters, and optional data version and status. Values SHALL use configured units where applicable and explicit placeholders for unavailable readings.

#### Scenario: Attached BMS values

- **WHEN** the BMS overlay opens with an attached complete snapshot
- **THEN** readings have stable labels and bounded cell voltage rows follow the reported cell order

#### Scenario: Version 1 BMS temperatures

- **WHEN** BMS data version 1 reports the five fixed temperature readings
- **THEN** the temperature section groups the coldest and hottest cell probe readings and the individual probes under Battery cells, with individual probes in reported order
- **AND** the chip, MOSFET, ambient, and humidity sensor temperatures appear under BMS and environment, with chip and hottest-cell readings shown once each
- **AND** unavailable temperatures retain a visible placeholder

#### Scenario: Other BMS temperature layouts

- **WHEN** the data version is absent or unrecognized, or version 1 reports fewer than five temperature entries
- **THEN** the temperature section numbers the sensor readings in source order and shows the separate IC, highest cell, and humidity sensor readings

#### Scenario: Stale retained values

- **WHEN** status is unavailable and a prior snapshot remains
- **THEN** the overlay visibly marks the values stale and shows their age rather than presenting them as current

#### Scenario: Multiple BMS candidates

- **WHEN** status is ambiguous
- **THEN** the overlay lists bounded CAN-ID-sorted display-safe candidates, polls none, and directs the user to set `preferredBmsCanId` in Board Profile

#### Scenario: Frontend recreation with open route

- **WHEN** the WebView is recreated and navigates back to the live board while detected BMS state remains authoritative
- **THEN** the menu and newly opened overlay reconstruct without requesting historical or platform-specific BMS data

### Requirement: Accessible BMS interactions

The BMS menu action SHALL use native button semantics, primary Pointer Events with cancellation, appropriate `touch-action` and guarded keyboard and assistive activation to open the [auxiliary BMS overlay](#requirement-auxiliary-bms-overlay) once per activation.

#### Scenario: Primary pointer activation

- **WHEN** a primary pointer activates the enabled BMS action in a frequently updating live view
- **THEN** exactly one overlay opens and the synthesized click does not activate it again

#### Scenario: Non-primary pointer activation

- **WHEN** a non-primary pointer activates the BMS action
- **THEN** no overlay opens

#### Scenario: Keyboard activation and dismissal

- **WHEN** the focused BMS menu item is activated by keyboard and the overlay is later dismissed
- **THEN** it opens exactly once and dismissal returns focus to the Board actions button

### Requirement: Dedicated standalone BMS page

The shared frontend SHALL route an active connection with authoritative `deviceKind: bms` to a dedicated full-page BMS experience that reuses the same BMS content component as the live-board overlay. The page SHALL present authoritative status, freshness, values, unavailable state, and units, expose disconnect, and omit board views, Refloat controls, controller shutdown, Board configuration, ride state, and session controls.

#### Scenario: Standalone BMS becomes classified

- **WHEN** an accepted asynchronous connection publishes `deviceKind: bms`
- **THEN** the frontend replace-navigates to the BMS page and renders the current authoritative BMS state

#### Scenario: Board connection remains live

- **WHEN** the active connection publishes `deviceKind: board`
- **THEN** the frontend uses the existing live-board page and retains the BMS overlay for any auxiliary BMS

#### Scenario: Frontend recreation

- **WHEN** the WebView is recreated while a BMS-only connection remains active
- **THEN** bootstrap state routes directly to the BMS page without restarting native discovery or polling

#### Scenario: BMS disconnect

- **WHEN** the user activates disconnect from the standalone BMS page
- **THEN** the shared device disconnect method runs once and successful authoritative removal returns navigation to Home

#### Scenario: Route mismatch

- **WHEN** the BMS page observes no active connection or a board connection, or the live page observes a BMS connection
- **THEN** it replace-navigates to Home or the authoritative connection-kind route without exposing incompatible controls

### Requirement: Generated Refloat configuration experience

The live-board action surface SHALL present `Configure Refloat` after configuration discovery begins and `Tunes…` when an exact supported package identity is available. Configure Refloat SHALL open a full-height responsive editor generated from bounded normalized schema pages, with a native selector that presents one logical schema subgroup at a time, search scoped to the selected subgroup, typed controls, on-demand sanitized help, source selection between current and defaults, dirty and validation state, a bounded write diff, explicit persistent-write confirmation, operation progress, and unsaved-change handling. The editor SHALL combine consecutive or non-consecutive transport pages with the same exact group and subgroup identity into one ordered logical subgroup without changing complete-editor draft, validation, or write behavior. Each field SHALL expose a `(?)` help button instead of permanently rendering its description; activation SHALL open a non-urgent modal dialog containing that field's label and help text, with bounded dismissal, focus containment, and focus restoration. Persistent schema fields such as LEDs On and Headlights On SHALL be labelled as startup defaults, while the live boxes SHALL label the dedicated lighting controls as current runtime state. In flywheel mode schema/default inspection may remain available, but reading current, editing or saving from current, persistent write, and Tune apply SHALL be visibly unavailable until normal mode and a fresh current read are established. It SHALL never render raw XML or infer protocol encodings. Every interactive control MUST retain native semantics, primary-pointer cancellation behavior, guarded keyboard/assistive click behavior, and focus restoration without double activation.

#### Scenario: Open generated editor

- **WHEN** a user opens Configure Refloat on a ready supported connection
- **THEN** the editor opens in a [full-screen overlay](../app-navigation/spec.md#requirement-full-screen-overlays) and loads current values, selects the first available logical subgroup, and renders only that subgroup's schema-defined fields with their types, choices, units, bounds, and steps

#### Scenario: Navigate schema subgroups

- **WHEN** the user selects another subgroup
- **THEN** the editor replaces the visible fields with that logical subgroup while preserving all draft values, validation state, dirty state, and schema order across the complete configuration

#### Scenario: Chunked logical subgroup

- **WHEN** one schema group and subgroup is delivered across multiple bounded transport pages
- **THEN** the selector exposes one option for that exact pair and the selected logical subgroup contains all of its fields in received order

#### Scenario: Ambiguous subgroup labels

- **WHEN** more than one schema group contains the same subgroup name
- **THEN** the selector qualifies those otherwise ambiguous option labels with their group and retains each exact group/subgroup pair as a distinct destination

#### Scenario: Search selected subgroup

- **WHEN** the user searches while a subgroup is selected
- **THEN** only that subgroup's fields are filtered using its group, subgroup, field name, label, and help text, navigation does not change, and an empty match is visibly reported

#### Scenario: Show field help

- **WHEN** the user activates a field's `(?)` help button by primary pointer, keyboard, or assistive click
- **THEN** exactly one modal dialog shows the field's presented label and sanitized help text, contains one explicit dismissal action, supports Escape and backdrop dismissal, contains focus while open, and restores focus to the triggering button when dismissed

#### Scenario: Load package defaults

- **WHEN** the user selects Read default values
- **THEN** the draft changes to the complete device-reported defaults, is visibly marked as not yet written, current board state remains unchanged, and the selected subgroup is retained

#### Scenario: Confirm persistent write

- **WHEN** an eligible valid draft differs from the latest current values, including values changed outside the selected subgroup
- **THEN** the UI presents a bounded complete field diff and warning and sends exactly one complete write only after explicit confirmation

#### Scenario: Invalid or read-only draft

- **WHEN** any field is invalid including a field outside the selected subgroup, the connection is not writable, safety state is ineligible, or schema/current identity is stale
- **THEN** Write is visibly unavailable and no mutation request is sent

#### Scenario: Reconnect while editing

- **WHEN** the board reconnects while an editor draft is dirty
- **THEN** editing becomes non-writable and the draft is not applied until the active schema/current identity is re-established and explicitly reconciled

#### Scenario: Schema replacement changes navigation

- **WHEN** schema replacement removes the selected exact group/subgroup identity
- **THEN** the editor falls back to the first available logical subgroup rather than retaining a stale selection

#### Scenario: Flywheel while editing

- **WHEN** authoritative state enters flywheel while the editor is open
- **THEN** current values and any current-based draft become stale, all device-write actions except the separate eligible flywheel-disable control are unavailable, and a fresh current read is required after normal mode returns

#### Scenario: Runtime and persistent lighting

- **WHEN** runtime lighting differs from `leds.on` or `leds.headlights_on` in the configuration
- **THEN** the UI presents the values as current runtime override and persistent startup default respectively rather than implying they have diverged accidentally

### Requirement: Saved Tune library

Tunes SHALL open a [full-screen overlay](../app-navigation/spec.md#requirement-full-screen-overlays) listing all saved Tunes, with backend-matched Tunes first. Cards SHALL show the version label defined by [Tune family compatibility](../refloat-configuration/spec.md#requirement-bounded-tune-family-compatibility). The library SHALL support saving, renaming, describing and deleting Tunes with revision-conflict recovery.

#### Scenario: Browse a mixed library

- **WHEN** the user opens Tunes and scrolls through the library
- **THEN** each Tune appears once, even when compatible and unfiltered pages overlap
- **AND** each card shows its name, version label, optional description and availability

#### Scenario: Describe saved Tunes

- **WHEN** the library describes what a Tune contains
- **THEN** it identifies the portable Refloat settings and makes no claim of compatibility with upstream QML Tunes or migrations

#### Scenario: Manage an incompatible Tune

- **WHEN** a saved Tune is incompatible with the connected board
- **THEN** its card shows `Unavailable` and selecting it explains whether the version family or configuration differs
- **AND** rename and delete remain available. Overwrite is disabled and no apply request is sent

#### Scenario: Apply Tune

- **WHEN** the user selects a compatible Tune
- **THEN** the UI follows [Tune review and confirmation](../refloat-configuration/spec.md#requirement-review-tune-application-before-writing) and reports a successful write only after verified readback

#### Scenario: Version changes

- **WHEN** the user reopens Tunes after the connected package changes
- **THEN** the library reflects compatibility with the new board configuration without changing stored Tunes

### Requirement: Shared estimated battery percentage in live views

The live power widget and Detailed view SHALL prefer the shared battery estimate. Both SHALL fall back to a valid controller reading only when a saved board lacks estimation configuration. Detailed view and the widget's accessible label SHALL identify the source. Text, fill, colour thresholds and accessibility SHALL use the same rounded integer percentage. Detailed view SHALL show the controller reading exactly once, as either the primary fallback or a separate diagnostic row.

#### Scenario: Raw controller percentage outside the display range

- **WHEN** the estimate is 50 percent and the controller reports a fraction of 1.1
- **THEN** the primary readings and widget fill remain at 50 percent
- **AND** the secondary Controller-reported battery level row shows 110 percent. This diagnostic row preserves finite readings above 100 percent or below zero without clamping

#### Scenario: Controller percentage disagrees

- **WHEN** an active sample reports controller level 0.8 and the shared estimate is 0.5
- **THEN** both primary percentage displays and widget fill use 50 percent
- **AND** the detailed controller-reported field shows 80 percent

#### Scenario: Missing estimate

- **WHEN** a saved board lacks estimation configuration and reports battery level 0.8
- **THEN** both primary percentage displays and widget fill use 80 percent with controller-reported source semantics and a battery setup warning
- **AND** Detailed view shows no second controller row

#### Scenario: Reported zero or unavailable value

- **WHEN** a saved board lacks estimation configuration
- **THEN** a reported fraction of zero displays 0 percent
- **AND** if the reading is missing, non-finite or outside `[0, 1]`, the primary percentage is unavailable with no fabricated fill or duplicate diagnostic row
- **AND** the battery setup warning remains available in either case

#### Scenario: Other estimate failures

- **WHEN** estimation is unavailable because of a series mismatch, missing voltage, or a guest or BMS-only connection
- **THEN** the primary percentage stays unavailable and the missing-configuration fallback and setup warning are not shown

#### Scenario: Voltage and charging indicators

- **WHEN** the selected percentage source changes or becomes unavailable
- **THEN** raw pack voltage and charging indication remain independent of that selection
- **AND** the widget uses the same resolved series count as estimation for per-cell voltage and marks that voltage unavailable when the count is unknown

#### Scenario: Zero or missing pack voltage

- **WHEN** the controller reports zero pack voltage
- **THEN** Live, Detailed and Custom display zero wherever pack voltage is shown
- **AND** Live shows `0.00 V` per cell when the series count is known and omits the cell reading when it is unknown
- **WHEN** the pack voltage is missing
- **THEN** the pack reading is unavailable and no per-cell voltage is calculated

#### Scenario: Connection becomes nonready

- **WHEN** the last sample and matching estimate are retained while reconnecting
- **THEN** both views retain the same selected percentage and source using their existing dimmed/stale presentation

### Requirement: Saved board battery estimation controls

[Board Profile](../app-navigation/spec.md#requirement-routed-saved-board-configuration) and Live battery setup SHALL share a Basic/Advanced segmented control, validation and revisioned saves. Basic SHALL offer searchable presets and summarize configured values. Advanced SHALL validate the cell profile, series and parallel counts, optional pack capacity and display-empty voltage. It SHALL explain that the 3.0 V default and overrides affect only the displayed estimate.

#### Scenario: Configure a saved board

- **WHEN** the user selects P45B, valid pack counts, and a valid empty voltage
- **THEN** the existing profile request saves the settings and Live and Detailed use the resulting estimate
- **AND** reopening either editor restores the saved values

#### Scenario: Keyboard and touch configuration

- **WHEN** the user activates or changes an estimation control in either mode with keyboard or a primary pointer
- **THEN** the intended interaction occurs once without duplicate saves caused by synthesized clicks

#### Scenario: Generic profile and incomplete setup

- **WHEN** a preset lacks a dedicated curve
- **THEN** Basic applies its generic curve without displaying approximation wording, a missing-curve warning or extra confirmation
- **WHEN** estimation configuration is incomplete
- **THEN** the contextual live battery setup warning remains distinct from general profile completeness, and unrelated board operations remain available

### Requirement: Search and browse battery presets

Basic SHALL group presets by manufacturer and show each pack's cell, series and parallel counts, and nominal capacity when available. Search SHALL filter by manufacturer, pack name, cell, or S/P counts and leave configuration unchanged until explicit selection. The custom option SHALL remain available before and after filtering.

#### Scenario: Find a particular pack variant

- **WHEN** a rider searches for `19s2p rs50`
- **THEN** the list shows matching manufacturer groups and specifications
- **AND** explicit activation applies the chosen preset through the existing save path

#### Scenario: No matching preset

- **WHEN** search finds no match
- **THEN** Basic displays an empty state and offers Custom / not listed, which opens Advanced without saving a preset

### Requirement: Live battery setup

When a saved board lacks estimation settings, Live and Detailed SHALL show a warning button labelled `Battery setup required` beside the primary percentage. The button SHALL open the [shared battery editor](#requirement-saved-board-battery-estimation-controls) in a [full-screen overlay](../app-navigation/spec.md#requirement-full-screen-overlays) for that board. Only one board configuration overlay SHALL be active at a time.

#### Scenario: Open battery setup

- **WHEN** the user activates the warning by primary pointer, keyboard or assistive technology
- **THEN** the overlay shows the saved battery settings and omits unrelated Board Profile controls
- **AND** it explains that Float View uses the [controller percentage when available](#requirement-shared-estimated-battery-percentage-in-live-views) until setup is complete and that configuration improves the estimate

#### Scenario: Cancelled or non-primary activation

- **WHEN** a pointer gesture is cancelled or a non-primary pointer activates the warning
- **THEN** no overlay opens

#### Scenario: Configuration becomes complete

- **WHEN** the saved settings take effect and Float View supplies an estimate
- **THEN** Live and Detailed switch to the estimate and remove the warning without reconnecting
- **AND** the overlay stays open and removes the fallback explanation

#### Scenario: Configuration conflict

- **WHEN** the user opens battery settings to [resolve a series-count mismatch](#requirement-explain-battery-configuration-conflicts)
- **THEN** the overlay explains the mismatch and omits the fallback explanation

#### Scenario: Validation or persistence failure

- **WHEN** a battery edit fails validation or the save fails
- **THEN** the editor shows the error and the percentage and warning continue to reflect only accepted settings

#### Scenario: Return to the dashboard

- **WHEN** the overlay closes after the setup warning has disappeared
- **THEN** focus returns to Board actions

#### Scenario: Telemetry and board lifecycle

- **WHEN** telemetry refreshes or the same saved board reconnects while the overlay is open
- **THEN** in-progress input is preserved
- **AND** if the active board changes or the edited board is removed, the editor closes without applying its queued edits to another board

### Requirement: Named presets and non-destructive setup modes

An unconfigured battery or saved named preset SHALL open in Basic; an existing partial or custom battery without preset identity SHALL open in Advanced. Changing modes SHALL preserve drafts and saved values without issuing a save or resetting defaults, including preventing a toggle-induced blur from committing a field. Custom selection SHALL open Advanced without changing stored settings. An explicit named preset selection SHALL apply all battery defaults as one revisioned operation, preserve unrelated profile values, and retain its selected name across reopening and view recreation. The system SHALL NOT infer a branded preset from matching electrical settings or controller identity. Advanced S/P/profile changes departing from the preset SHALL clear the preset identity atomically; capacity and display-empty overrides SHALL retain it. Effective manual S/P changes SHALL clear prior capacity unless the same patch explicitly replaces it; curve-only changes SHALL retain capacity. Advanced SHALL offer an explicit reset to a named battery's defaults without relying on selecting an unchanged option. Basic SHALL summarize actual saved/draft values, including blank or overridden capacity, rather than silently restore nominal values. Failed saves SHALL remain visible as unsaved drafts; authoritative percentage changes SHALL use accepted state only.

#### Scenario: One-step named setup

- **WHEN** an unconfigured saved board selects Floatwheel ADV2
- **THEN** one save applies its identity, 20S2P counts, Samsung 50S profile, 10 Ah nominal capacity, and 3.0 V display-empty default
- **AND** both editors reopen with that name and the accepted values

#### Scenario: Preset without a dedicated curve

- **WHEN** a rider selects Funwheel X7S with P30B cells
- **THEN** setup applies 20S2P, 6 Ah nominal capacity, and the generic profile internally
- **AND** Basic shows the battery name and summary without a generic/approximation label, warning, or additional confirmation
- **AND** valid telemetry can produce an estimate without a missing-configuration warning

#### Scenario: Switching modes with a draft

- **WHEN** a user switches modes after entering a valid or invalid Advanced draft
- **THEN** the draft remains available, no field or preset is saved because of the switch, and switching back restores the same input

#### Scenario: Custom battery and overrides

- **WHEN** a user chooses Custom, edits S/P/profile, or overrides capacity or empty voltage
- **THEN** choosing Custom alone saves nothing, departing S/P/profile clears identity with the edit, effective count changes clear capacity unless explicitly replaced, and capacity/empty overrides retain identity
- **AND** returning to Basic preserves all values and never automatically selects a brand or restores defaults

#### Scenario: Equivalent packs and recreation

- **WHEN** two presets share the same electrical configuration and one is selected successfully
- **THEN** reopening identifies the selected preset by its persisted identity rather than substituting the other name

#### Scenario: Pending selection and failure

- **WHEN** a preset save is pending, rejected, or conflicts while telemetry continues
- **THEN** the draft and save status remain visible, no partial defaults are published, and the live percentage remains tied to accepted configuration
- **AND** rapid selections are serialized and board invalidation cannot redirect pending work

### Requirement: Pack capacity and temporal estimate explanation

The [shared battery editor](#requirement-saved-board-battery-estimation-controls) SHALL accept optional full-pack capacity from 0.1 to 200 Ah. Basic SHALL supply sourced nominal capacity when known and summarize actual settings without requiring manual entry. Advanced SHALL allow entering, overriding or clearing capacity. Capacity SHALL NOT be inferred from a curve name or series count.

#### Scenario: Explain capacity and estimation

- **WHEN** the rider opens Advanced in Board Profile or Live battery setup
- **THEN** inline help directly below the optional pack capacity field explains that total Ah equals cell Ah multiplied by the parallel count, independent of series count. A 20S2P pack with 5 Ah cells has 10 Ah capacity
- **AND** the help explains that Float View tracks charge using battery current and gradually corrects the estimate when voltage settles. Without capacity it uses smoothed voltage readings
- **AND** the field exposes both explanations as its accessible description. Basic mode omits this help

#### Scenario: Optional capacity entry

- **WHEN** a user enters 9 Ah for a 2P pack using 4.5 Ah cells
- **THEN** the saved capacity is 9 Ah regardless of series count and invalid entries receive validation feedback

#### Scenario: No capacity supplied

- **WHEN** an otherwise configured board has no capacity
- **THEN** its voltage-smoothed estimate remains available without a setup warning or controller fallback

#### Scenario: Provisional estimate

- **WHEN** Detailed view shows a charge estimate
- **THEN** it identifies the current estimation method
- **AND** when a connection starts under load or resumes after missing telemetry, it marks the estimate as provisional until it settles

#### Scenario: Sudden voltage sag

- **WHEN** load sharply reduces measured voltage while the tracked percentage changes slowly
- **THEN** Live and Detailed share the same tracked percentage
- **AND** raw voltage, controller percentage, charging state and firmware alerts update without waiting for percentage smoothing

#### Scenario: Preset nominal capacity and override

- **WHEN** a rider selects an ADV2 preset
- **THEN** the saved pack capacity is 10 Ah and Basic summarizes nominal capacity without requiring manual cell calculations
- **WHEN** the rider changes capacity to 8.7 Ah or clears it in Advanced and returns to Basic
- **THEN** the entered value or absence survives mode changes, profile reads, reconnects and view recreation without reapplying the nominal value

#### Scenario: Generic curve with capacity

- **WHEN** a preset with no dedicated curve has valid nominal capacity and observed current
- **THEN** the shared estimator can track charge with its generic voltage observation
- **AND** Basic shows its familiar battery name without generic/approximation wording or a missing-curve warning

#### Scenario: Deliberate preset reset

- **WHEN** a user explicitly re-selects a preset after overriding or clearing capacity
- **THEN** the preset's capacity and other battery defaults are restored in one accepted revision

### Requirement: Hold to configure live boxes

The five live boxes SHALL be configured by a primary-pointer hold, with no short-tap configuration. A completed hold SHALL NOT trigger a tap action. Movement, cancellation, lost capture, hiding and disposal SHALL cancel pending holds. Keyboard and assistive users SHALL have equivalent configuration access. New settings SHALL default to Empty, Wattage, Session timer, Odometer and centre Trip distance; Empty SHALL display Hold to set.

#### Scenario: Hold and cancel

- **WHEN** the user holds a box without moving
- **THEN** the shared picker opens once, while a short numeric tap, cancelled gesture, moved gesture or non-primary pointer opens nothing

#### Scenario: Keyboard configuration

- **WHEN** a keyboard or assistive user configures any box
- **THEN** the same picker and revisioned save flow are available with dismissal and focus restoration

### Requirement: Configurable runtime lighting boxes

The slot catalogue SHALL include Empty, Headlights and LEDs alongside numeric readings. Lighting boxes SHALL display confirmed runtime state and toggle on short tap through existing lighting requests. Unknown, unavailable, read-only, reconnecting and pending states SHALL block mutation while allowing configuration. A hold SHALL configure without changing lights. Accepted settings SHALL persist across frontend and host recreation.

#### Scenario: Tap and confirmation

- **WHEN** an eligible lighting box is tapped
- **THEN** exactly one request is sent, pending feedback retains the confirmed state, and only authoritative updates change the switch

#### Scenario: Hold lighting or failure

- **WHEN** the user holds a lighting box or its toggle request fails
- **THEN** holding opens configuration without toggling, and failure retains confirmed state with visible feedback

#### Scenario: Persist choices

- **WHEN** any combination of five valid numeric, empty or lighting choices is saved
- **THEN** both host integrations retain the exact choices and reject unknown fields or an invalid slot count

### Requirement: Maximum speed dashboard reading

Live slots and Custom widgets SHALL offer Max speed from the same authoritative current-ride peak. It SHALL use the selected speed units and one decimal place, show unavailable data consistently, and support the existing numeric widget presentations and revisioned settings/profile saves on both hosts.

#### Scenario: Shared metric and imperial display

- **WHEN** Max speed is selected in Live and Custom
- **THEN** both show the same current-ride peak in km/h or mph according to the unit preference

#### Scenario: Configuration and recreation

- **WHEN** a Max speed choice is saved and the view is recreated
- **THEN** the choice survives and displays the shared current-ride peak without starting another collector

### Requirement: Explicit live view selection

The live header SHALL expose directly selectable Live, Detailed and Custom choices for saved boards, indicate the selected view, and support hold-to-edit widgets in Custom. Guest connections SHALL retain Live and Detailed without Custom. Selecting a view SHALL NOT change connection, recording or telemetry policy.

#### Scenario: Select any eligible view

- **WHEN** a saved-board user opens the view choices
- **THEN** all three views are labelled and directly reachable without cycling through another view

#### Scenario: Guest connection

- **WHEN** the active connection is a guest
- **THEN** existing Live and Detailed views remain accessible and no durable dashboard is created

### Requirement: Parent-owned live warning overlay

Firmware-fault and Refloat-disabled warnings SHALL appear above Live, Detailed and Custom independently of widget selection and scrolling, with accessible text and existing action gates. Menus and dialogs SHALL NOT contain warning panels. Modal presentation SHALL conceal and disable the dashboard presenter without shifting its layout. Authoritative safety modals SHALL retain precedence.

#### Scenario: Dashboard without a gauge

- **WHEN** a firmware fault or Refloat-disabled state occurs in a custom dashboard with no gauge
- **THEN** the warning remains visible with its eligible action and is not duplicated in a widget

#### Scenario: Editing and safety precedence

- **WHEN** a warning appears while configuring a widget
- **THEN** warning panels are concealed and inert behind the modal, remain outside it and reappear on the dashboard after dismissal
- **WHEN** authoritative flywheel state requires its non-dismissible safety overlay
- **THEN** that overlay retains its existing exclusive interaction policy

### Requirement: Live charts overlay

The Live action menu SHALL offer `Live charts…` on saved and guest board connections. It SHALL open a [full-screen overlay](../app-navigation/spec.md#requirement-full-screen-overlays) on Live using the [shared live trend history](#requirement-shared-bounded-live-trend-history). Opening and closing it SHALL preserve the active connection and recording state.

#### Scenario: Saved recording

- **WHEN** a rider opens `Live charts…` while recording
- **THEN** the overlay shows rolling readings and directs the rider to [Current ride](../app-navigation/spec.md#requirement-current-ride-access) for the full recording
- **AND** dismissing it returns to the same Live dashboard

#### Scenario: Guest readings

- **WHEN** a guest opens `Live charts…`
- **THEN** the overlay shows rolling readings and explains that guest rides are not saved
- **AND** opening it neither creates a recording nor offers recorded history

### Requirement: Shared bounded live trend history

Custom charts and the live-chart overlay SHALL share one in-memory history for the active live screen, limited to 30 seconds and 1,500 points total. History SHALL consume existing delivered samples without additional telemetry requests, durable writes or background collection. Duplicate sample sequences SHALL NOT append duplicate points.

#### Scenario: Several chart widgets

- **WHEN** several custom charts and the live-chart overlay display the same connection
- **THEN** they read one retained sample history, and telemetry cadence, recording cadence and retained point capacity do not increase with chart count

#### Scenario: Switch views or edit

- **WHEN** the user changes live view, resizes, edits widgets or opens and closes the chart overlay
- **THEN** retained history remains available for the same connection within its time and point limits

### Requirement: Live trend continuity and disposal

Trends SHALL preserve missingness and gaps, reject stale arrivals as fresh points, and avoid joining samples across connection generations. Device changes, new generations and sequence resets SHALL clear incompatible history. Leaving the live screen or destroying the frontend SHALL release history and timers. Recreation SHALL begin with empty history and SHALL NOT replay collection or controls.

#### Scenario: Reconnect or sample sequence reset

- **WHEN** a connection generation changes or sample sequence resets
- **THEN** old points are not joined to new samples, while the board's dashboard configuration remains intact

#### Scenario: Missing interval

- **WHEN** no fresh sample arrives for an interval longer than the existing live-chart continuity threshold
- **THEN** trends show a gap or waiting state rather than a fabricated continuous trace

#### Scenario: Frontend replacement or screen exit

- **WHEN** the live screen is disposed or the frontend is recreated
- **THEN** its history and timers are released, and recreated charts begin from fresh delivered samples without reading saved sessions to refill the live buffer

### Requirement: Live battery voltage warning presentation

Standard and custom battery widgets SHALL display the service-confirmed low/overVoltage warning independently of speech settings and cooldown. They SHALL show an icon, Battery low / Over voltage label, amber voltage and a full-track amber outline breathing over three seconds. High warnings SHALL add diagonal hatching. Warnings SHALL override charging animation, preserve actual fill/percentage and use no firmware fault display. Reduced motion SHALL keep steady warning cues.

#### Scenario: Low charge remains visible

- **WHEN** a low warning is confirmed at one percent charge
- **THEN** the whole track outline and Battery low label remain visible while the fill and value remain one percent

#### Scenario: High warning overrides charging

- **WHEN** an over-voltage warning is confirmed while charging
- **THEN** Over voltage, an amber outline and diagonal hatching replace the charging animation without changing the reported charge

#### Scenario: Speech is disabled

- **WHEN** battery speech is disabled, muted, unavailable or cooling down
- **THEN** a confirmed fresh warning remains visible in all battery widget sizes

#### Scenario: Recovery or invalid context

- **WHEN** the shared warning recovers, telemetry becomes stale or the connection/configuration is invalidated
- **THEN** the widget removes warning presentation according to the authoritative snapshot

#### Scenario: Reduced motion

- **WHEN** reduced motion is preferred
- **THEN** labels, steady outlines and high-voltage hatching remain with no warning animation

### Requirement: Independent visual voltage qualification

Visual battery warnings SHALL use fresh unrounded voltage from the ready selected non-BMS board independently of riding state, regen and speech eligibility. No frontend or host SHALL derive voltage thresholds. Speech thresholds, eligibility, confirmation and cooldown SHALL remain unchanged.

#### Scenario: Independent configuration availability

- **WHEN** a guest has valid Refloat limits but no cell profile, or a saved configured board has no valid Refloat limits
- **THEN** the guest can show low but cannot guess high; the configured saved board can show high without guessing low

### Requirement: Earlier low visual threshold

Low visuals SHALL use current resolved Refloat limits L < H and R = H − L, entering strictly below L + 0.25R after two continuous seconds, immediately at or below L. Low SHALL recover after two continuous seconds at or above L + 0.27R. Unavailable Refloat limits SHALL disable low independently of high.

#### Scenario: Earlier low visual without speech

- **WHEN** configured Refloat limits are 60/86 V and fresh voltage stays below 66.5 V but above 62.6 V for two seconds
- **THEN** the widget shows Battery low, including while stationary, without triggering low speech; recovery requires two continuous seconds at or above 67.02 V

### Requirement: Immediate above-full visual threshold

High visuals SHALL enter immediately strictly above the configured cell profile's zero-current full-charge voltage multiplied by its validated series count, independently of capped estimated percentage. High SHALL recover after two continuous seconds at or below 99.5% of that voltage and take priority over low. Missing, invalid or mismatched estimation configuration SHALL disable high independently of low.

#### Scenario: Immediate above-full visual

- **WHEN** a valid configured profile has a full-charge pack voltage of 84 V and the first fresh measurement is strictly above 84 V while stationary or drawing power
- **THEN** the widget immediately shows its high warning even if the estimated percentage is capped at 100, without triggering speech solely because of that visual state

#### Scenario: Equality and recovery

- **WHEN** voltage equals the full-charge voltage with no active warning, or an active high warning falls briefly below its recovery boundary
- **THEN** equality does not enter high and brief recovery does not clear it; sustained fresh recovery for two seconds clears it

### Requirement: Visual freshness and context isolation

Visual inputs SHALL be less than two seconds old. Gaps of at least two seconds and changed threshold, controller or connection context SHALL reset qualification. Profile edits that change or invalidate visual thresholds SHALL clear prior qualification and require subsequent fresh samples.

#### Scenario: Gap or profile edit

- **WHEN** observations stop for at least two seconds or the configured profile changes
- **THEN** prior warning qualification clears and the next sample cannot bridge confirmation or recovery across the gap or edit

### Requirement: IMU timeout warning and historical presentation

The live dashboard SHALL identify an active IMU timeout as a Refloat error without calling it a controller firmware fault or fatal latch. The existing history experience SHALL present timeout activation and clearing beside firmware faults under inclusive wording. A retained IMU stop reason SHALL remain visible as a stop reason after the active error clears.

#### Scenario: Concurrent alerts

- **WHEN** an IMU timeout and controller firmware fault are both active
- **THEN** the live warning and accessible status disclose both without hiding either or offering fatal clear solely for the timeout

#### Scenario: Cleared timeout history

- **WHEN** command 35 recovers a timeout activation and clearing during a saved ride or guest connection
- **THEN** the existing history list shows both with distinct labels and approximate or unavailable ride times, and remains discoverable after clearance

#### Scenario: Healthy connection

- **WHEN** beta2 reports inactive timeout with no fault, latch, or actual alert history
- **THEN** the history action is not shown solely because the timeout capability exists

#### Scenario: Retained stop and recreation

- **WHEN** a cleared timeout leaves stop condition `imuTimeout`, or the frontend is recreated after history was saved
- **THEN** the stop label and recorded history recover from authoritative state without asserting a currently active timeout

### Requirement: Explain battery configuration conflicts

For saved-board `series_mismatch` estimates, all live views SHALL explain that the selected battery's series count disagrees with the controller, the percentage is unavailable, and offer [Live battery setup](#requirement-live-battery-setup). Widgets SHALL identify the mismatch. The editor SHALL explain the conflict and show the controller count when known. Correcting configuration SHALL remove the warning without reconnecting.

#### Scenario: Wrong battery variant

- **WHEN** a user selects an 18S XR Classic battery for a controller reporting 15S
- **THEN** live views explain the cell-count mismatch and offer battery settings
- **AND** percentage remains unavailable rather than substituting controller charge
- **WHEN** the user selects a matching 15S battery
- **THEN** the warning disappears when the authoritative estimate becomes available

### Requirement: Detailed battery configuration

The detailed view SHALL show the saved battery name, series and parallel counts, cell profile and optional pack capacity alongside the controller-reported series count. Saved configuration SHALL remain visible during a series mismatch and refresh after profile revisions without polling on telemetry updates. Missing values and failed reads SHALL be explicit; switching boards SHALL never display the previous board's configuration.

#### Scenario: Inspect conflicting configuration

- **WHEN** the saved battery is 18S2P and the controller reports 15S
- **THEN** the detailed view shows both counts even though the estimate has no resolved series count
- **AND** the saved configuration remains distinct from controller facts
- **AND** both conflicting series-count rows use the warning accent until the mismatch is corrected

### Requirement: Live elevation reading

Live View slots SHALL offer Elevation from the current authorized route fix in metres or feet according to the unit preference. A missing or stale reading SHALL display as unavailable. Selecting Elevation SHALL use the existing slot persistence without requesting location access or starting capture.

#### Scenario: Configure elevation with changing GPS availability

- **WHEN** the rider assigns Elevation to a Live View slot
- **THEN** the slot shows the current value when available and retains its assignment when location recording is disabled or the fix is lost
