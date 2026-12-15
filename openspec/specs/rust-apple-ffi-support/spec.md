# Apple Coarse C Boundary Safety

## Purpose

Define memory safety, handle lifetime and result delivery for the Apple C binding.

Original cutover requirements and evidence remain in [archived changes](../../changes/archive/).
Ongoing checks follow the [verification policy](../../../AGENTS.md#verification).
The capability identifier remains stable for historical references.

## Requirements

### Requirement: Coarse Apple C boundary safety

The Apple C binding SHALL validate bounded call-local memory before access and contain panics. It SHALL retain no caller buffer, pointer or Swift object, invoke no callback and report failures with fixed payload-free statuses. Diagnostics SHALL omit pointers and private payloads. Unsafe memory handling SHALL remain confined to the binding.

#### Scenario: Validate caller memory

- **WHEN** a C call receives byte regions and scalar outputs under its documented caller memory obligations
- **THEN** it checks required non-null pointers, nonzero-length regions, scalar alignment, checked address extents, bounds and pairwise disjointness before access
- **AND** a null byte pointer is accepted only where the operation permits a zero-length region; invalid regions fail without constructing a slice or publishing payload bytes

#### Scenario: Apply and copy a service result

- **WHEN** a caller submits a valid command to a live service handle through the closed command envelope at the required ABI version
- **THEN** the binding exposes the exact ABI version, applies the command once and reports the required length of the stored result. A separate copy operation returns the complete bytes with the host-runtime status
- **AND** invalid or insufficient capacity publishes no partial result. Retrying the copy never reapplies the command

#### Scenario: Destroy a service

- **WHEN** the caller destroys or replaces a service handle
- **THEN** subsequent commands and result copies using the old handle fail without affecting the replacement service

#### Scenario: Contain a panic

- **WHEN** a boundary operation panics
- **THEN** no unwind crosses the C ABI and the caller receives the fixed internal-failure status

#### Scenario: Audit retained boundary ownership

- **WHEN** source, symbols and affected ABI/adversarial tests are checked
- **THEN** unsafe operations are explicit and the binding exposes no independent protocol ABI
