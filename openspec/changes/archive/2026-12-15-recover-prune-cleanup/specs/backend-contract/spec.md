## ADDED Requirements

### Requirement: Prune completion and deferred space recovery

Pruning SHALL count a committed ride exactly once even if cleanup is cancelled or fails. A dismissible summary SHALL report the outcome, committed and unchanged counts and measured storage savings when known. The service SHALL record cleanup failures in bounded diagnostics and retain pending cleanup across restarts, independently of later pruning jobs.

#### Scenario: Cancellation during reclamation

- **WHEN** the user cancels after a ride commits
- **THEN** cleanup stops promptly, the committed ride counts as pruned, no later ride is pruned and outstanding cleanup is retried automatically without removing more samples

#### Scenario: Recoverable cleanup problem

- **WHEN** cleanup encounters contention or cannot reduce free pages
- **THEN** later eligible rides continue, the summary indicates deferred cleanup and at most three delayed automatic retries run under an exclusive lease. Exhausted retries leave a truthful incomplete outcome without a blocking alert

#### Scenario: Unsafe persistence problem

- **WHEN** storage is exhausted, corrupt or cannot reliably be read or written
- **THEN** the batch stops and shows actionable guidance with any already committed progress. Retry work cannot advance pruning or repeat a logical prune

#### Scenario: Restart or deletion

- **WHEN** the process exits between a ride commit and catalog publication
- **THEN** recovery reconciles the committed ride before another pruning decision. Cleanup survives job replacement and cannot target a deleted or reimported ride
