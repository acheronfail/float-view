## MODIFIED Requirements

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
