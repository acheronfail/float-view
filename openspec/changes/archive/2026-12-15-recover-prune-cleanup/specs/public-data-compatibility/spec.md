## ADDED Requirements

### Requirement: Supported prune cleanup upgrade

Marker 104 SHALL add durable pruning outcomes and deferred cleanup while preserving supported product data, marker 103 frozen membership, ride files and portable archives.

#### Scenario: Upgrade interrupted during publication

- **WHEN** a supported catalog has committed the upgrade but the old marker remains
- **THEN** restart validates the committed schema and publishes the new marker without discarding confirmed membership or replaying pruning
