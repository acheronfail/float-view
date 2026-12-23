## MODIFIED Requirements

### Requirement: Process-owned detailed polling survives frontend disposal

Detailed realtime polling, the one-second compact due time, normalization, and durable commits SHALL remain in the shared service when the WebView is absent or recreated. The shared owner SHALL follow vesc-bms-telemetry scheduling with no separate telemetry queue. Background and reconnect behavior SHALL follow the existing platform lifecycle rules and prevent stale responses or a replacement controller from contributing detailed samples or events to an active session.

#### Scenario: WebView replacement

- **WHEN** the frontend disappears while native detailed telemetry continues
- **THEN** accepted samples remain durably ordered and a replacement frontend recovers the latest committed sample

#### Scenario: Controller changes

- **WHEN** reconnect validation reports a replacement controller
- **THEN** detailed polling stops, the old session ends, route-scoped compact state is cleared, and no replacement-controller fields or events are appended to the old session
