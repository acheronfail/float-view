# Design

## Context

Plot gestures and the timeline share a frame-coalesced preview. The retained overview can be absent for lazy groups, and its readings can fall outside the old vertical scale.

## Goals / Non-Goals

Keep the frame path cheap and support a sustained search. Leave committed range callbacks, exact range refinement and map filtering alone.

## Decisions

- Throttle work for nearby groups while movement continues. A trailing debounce alone would starve long drags. Pad in compact time to anticipate movement across pauses, then use existing bounded series and energy reads.
- Keep provisional results separate from committed ones. Reuse the reduced overview for immediate context where available and retain useful preview geometry through release.

## Risks / Trade-offs

- Fast movement can outrun reads. Limit outstanding work, sample the latest position and ignore obsolete responses.
- A failed speculative read must leave the previous chart usable. Let the normal settled load handle errors.
