## MODIFIED Requirements

### Requirement: Structured frontend error ingestion

`diagnostics.uiError` SHALL accept a closed category and feature, optional numeric source positions and optional UTF-8 message (2,048 bytes) and stack (8,192 bytes), returning `Accepted`. Other fields, objects and oversize details SHALL be rejected. Ingestion SHALL retain ten reports per minute per client, bounded aggregate admission and no error-reporting recursion.

#### Scenario: Error contains user content

- **WHEN** a frontend exception or rejected promise includes a message and stack
- **THEN** the client submits bounded text with sensitive values masked under the support diagnostic privacy rules, preserving application URLs, frames and source positions where available
- **AND** the backend enforces bounds and privacy even on direct submissions

#### Scenario: Reporting itself fails

- **WHEN** diagnostic ingestion is unavailable, rate limited or disconnected
- **THEN** the frontend handles that failure without another diagnostic submission and continues normal recovery

### Requirement: Central backend request failure capture

Every failed authenticated control request SHALL trigger a bounded incident
with a closed operation name, stable error code and service message. This
includes handled invalid-request, invalid-state, permission, not-found and
conflict responses.
Unknown method names SHALL be represented as unknown. Diagnostic requests SHALL
be excluded to prevent recursion. Session HTTP failures SHALL use fixed route
categories. Request parameters and response bodies SHALL be excluded.

#### Scenario: Handled tune failure

- **WHEN** applying a saved tune returns an error that the frontend handles
- **THEN** its operation, stable failure code and message enter the failure event without request parameters

#### Scenario: Missing backend response

- **WHEN** a control request times out or loses its connection
- **THEN** the frontend queues a closed category with available error details within ten pending/ten-per-minute limits, retries on ordinary requests or reconnect, and never reports diagnostic failures recursively

#### Scenario: Failure after incident completion

- **WHEN** another backend request fails within the sixty-second coalescing interval after the follow-up window
- **THEN** its bounded failure record remains exportable in the coalesced incident without extending the follow-up window
