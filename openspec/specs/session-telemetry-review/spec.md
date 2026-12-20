# Session Telemetry Review Specification

## Purpose

Define how riders inspect recorded telemetry and transitions in completed sessions and Current ride. [Navigation](../app-navigation/spec.md#requirement-current-ride-access) governs entry and return. [Location review](../session-location-review/spec.md) governs the recorded map.

## Requirements

### Requirement: Detailed historical telemetry review

Review SHALL load metadata first and disclose pruning. Authenticated columnar series, sample windows and chronological transition pages SHALL follow the [backend limits](../backend-contract/spec.md#requirement-bounded-telemetry-serialization) and preserve [field units and nullability](../backend-contract/spec.md#requirement-live-and-historical-telemetry-symmetry).

#### Scenario: Inspect a recorded fixture

- **WHEN** a rider opens a fixture-generated session after disconnect
- **THEN** its recorded detailed fields and observed transitions remain available for inspection

#### Scenario: Review field weakening

- **WHEN** a session includes field-weakening current and high duty
- **THEN** historical detail shows both raw series in their contract units, with each field assigned to its metadata-defined chart group

### Requirement: Historical chart groups and scales

Review SHALL group compatible fields by metadata while preserving independent source columns. Each group SHALL share one vertical axis. Fixed axes SHALL retain their specified bounds. Automatic axes and displayed minima and maxima SHALL use only finite readings from visible lines within the viewport and any active map filter. Axis labels and tooltips SHALL format values consistently. Multi-field groups SHALL show one line per field and a legend below the plot.

#### Scenario: Automatic voltage scale

- **WHEN** the rider hides a charging voltage line at 0 V while pack voltage ranges from 72 to 76 V
- **THEN** the axis fits the pack readings and the displayed minimum and maximum are 72 and 76 V
- **AND** showing charging voltage again brings 0 V back into the range

#### Scenario: Fixed load scale

- **WHEN** the rider hides a load line while duty cycle remains visible
- **THEN** the shared axis still spans `0%` to `100%` and duty cycle tooltips display the underlying ratios as percentages

#### Scenario: Compare temperatures

- **WHEN** a session contains motor temperature and controller temperature
- **THEN** motor and controller temperatures appear as separate colored lines on one shared axis in the [rider’s preferred temperature unit](../app-appearance/spec.md#requirement-consistent-measurement-presentation)

#### Scenario: Missing or unavailable field

- **WHEN** [published session metadata](../backend-contract/spec.md#scenario-published-historical-fields) omits a metric because it was never recorded
- **THEN** review offers no line or chart for that metric
- **WHEN** a recorded metric has no readings in the selected time or map range
- **THEN** the chart remains available and indicates the absence of readings in that range
- **WHEN** a requested group column is absent, null, or split by a continuity gap
- **THEN** the affected line remains unavailable or broken without being replaced by zero, connected across the gap, or allowed to block other loaded lines in the group

#### Scenario: Recreated session route

- **WHEN** the session route or frontend controller is recreated
- **THEN** metadata-defined grouping and axis policies are rebuilt, all lines start visible, and no prior route’s hidden-line state or stale geometry is applied

### Requirement: Historical chart legends

Chart controls, legends and session annotations SHALL follow the [shared telemetry interaction rules](../live-board-dashboard/spec.md#requirement-detailed-telemetry-interactions) on desktop and touch. Each legend item SHALL expose and toggle only its line’s visibility. Visibility changes SHALL follow the [chart scaling rules](#requirement-historical-chart-groups-and-scales) without changing backend data, series requests or the shared time viewport.

#### Scenario: Show or hide one chart line

- **WHEN** the user activates a legend item with a primary pointer, touch, keyboard, or assistive technology
- **THEN** only that line toggles in the SVG, exactly once, and the legend exposes its new pressed state

#### Scenario: Hidden legend item remains discoverable

- **WHEN** a line is hidden
- **THEN** its legend label remains present, greyed, and struck through, with accessible text indicating that activation will show the line again

#### Scenario: Hide every line

- **WHEN** the user hides every line in a multi-field chart
- **THEN** the chart and legend remain available, no line is rendered, and any legend item can restore its line without changing the shared viewport

### Requirement: Progressive responsive SVG chart groups

One route-scoped controller SHALL own metadata, history revision, gap policy, elapsed viewport, request generations and independent loading and error states for series groups and events. It SHALL bound cache entries and decoded bytes, and abort or ignore obsolete work on resize, snapshot or revision replacement, gap policy change, navigation or frontend recreation.

#### Scenario: Load complete charts together

- **WHEN** the controller groups fields for series requests
- **THEN** each chart's inputs belong to one loading group, even when the chart combines stable fields and negotiated extensions
- **AND** each requested field belongs to exactly one group and each group respects the [backend request limits](../backend-contract/spec.md#requirement-bounded-telemetry-serialization)
- **AND** if adding the next chart would exceed the field limit, that chart starts a new group

#### Scenario: Initial visible group

- **WHEN** metadata is available and the first chart group has a positive measured width
- **THEN** that group is requested before offscreen groups and produces a useful overview without waiting for the complete catalog

#### Scenario: Scroll to a later group

- **WHEN** a later group approaches the viewport after zoom or pan changed the shared range
- **THEN** one reusable intersection boundary triggers prefetch of nearby chart groups for the newest snapshot, range and measured resolution

#### Scenario: Responsive resize

- **WHEN** the chart width changes repeatedly during layout or orientation changes
- **THEN** integer CSS-pixel bucket targets are coalesced and geometry converges on the latest width without duplicating equivalent requests
- **AND** ordinary series use reduced range queries while [energy](#requirement-session-energy-chart) uses retained counter samples

#### Scenario: Frontend recreation

- **WHEN** the WebView or route controller is replaced
- **THEN** native logging continues, obsolete requests/cache are released, and a new controller reconstructs metadata and visible history from the backend

#### Scenario: Navigate from a later group

- **WHEN** a pan or zoom settles while a later group is visible
- **THEN** review SHALL prioritize the visible charts for the new range without waiting for distant charts
- **AND** scrolling back SHALL restore the current range at the requested resolution, preserving gaps, extrema and annotations

### Requirement: Session energy chart

The energy chart SHALL use at most one [reduced series query](../backend-contract/spec.md#requirement-resolution-aware-historical-series) per selected view and derive the lines from exact retained watt-hour readings. It SHALL accumulate increases independently from the first sample with all recorded counters valid. Zooming and map filtering SHALL preserve the session totals at each timestamp.

#### Scenario: Derive net energy before chart reduction

- **WHEN** both counters are recorded
- **THEN** review computes `netEnergyWh` as energy drawn minus energy recovered at each valid sample before reducing the lines for display, preserving net peaks and negative values
- **AND** only recorded counters are requested from the backend

#### Scenario: Only one counter recorded

- **WHEN** the session contains only one energy counter
- **THEN** the chart shows its change without a net energy line

#### Scenario: Missing readings and counter resets

- **WHEN** a counter reading is missing
- **THEN** the affected line and any net line break at that sample
- **WHEN** a counter decreases
- **THEN** the affected line and any net line break at the reset and resume with the accumulated energy preserved
- **AND** the lower reading becomes that counter's new baseline without adding energy for the reset, while an unaffected counter continues independently
- **AND** review indicates visible resets and explains that totals include only recorded increases

#### Scenario: Reset outside the selected range

- **WHEN** one or both counters reset before a zoomed window or between included map intervals
- **THEN** the chart includes observed increases before and after every reset in the running totals and retains the gaps between displayed intervals

#### Scenario: Energy continuity across pages

- **WHEN** a visible interval spans multiple pages of retained samples
- **THEN** the chart SHALL follow the [historical continuity setting](#requirement-configurable-historical-continuity-threshold), using the same retained-sample gap policy as exact sample queries in automatic mode and elapsed differences for an explicit threshold

### Requirement: Shared bounded historical viewport

All loaded charts SHALL share one inclusive elapsed viewport bounded by the published session range with a minimum one-millisecond span. During pan or pinch the chart SHALL transform and clip existing paths on animation frames without fetching series on each pointer move.

#### Scenario: Input settles

- **WHEN** a pan or zoom ends
- **THEN** the controller aborts the prior generation and requests refined geometry at the current resolution
- **AND** it renders only results matching the latest session, history revision, snapshot, gap policy, fields, range, buckets and generation
- **AND** uncached pan and zoom follow the [reference-device performance target](../backend-conformance/spec.md#requirement-representative-long-session-performance-gate)

#### Scenario: Pinch into a short incident

- **WHEN** two touch contacts narrow a four-hour overview to a short elapsed range
- **THEN** the current SVG responds during the gesture and the settled chart replaces it with extrema-preserving range data

#### Scenario: Range zoom

- **WHEN** a background drag selects an elapsed range near either session edge
- **THEN** the selected range remains clamped to the published session bounds, superseded work is cancelled, and the newest matching response wins

#### Scenario: Full-range reset

- **WHEN** reset is activated by pointer, keyboard, or assistive technology
- **THEN** all chart groups return to the published complete elapsed range through the same bounded request model

### Requirement: Continuous chart pan previews

When a pan exposes time beyond loaded detail, visible charts SHALL refresh from bounded series reads during the gesture, coalescing movement and reusing available traces while waiting. Preview reads SHALL preserve recording gaps and leave the committed range unchanged.

#### Scenario: Search for a spike

- **WHEN** a rider keeps dragging the timeline window or panning a zoomed plot past the loaded range
- **THEN** visible groups show readings for newly exposed time before release, including groups first opened while zoomed
- **AND** continued movement can refresh the preview again without waiting for the drag to stop

#### Scenario: Finish or interrupt a preview

- **WHEN** a preview read fails or arrives after cancellation or release
- **THEN** it cannot clear or replace the current plot
- **AND** cancellation restores the previous range while release refines the final range

### Requirement: Chart navigation

Mouse gestures, direct touch gestures and focused keyboard shortcuts SHALL control the shared viewport, subject to [map filtering](../session-location-review/spec.md#requirement-map-owns-filtered-chart-navigation). A native Reset button SHALL appear while zoomed. Changing the range SHALL pause [Current ride following](../app-navigation/spec.md#requirement-ongoing-ride-review).

#### Scenario: Mouse gestures

- **WHEN** the rider hovers over a plot
- **THEN** the plot inspects the hovered time
- **AND** a left-button drag selects a range to zoom into, a right-button drag pans, and a click or middle-button drag leaves the range unchanged

#### Scenario: Direct touch gestures

- **WHEN** the rider taps or drags horizontally on a plot
- **THEN** the selected time remains visible across plots after release and vertical scrolling until moved or cleared
- **AND** a vertical swipe alone neither selects a point nor pauses following
- **WHEN** the rider double-taps a plot or moves two fingers together or apart
- **THEN** the range zooms around the tapped position or tracks both finger separation and midpoint translation without a mode switch
- **AND** cancellation discards navigation previews

#### Scenario: Navigate the whole ride with one hand

- **WHEN** zoomed without map filtering
- **THEN** a shared time ruler shows the window within the whole session, with elapsed time labels and available marker and fault indicators
- **AND** adjusting either end resizes the window, dragging the window pans and tapping outside recenters it
- **AND** even when the window spans less than a pixel, the center grip remains separate from the handles and dragging its width pans one visible window
- **AND** ordinary range limits, recording breaks, keyboard access and settled range requests apply

#### Scenario: Select an annotation

- **WHEN** a touch selects a ride marker or timed fault
- **THEN** supporting mobile hosts give brief selection feedback once and unavailable feedback never blocks selection

#### Scenario: Focused keyboard navigation

- **WHEN** a rider tabs to a chart
- **THEN** the plot shows focus and explains its shortcuts
- **AND** Left and Right pan earlier and later, `+` and `-` zoom in and out around the center, and Home resets the range
- **AND** focus stays on that plot as the charts refresh, leaving browser shortcuts and keys outside the plot unaffected

### Requirement: Synchronous crosshair tooltip presentation

One crosshair SHALL synchronize elapsed time across charts. Each loaded group SHALL derive tooltip values synchronously from its series without an exact-value request. Tooltips SHALL show field labels, formatted values and units, stay inside the viewport, keep markers visible and let pointer events reach the plot. Pointer leave SHALL dismiss hover inspection only. Updated geometry SHALL keep the crosshair and tooltip aligned.

#### Scenario: Shared chart inspection

- **WHEN** pointer or touch inspection activates an elapsed position
- **THEN** every chart with loaded data renders its own tooltip from the corresponding loaded series values at the shared position

#### Scenario: Consolidated multi-line tooltip

- **WHEN** inspection is active on a chart with multiple visible lines
- **THEN** exactly one tooltip is rendered for that chart, its value lines are separated vertically and colored to match their line tokens, and each marker uses the shared elapsed position and its field’s corresponding y-position
- **AND** nearby [pause details](../ride-continuity/spec.md#requirement-compact-confirmed-recording-breaks) remain in the chart’s accessible description and are omitted from the tooltip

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

- **WHEN** the visible range contains more transitions than fit on one page and the user requests continuation
- **THEN** the next validated page appends in chronological order without duplicates or loss

#### Scenario: Viewport changes during paging

- **WHEN** the user pans or zooms after one or more event pages loaded
- **THEN** old pages and cursors cannot populate the new range and the first new-range page becomes authoritative

### Requirement: Completed and growing session query compatibility

The route-scoped controller SHALL use one published metadata revision and snapshot for every historical request and SHALL be able to replace either with newer metadata without replacing its querying, caching, rendering, tooltip, or event model. A history-revision change SHALL abort and discard every older cache entry, cursor, and series response before refreshing.

#### Scenario: Completed session

- **WHEN** the user opens a completed session
- **THEN** overview, zoom, retained-window, and event queries use its stable final revision and boundary and disclose whether the ride was pruned

#### Scenario: Current ride refresh

- **WHEN** [Current ride](../app-navigation/spec.md#requirement-ongoing-ride-review) receives newer metadata while following a growing recording
- **THEN** the viewer refreshes from the new snapshot using the same query protocol and rendering model as a completed session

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

### Requirement: Independent BMS charts

Session review SHALL label recorded BMS readings distinctly from controller values, use their recorded units and group individual cell voltages within the historical query limits.

#### Scenario: Board with optional BMS readings

- **WHEN** historical fields include BMS and controller readings
- **THEN** riders can inspect both sources, cell voltages, spread and balancing activity without requesting absent fields or drawing through unavailable samples

#### Scenario: Session without a BMS

- **WHEN** a session has no recorded BMS readings
- **THEN** no BMS charts or series requests are added

### Requirement: Whole ride overview

Session review SHALL show a collapsible Ride summary after faults and before the sticky map and scrollable charts. It SHALL open expanded for finished sessions and collapsed for Current ride. Whole-ride figures SHALL use preferred units and remain independent of chart zoom, visibility and map filtering.

#### Scenario: Open and inspect

- **WHEN** a rider opens a session
- **THEN** local start and available end times, ride and total durations, distance, max speed, max duty and sample count are available from metadata
- **AND** the header offers Expand or Collapse and both views keep distance, maximum speed, ride time and total time in the same positions
- **AND** all groups of readings share the same column alignment at each screen size
- **WHEN** a linked statistic is activated by primary pointer, keyboard or assistive input
- **THEN** its chart receives focus below the sticky controls without changing the chart range

#### Scenario: Extended readings

- **WHEN** data is available
- **THEN** the summary shows average riding speed, estimated battery and voltage changes, minimum voltage, consumed, recovered and net energy, net energy per positive distance, maximum temperatures, peak draw and regen power
- **AND** estimated elevation gain and loss suppress small fluctuations and never span missing altitude or route gaps

#### Scenario: Incomplete or growing history

- **WHEN** a ride refreshes or contains gaps or reduced history
- **THEN** the summary retains its expansion state, uses the loaded snapshot and indicates incomplete or reduced data
- **AND** unavailable readings are omitted or marked unavailable and failed extended reads allow retry without blocking the charts

### Requirement: Session actions overlay

Individual session review SHALL present Session actions in a full-screen overlay with grouped cards, icons and switches consistent with Board actions. It SHALL contain focus and support primary pointer, keyboard and assistive activation, Done and Back dismissal.

#### Scenario: Adjust display

- **WHEN** the rider opens Session actions and changes smoothing, ride time, marker visibility or either footpad overlay
- **THEN** the overlay remains open with updated switches and dismissal returns to the same review

#### Scenario: Manage a ride

- **WHEN** the rider opens Session actions
- **THEN** both export formats, prune and delete remain available subject to their eligibility, with a shared explanation during active rides or busy operations
- **AND** eligible active and paused rides retain End ride with confirmation
