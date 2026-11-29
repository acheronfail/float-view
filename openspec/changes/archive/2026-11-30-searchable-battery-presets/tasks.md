# Tasks

## 1. Picker

- [x] 1.1 Implement grouped browsing, local search, row details, and the custom option in Basic.
- [x] 1.2 Verify filtering and dismissal preserve saved values and explicit activation saves once.

## 2. Verification

- [x] 2.1 Run frontend checks, build, and focused browser scenarios.
- [x] 2.2 Capture and inspect mobile screenshots of browsing, search, and no matches.

Frontend type checking, lint, build, the focused preset unit test, and the picker browser test passed. The picker test covered Chromium and WebKit. The broader battery display test passed in Chromium. WebKit reproduced the previously observed timeout opening the battery dialog before reaching picker interactions.
