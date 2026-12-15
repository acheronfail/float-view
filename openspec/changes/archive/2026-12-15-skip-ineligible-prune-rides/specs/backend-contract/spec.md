## ADDED Requirements

### Requirement: Batch pruning eligibility and savings

A completed batch preview SHALL report the number reviewed in `completedSessions` and the number that would lose samples in `eligibleSessions`. The difference SHALL count skipped rides. The UI SHALL show eligible and skipped counts and estimated recoverable space, identifying unavailable estimates. Confirmation SHALL apply only to eligible rides still present.

#### Scenario: Mixed retained resolutions

- **WHEN** a batch includes rides already at the target, at a coarser resolution, at a resolution that does not divide the target or with no removable samples
- **THEN** those rides contribute zero savings, retain their history and do not prevent eligible rides from being pruned at the requested resolution

#### Scenario: No eligible rides

- **WHEN** the preview has no eligible rides, including an empty batch
- **THEN** the dialog explains that nothing can be pruned, disables confirmation and permits a new preview after changing the target

#### Scenario: Unreadable history

- **WHEN** reading a batch member fails
- **THEN** the failure remains visible and the ride is not counted as a resolution skip
