## ADDED Requirements

### Requirement: Observed Tune filter

The shared service SHALL support `identity: "current"` on `refloat.tune.list`. It SHALL page compatible summaries with matching IDs and a connection and read identifier from existing eligible startup or admitted values. Matching requires exact typed equality across all portable fields. This lookup SHALL NOT send board requests, disclose current values or grant editor or write authority.

#### Scenario: Deferred startup

- **WHEN** an audited read-only layout supplies complete current values
- **THEN** the service compares saved Tunes using family compatibility without admitting a schema or requiring an active ride

#### Scenario: Lost observation

- **WHEN** no eligible observation exists or the connection or read changes between pages
- **THEN** clients cannot report a match or Custom from incomplete or mixed observations
