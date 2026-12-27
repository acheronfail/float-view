# Tasks

## 1. Protected signing

- [x] 1.1 Share the Mac and isolate signing failures. Check selection, verified outputs, artifact recovery and release independence with workflow tests and update the release guide.

## 2. Linux delivery

- [x] 2.1 Replace altool with authenticated Build Upload API requests. Test JWT generation, both package formats, multipart ranges, completion and failure paths against Apple's schema.
- [x] 2.2 Check source, digest and per-platform retry evidence with synthetic runs. Update Apple delivery and recovery instructions.

## 3. Integration

- [x] 3.1 Run release tooling, workflow and strict spec checks and verify the release preview against RC5.

## Verification

- All 69 Node and 109 Python release tests passed with Node 24 and JDK 21.
- Both package formats passed request validation against Apple's published
  OpenAPI schema. RC5 packages passed native verification and receipt digest checks.
- The expanded workflow passed actionlint 1.7.7 with its unsupported queue and
  Xcode label diagnostics excluded. Strict change and distribution spec checks
  passed. Release preview selected v1.10.1 and the five RC app changes.

## Workflow follow-up

- Observe the requested stable release through GitHub publication, Apple processing and Play internal delivery. Report any remaining live checkpoint.
