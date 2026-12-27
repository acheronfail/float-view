# Spec Delta

## ADDED Requirements

### Requirement: Apple releases finish without another Mac after signing

A full tagged release SHALL request at most two hosted Macs per attempt, one for direct downloads and one for protected store signing. Each signed package SHALL pass native verification before handoff. Protected Linux delivery SHALL verify the exact package and record against signing evidence for the same run, source, build, platform and attempt before submission. A platform failure SHALL NOT prevent delivery of a verified peer.

#### Scenario: Both packages are ready

- **WHEN** both Apple store packages pass native verification
- **THEN** delivery and processing checks proceed without acquiring a Mac or exposing upload credentials to signing

#### Scenario: Only one platform signs successfully

- **WHEN** one signing step fails after the other package is retained
- **THEN** the verified package remains eligible for delivery and the failure remains visible
- **AND** recovery preserves the original verified binary and its delivery history

#### Scenario: Package or evidence mismatch

- **WHEN** the package or its record differs from the protected signing output
- **THEN** delivery fails before sending that package to Apple
