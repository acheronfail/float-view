# Android Shared Runtime Integration

## Purpose

Define how Kotlin integrates the shared Rust service and how Gradle packages its JNI library.

Original cutover requirements and evidence remain in [archived changes](../../changes/archive/).
Ongoing checks follow the [verification policy](../../../AGENTS.md#verification).
The capability identifier remains stable for historical references.

## Requirements

### Requirement: Android service integration

Kotlin SHALL use the [Android JNI binding](../rust-android-jni-support/spec.md#requirement-coarse-android-runtime-jni-safety) for the [process-owned service](../shared-rust-backend-service/spec.md#requirement-one-portable-backend-service-per-process) and implement the [native OS operations](../shared-rust-backend-service/spec.md#requirement-hosts-execute-os-capabilities-only).

#### Scenario: Execute an ordered result

- **WHEN** Kotlin submits a platform fact through JNI
- **THEN** it checks the status and result length, copies the complete result and executes the returned OS effects in order for the reported service lifetime

#### Scenario: Inspect production and build inputs

- **WHEN** Kotlin/Rust, Gradle, root recipes, symbols and packaged libraries are audited
- **THEN** the [shared service](../shared-rust-backend-service/spec.md#requirement-existing-hosts-preserve-complete-portable-ownership) is selected without a separate support crate, fallback import, bridge catalog or helper, or any protocol-specific JNI adapter, crate, Gradle task, property, source set or generated artifact

### Requirement: Android packages one coarse runtime library

Android Debug and Release builds SHALL source-build and package exactly one unified runtime JNI library for each supported ABI, and JVM tests SHALL load exactly one host runtime library through the same closed build definition.

#### Scenario: Build clean Android packages

- **WHEN** clean host-test and four-ABI Debug/Release packaging runs
- **THEN** each expected output contains the runtime library with the required architecture/symbols and contains no protocol-specific Rust library
