## 1. Session Energy

- [x] 1.1 Accumulate independent counter increases and test reset, gap, paging and filtering behavior.
- [x] 1.2 Mark visible resets and explain the totals in the Energy chart with browser coverage.

## 2. Verification

- [x] 2.1 Check the frontend, affected browsers and the long recording on iPhone against independently calculated totals.

## Evidence

- The frontend build, type checks, changed-file formatting and lint passed. All 735 frontend tests passed.
- The 44 affected Chromium and WebKit cases passed after correcting the elevation test to use the actual pointer pixel and rerunning the tooltip and Energy tests.
- The installed iOS build passed 22 scripted Energy checks against a long ride. Both resets and final totals matched the archive at display precision, including after zoom and reset. Device reports remain local.
