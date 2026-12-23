## MODIFIED Requirements

### Requirement: Bounded Tune review reports

Authenticated `diagnostics.report` SHALL accept the existing timing summary, a single closed `tuneEvent` or a closed unavailable selection reason with a bounded Tune ID for lookup. Successful reports SHALL return Accepted without changing public state. Delivery SHALL be best effort and independent of write eligibility.

#### Scenario: Strict report shape

- **WHEN** the client sends an unknown event, extra field or mixed summary
- **THEN** all backends reject it as invalid_request without retaining the input

#### Scenario: Blocked selection

- **WHEN** a Tune is unavailable before submission
- **THEN** the client can report the lookup ID and closed reason without sending Tune contents or initiating a write
