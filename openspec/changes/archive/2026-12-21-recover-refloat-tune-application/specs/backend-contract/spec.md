## ADDED Requirements

### Requirement: Bounded Tune review reports

Authenticated `diagnostics.report` SHALL accept either the existing timing summary or a single `tuneEvent` from the closed contract vocabulary. Successful reports SHALL return Accepted without changing public state. Delivery SHALL be best effort and independent of write eligibility.

#### Scenario: Strict report shape

- **WHEN** the client sends an unknown event, extra field or mixed summary
- **THEN** all backends reject it as invalid_request without retaining the input
