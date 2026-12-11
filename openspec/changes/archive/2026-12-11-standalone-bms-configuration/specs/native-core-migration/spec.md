# Native core migration delta

## MODIFIED Requirements

### Requirement: Rust connection application coordinator behavior

The repository SHALL provide one safe bounded Rust component for the connection-generation application spine. The component SHALL directly compose Rust controller discovery, request scheduling, Refloat telemetry, and VESC BMS telemetry to own start/reset, request attribution, discovery sequencing, readiness activation, child lifecycle, and ordered runtime effects.

#### Scenario: Begin one atomic connection generation

- **WHEN** valid connection settings, route preferences, continuity facts, and current time begin a new generation
- **THEN** the coordinator SHALL cancel and reset prior work, advance coordinator and scheduler generations, start exact direct firmware identification, and publish ordered deadline/write work without retaining a host reference

#### Scenario: Discover and prepare one controller

- **WHEN** current scheduler-attributed direct, preferred, hinted, enumerated, Refloat INFO, and dynamic-layout responses establish one supported controller
- **THEN** the coordinator SHALL preserve UUID-first continuity and explicit-selection policy, remember or clear routing hints in source-equivalent order, and enter awaiting activation with the exact selected route, identity, compatibility profile, and classified inventory

#### Scenario: Activate application services only after confirmation

- **WHEN** the current awaiting-activation generation receives host confirmation with valid monotonic/session facts
- **THEN** the coordinator SHALL start route-correct Refloat telemetry and attached BMS discovery, publish ready after their initial ordered effects, and reject stale or repeated activation without starting duplicate work

#### Scenario: Preserve standalone BMS isolation

- **WHEN** the direct transport identity is an exact supported standalone BMS
- **THEN** the coordinator SHALL enter ready and start direct BMS polling. Controller selection, Refloat, ride session, location, and board mutation work SHALL remain excluded. BMS configuration traffic SHALL require an explicit configuration action under the [standalone capability](../vesc-bms-configuration/spec.md).

#### Scenario: Attribute every scheduler result once

- **WHEN** writes receive responses, are sent, time out, encounter queue capacity, are cancelled, or belong to an old generation
- **THEN** the coordinator SHALL route each exact completion to only its owning discovery or child-service transition before pumping later work and SHALL not double-count failure or publish stale data

#### Scenario: Route every child timer exactly

- **WHEN** a current Refloat layout/poll or BMS poll timer fires
- **THEN** the coordinator SHALL deliver it only to the exact current child generation and route, enqueue resulting facts through the owned scheduler, and ignore stale, repeated, mismatched, or cancelled timers

#### Scenario: Reset all connection-scoped state

- **WHEN** the connection resets before, during, or after discovery/readiness/telemetry
- **THEN** scheduler requests, deadlines, child timers, layouts, observations, failures, selections, candidates, and public state SHALL clear in deterministic order and all prior-generation events SHALL become inert

#### Scenario: Remain total at public bounds

- **WHEN** payloads, CAN inventories, scheduler queues, timestamps, timers, counters, generations, nested effects, and decoded collections reach valid limits or invalid input exceeds them
- **THEN** the coordinator SHALL remain bounded and deterministic, reject invalid input without partial mutation, and wrap only explicitly source-equivalent counters
