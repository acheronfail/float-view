# Spec Delta

## MODIFIED Requirements

### Requirement: Native iOS edge back gesture

On iOS, a deliberate rightward swipe from the left edge SHALL invoke shared Back for nested routes, Live Board actions and their dismissible views. It SHALL preserve save guards and browsing context. Short, reversed, vertical or cancelled gestures SHALL NOT navigate. The viewport SHALL track eligible drags, settle back on cancellation and slide away after a successful Live dismissal or restored parent navigation.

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

- **WHEN** the gesture is short, reversed, cancelled, primarily vertical or starts away from the left edge
- **THEN** no Back action is dispatched

#### Scenario: Primary destination or frontend reconstruction

- **WHEN** neither a nested route nor a dismissible Live action is available, or a new frontend has not published its presentation readiness
- **THEN** the native edge gesture remains disabled without using browser history or stale presentation state

#### Scenario: Interactive feedback and guarded completion

- **WHEN** an eligible edge drag begins and moves
- **THEN** the current viewport follows the finger over a neutral back affordance without reflowing its charts or fixed controls
- **AND** release completes the slide only after restored parent navigation or successful dismissal of a Live action. Cancellation, blocked dismissal, failed navigation and surface dismissal above a nested route settle the moving layer back and remove it

#### Scenario: Interrupted presentation

- **WHEN** the app backgrounds, the document changes, or snapshot capture fails during a gesture
- **THEN** temporary presentation is bounded and cleaned up, without stale callbacks moving a new document or replaying Back

#### Scenario: Reduced motion

- **WHEN** Reduce Motion is enabled
- **THEN** direct finger tracking remains available and automatic settling uses reduced motion
