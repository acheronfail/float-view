# Design

## Context

The live board already publishes actions through the shared app header and uses a native dialog for the full-screen menu. Fault and location presentation derive from the live snapshot.

## Goals / Non-Goals

Keep common actions visible in predictable groups and distinguish active warnings from history. Retain server-side authority, native confirmation gates and session policy.

## Decisions

- Keep the modal and shared activation helpers. Use named cards with no visible section headings and pair dashboard shortcuts and connection actions. Place Back to app beside Done.
- Keep lights, remote tilt, the Refloat package action, Tunes and Refloat configuration directly in the menu. Use the shared line icons, including an upright variant of Remote tilt for flywheel. Apply the same unbacked treatment to settings category navigation.
- Keep finalization on the paused ride and session surfaces. Use the existing disconnect request in the live menu.
- Derive warning styling from current or latched fault state. Keep history discoverable with neutral styling when only old events remain.

## Risks / Trade-offs

- Conditional actions can change while the menu is open. Keep semantic groups stable and retain the existing focus, pointer cancellation and readiness behavior.
- Small viewports may need to scroll. Keep close and navigation controls available above the scroll region.
