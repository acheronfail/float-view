## MODIFIED Requirements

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
- **THEN** a shared timeline shows the window within the ride with available speed, marker and fault context
- **AND** adjusting either end resizes the window, dragging the window pans and tapping outside recenters it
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

#### Scenario: Tooltip near an edge

- **WHEN** inspection occurs near a chart edge
- **THEN** the tooltip repositions within the visible chart viewport without obscuring or capturing the plot pointer
