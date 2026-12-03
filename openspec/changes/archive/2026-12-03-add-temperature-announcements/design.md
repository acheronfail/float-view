# Design

## Context

The service owns automatic speech scheduling and already receives selected-controller telemetry and active-board BMS snapshots. Native adapters turn bounded speech content into phrases.

## Decisions

- Extend announcement settings with an enable flag and two whole Celsius thresholds. Add defaults at persisted settings deserialization and require all fields in public settings writes.
- Keep the sliders on the existing guarded toggle and autosave path. Convert Celsius for display and accessibility only.
- Select temperatures in the shared service using active-board freshness, and project two optional typed readings to the existing native speech effect. The service converts the value to the selected temperature units independently of speed units. Local adapters render the short phrases.
- Reuse the existing speech slot, repeat interval and voltage priority.

## Migration

The additive stored fields default independently for existing supported data. No storage transition is needed.
