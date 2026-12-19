# Tasks

## 1. Release evidence and profiles

- [x] 1.1 Pin v1.3.2, compare both tags with audited sources and check the regenerated fixture manifest and release corpus.
- [x] 1.2 Register both releases in shared compatibility and schema catalogues. Test exact admission, configuration limits and verified readback in Rust.

## 2. Integration

- [x] 2.1 Extend simulator and release scenarios for both versions and document the commands. Check direct and CAN fixture coverage and TypeScript.
- [x] 2.2 Run direct service checks for both releases including guarded Remote tilt, plus affected Rust consumer checks, formatting and strict spec validation.

## Verification

- Compared v1.2.4 (`e718566`) and v1.3.2 (`a2bda2d`) with their audited predecessors. The release corpus check passed for 60 tags and 38 schemas. VESC Tool 6.06 and 7.00 each reproduced all 15 manifest entries, compressed schemas and value vectors from the tagged sources.
- 348 Rust tests passed across compatibility, telemetry, configuration, connection and mutation coordinators and product store. Rust formatting and warnings-denied Clippy passed.
- Both releases passed saved and guest service scenarios on simulated direct and Express CAN routes. The direct 1.3.1 beta2, beta3 and stable scenarios also passed. The 21 Remote tilt and cross-patch Tune tests, 206 fixture and mock tests, and 56 frontend tests passed.
- Frontend and conformance type checks, focused formatting, mock lint and strict spec validation passed. These checks cover existing firmware interfaces in software. No physical controller was used.
