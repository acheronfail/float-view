## ADDED Requirements

### Requirement: Live dashboard menu swipe

A deliberate horizontal touch swipe in either direction across Live, Detailed or Custom SHALL open the same menu as the header button on release. The gesture SHALL include inward swipes from either iOS edge and preserve Android system Back. A themed Menu indicator SHALL track progress without moving the dashboard, respect reduced motion and signal readiness with accent colour and available selection feedback.

#### Scenario: Discover and commit

- **WHEN** the user drags horizontally across an eligible dashboard
- **THEN** the indicator appears from the corresponding side near the starting height before activation
- **AND** release beyond the threshold opens the menu once without activating a widget

#### Scenario: Preserve browsing and controls

- **WHEN** the user scrolls vertically, starts diagonally, taps, holds or operates a drag control
- **THEN** the original interaction remains available without opening the menu, even if scrolling later drifts sideways

#### Scenario: Cancel or lose eligibility

- **WHEN** the swipe falls short, reverses below threshold, gains another touch, is cancelled or loses its active dashboard
- **THEN** the indicator withdraws without opening the menu
- **AND** editing, previews, overlays and unavailable menus cannot start a menu swipe
