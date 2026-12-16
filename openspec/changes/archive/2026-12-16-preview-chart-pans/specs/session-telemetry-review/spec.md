# Spec Delta

## ADDED Requirements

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
