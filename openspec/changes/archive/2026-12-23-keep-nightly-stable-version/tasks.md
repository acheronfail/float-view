# Tasks

## 1. Nightly versions

- [x] 1.1 Use the stable base directly and cover zero and nonzero patch versions in the resolver tests.
- [x] 1.2 Update the release guide and verify its example against the source commit and the distribution script tests.

## Evidence

All 67 tests passed with `node --strip-types --test .github/scripts/*.test.ts`. Resolving `fae1b088630d` locally returned `v1.8.0-nightly.2.gfae1b088630d` for the display version and tag, with marketing version `1.8.0`.
