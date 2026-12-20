## ADDED Requirements

### Requirement: Session actions overlay

Individual session review SHALL present Session actions in a full-screen overlay with grouped cards, icons and switches consistent with Board actions. It SHALL contain focus and support primary pointer, keyboard and assistive activation, Done and Back dismissal.

#### Scenario: Adjust display

- **WHEN** the rider opens Session actions and changes smoothing, ride time, marker visibility or either footpad overlay
- **THEN** the overlay remains open with updated switches and dismissal returns to the same review

#### Scenario: Manage a ride

- **WHEN** the rider opens Session actions
- **THEN** both export formats, prune and delete remain available subject to their eligibility, with a shared explanation during active rides or busy operations
- **AND** eligible active and paused rides retain End ride with confirmation
