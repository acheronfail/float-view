## MODIFIED Requirements

### Requirement: Rust VESC request scheduler behavior

The repository SHALL provide a safe, bounded Rust component for the complete connection-wide VESC request scheduling state machine. The component SHALL preserve priority and FIFO arbitration, one outstanding request except for the pair allowed by vesc-bms-telemetry, one-way completion, typed response attribution, queue limits, generations, cancellation, explicit deadline expiry, deferred pumping, stable outcomes, and ordered host effects without depending on host execution.

#### Scenario: Arbitrate bounded work

- **WHEN** requests of every priority and equal-priority sequence are enqueued around one in-flight request
- **THEN** the component SHALL preserve the non-preemptive in-flight request, select eligible queued work by highest priority then FIFO order, and reject only work beyond the exact bounded queue capacity

#### Scenario: Attribute a response exactly

- **WHEN** a response, route, Refloat command, or typed operation context does not match the current request and generation
- **THEN** the component SHALL leave that request in flight and SHALL NOT complete or advance unrelated work

#### Scenario: Replace a connection generation

- **WHEN** a new generation begins with queued or in-flight work and stale responses or deadlines arrive afterward
- **THEN** the component SHALL cancel the old work exactly once, reject old-generation enqueue attempts, and prevent stale events from affecting new-generation work

#### Scenario: Complete one-way and response work in order

- **WHEN** one-way, response-bearing, cancelled, timed-out, queue-full, and deferred requests transition
- **THEN** the scheduler arms a deadline before writing. A one-way write cancels its deadline and completes as `Sent`. For an in-flight request the scheduler cancels its deadline before reporting a matched response or cancellation. Expiry completes the matching request as `TimedOut`
- **AND** the scheduler completes each request before dispatching incompatible work. Deferred dispatch waits for resume
- **AND** a full queue produces a `QueueFull` diagnostic followed by the corresponding completion without dispatching the rejected request

#### Scenario: Remain total at adversarial bounds

- **WHEN** payload, queue, route, timing, sequence, generation, and operation values reach valid boundaries or malformed values exceed them
- **THEN** the component SHALL remain bounded and deterministic, allow only the generation, request sequence and deadline nonce counters to wrap, and reject invalid facts without panicking or partially mutating accepted state

#### Scenario: Independent scan and observation

- **WHEN** an auxiliary CAN scan and one permitted observation are outstanding
- **THEN** either reply, timeout or selective cancellation retires only the matching request and leaves the other deadline intact
- **AND** a generation change cancels both and stale events cannot advance replacement work
