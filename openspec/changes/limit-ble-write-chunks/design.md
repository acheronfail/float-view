# Design

## Context

A 278-byte command-95 payload becomes a 284-byte VESC frame. A trace showed a disconnect after the first 244-byte submission, before any completion or second chunk. Later reads returned the prior settings. This does not establish the peer's exact limit.

## Goals / Non-Goals

Use one outbound rule for every host and packet. Preserve inbound negotiation, single-flight flow control, atomic queue admission and all acknowledgement and readback requirements.

## Decisions

- Apply the conservative payload size in the shared transport when selecting the profile. VESC Tool also segments at 20 bytes. Retain Float View’s existing write mode preference. A Tune-only rule would require identifying commands in the byte transport.
- Keep OS-reported capacities intact. Log only bounded mode and progress codes alongside existing byte counts. A scheduled request is distinct from a completed transmission.
- After a lost connection, discard write authority and allow a fresh read after reconnect. Require a new explicit review for any further write.

## Risks / Trade-offs

More chunks consume queue slots and time. Check large frames, delayed completions and interrupted writes in software. Verify actual radio timing and recovery on affected hardware. No automatic fallback or replay.
