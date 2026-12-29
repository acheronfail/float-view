# Design

## Context

Linux already runs a single OS effect loop and the shared service. The XDG Location portal mediates GeoClue and can deny access independently of the service being installed. It only resolves a request when a session starts.

## Goals / Non-Goals

Keep consent and provider handling native in both Linux modes. Reuse the existing contract, shared recording and calibration eligibility, route storage, export rules and D-Bus dependency. Leave radio behavior, system preferences and other platforms unchanged.

## Decisions

- Check provider availability and an inactive portal session without starting a stream. Merge location observations with the latest Bluetooth state. A disabled desktop switch has no portable settings link.
- Use a bounded worker with one private session bus connection per operation. Correlate signals to the portal owner, request and session. Keep permission decisions in memory for this process. An explicit permission check starts the portal only to resolve access, discards any samples and closes. Reauthorize each real stream through the portal.
- Use capture IDs and cancel on replacement, stop and shutdown. Keep session timestamps, validate fields and discard stale updates. Deliver speed with unknown uncertainty where the provider cannot measure it. Never log fixes.
- Use the portal's unparented window identifier for the display-independent Rust host. Desktop prompts may appear separately from the main window.

The tested GeoClue client can suppress a stationary initial fix if a distance threshold is applied before the first update. Request street accuracy for route recording and filter movement locally after the first fix. Calibration requests exact accuracy and bypasses the movement filter. The provider supplies no measured speed uncertainty, so shared calibration rejects these samples.

## Risks / Trade-offs

Portal support and consent agents vary. Treat missing services, access refusal and loss of the session as recoverable without a Bluetooth failure. Limit waits and queued work. A process restart must not assume permanent authorization. The portal does not guarantee GPS quality or speed uncertainty.
