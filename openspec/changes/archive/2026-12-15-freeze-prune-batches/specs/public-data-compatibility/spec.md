## ADDED Requirements

### Requirement: Supported prune membership upgrade

Marker 103 SHALL preserve all supported product data from markers 100 through 102 while adding durable prune membership. Existing recordings and archive formats SHALL remain unchanged. Older unfinished batches without frozen membership SHALL stop without further pruning.

#### Scenario: Interrupted upgrade

- **WHEN** a supported installation restarts after catalog commit but before marker publication
- **THEN** validation recognizes the exact upgraded catalog and completes marker publication without losing data or authorizing old batch work
