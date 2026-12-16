# Apple Shared Runtime Integration

## Purpose

Define how iOS and macOS integrate CoreBluetooth, Core Location and the shared Apple binding.

Original cutover requirements and evidence remain in [archived changes](../../changes/archive/).
Ongoing checks follow the [verification policy](../../../AGENTS.md#verification).
The capability identifier remains stable for historical references.

## Requirements

### Requirement: Apple transport integration

The iOS and macOS adapters SHALL use CoreBluetooth for the [shared service’s OS operations](../shared-rust-backend-service/spec.md#requirement-hosts-execute-os-capabilities-only). Swift SHALL associate callbacks with the service lifetime and connection generation that issued the work.

#### Scenario: Prepare an Apple transport

- **WHEN** CoreBluetooth reports the selected VESC transport ready
- **THEN** the shared service begins the runtime generation, executes portable effects and forwards ordered Bluetooth/timer work to Swift

#### Scenario: Receive notification fragments

- **WHEN** CoreBluetooth delivers a value for the active connection
- **THEN** Swift passes the characteristic bytes through the [native notification boundary](../platform-hosts/spec.md#scenario-forward-ble-notifications) without assembling VESC frames

#### Scenario: Reset or reconnect

- **WHEN** transport loss, explicit disconnect, radio/permission loss, timeout, replacement, or reconnect resets the connection
- **THEN** Swift cancels the OS work identified by the service and reports subsequent events against their original generation so stale timers and BLE callbacks cannot affect the replacement connection

### Requirement: Apple service integration

Swift SHALL use the [Apple C binding](../rust-apple-ffi-support/spec.md#requirement-coarse-apple-c-boundary-safety) for the [process-owned service](../shared-rust-backend-service/spec.md#requirement-one-portable-backend-service-per-process).

#### Scenario: Execute an ordered result

- **WHEN** Swift receives the complete result of a service command
- **THEN** it executes the returned OS effects in order and reports their outcomes for the same service lifetime

#### Scenario: Acquire a location

- **WHEN** Core Location supplies an authorized observation for an attached session
- **THEN** Swift forwards the observation for [capture eligibility](../shared-rust-backend-service/spec.md#requirement-shared-portable-lifecycle-policy) and [commit before publication](../unified-rust-runtime/spec.md#requirement-commit-telemetry-before-publication)

### Requirement: Apple retains only the coarse binding

Apple production and package inputs SHALL select a single C binding for the [shared backend](../shared-rust-backend-service/spec.md#requirement-existing-hosts-preserve-complete-portable-ownership).

#### Scenario: Audit selected Apple packages

- **WHEN** source, dependencies, headers, linked archives or exported symbols are checked
- **THEN** the build uses no per-protocol FFI crates, modules, build or link steps, generic support crate, generated native artifact or Swift fallback import
