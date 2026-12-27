# Spec Delta

## REMOVED Requirements

### Requirement: Native iOS edge back gesture

**Reason**: Both hands should have the same compact interaction throughout the app.
**Migration**: Use the shared edge Back gesture below in place of the native page slide.

## MODIFIED Requirements

### Requirement: Live dashboard menu swipe

A deliberate horizontal touch swipe in either direction across Live, Detailed or Custom SHALL open the same menu as the header button on release. The gesture SHALL include inward swipes from either iOS edge and preserve Android system Back. A themed Menu indicator SHALL track progress without moving the dashboard, respect reduced motion and signal readiness with accent colour and available selection feedback.

#### Scenario: Discover and commit

- **WHEN** the user drags horizontally across an eligible dashboard
- **THEN** the indicator appears from the corresponding side near the starting height before activation
- **AND** release beyond the threshold opens the menu once without activating a widget

#### Scenario: Preserve browsing and controls

- **WHEN** the user scrolls vertically, continues diagonally without horizontal motion taking the lead, taps, holds or operates a drag control
- **THEN** the original interaction remains available without opening the menu, even if scrolling later drifts sideways

#### Scenario: Cancel or lose eligibility

- **WHEN** the swipe falls short, reverses below threshold, gains another touch, is cancelled or loses its active dashboard
- **THEN** the indicator withdraws without opening the menu
- **AND** editing, previews, overlays and unavailable menus cannot start a menu swipe

## ADDED Requirements

### Requirement: Shared edge Back gesture

An inward touch swipe from either screen edge SHALL request Back once on release for the top dismissible surface or a nested route. A themed Back indicator SHALL follow the drag from that edge without moving the page, matching the Live Menu indicator's threshold, accent colour, reduced motion and available selection feedback. Existing save, cancellation, focus and return behavior SHALL apply. Android system Back retains precedence.

#### Scenario: Curved Back and Menu swipes

- **WHEN** a small vertical or diagonal movement turns into a predominantly horizontal swipe before scrolling takes over
- **THEN** Back and Menu measure horizontal progress from the initial touch and tolerate vertical drift during the swipe
- **AND** once scrolling takes over, later horizontal movement cannot trigger either action

#### Scenario: Nested return

- **WHEN** a user completes an eligible edge swipe from session detail, board history or another nested page
- **THEN** the app performs the same return as its existing Back handler, including list-position restoration

#### Scenario: Guarded surface

- **WHEN** an eligible edge swipe completes while a dismissible surface or guarded editor is above a nested page
- **THEN** shared dismissal and save guards handle the request before any parent navigation

#### Scenario: Dismiss Live Board actions

- **WHEN** the user completes an edge swipe with Board actions open on Live
- **THEN** the menu closes to the same dashboard and subsequent horizontal swipes can open it again
- **AND** a stale Back gesture cannot leave the dashboard or activate a menu item

#### Scenario: Return from a Live action

- **WHEN** the user completes an edge swipe in a view opened from Live Board actions
- **THEN** only the topmost view receives its ordinary Back request, including its usual focus and return destination
- **AND** the editor waits for pending saves and stays open on failure. A confirmation receives Cancel

#### Scenario: Ineligible gesture

- **WHEN** the drag starts away from either edge, moves outward, settles into vertical scrolling or stays diagonal, falls short, reverses below threshold or operates a drag control
- **THEN** no Back action occurs and ordinary interactions remain available

#### Scenario: Primary destinations and protected screens

- **WHEN** there is no dismissible surface or nested destination, or a mandatory prompt blocks interaction
- **THEN** edge Back stays inactive and eligible dashboard swipes can still open Board actions

#### Scenario: Interrupted presentation

- **WHEN** another touch arrives, the pointer is cancelled, system Back takes over, the app loses focus or the target changes
- **THEN** the indicator withdraws without a stale or duplicate action

#### Scenario: Reduced motion

- **WHEN** Reduce Motion is enabled
- **THEN** the indicator still responds directly to the drag without an animated readiness pulse or automatic slide
