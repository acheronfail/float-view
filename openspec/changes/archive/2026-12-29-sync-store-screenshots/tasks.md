## 1. Store synchronization

- [x] 1.1 Implement and document scoped recipes and verify local validation against generated screenshots.
- [x] 1.2 Implement Apple placement sync and test preview, ordering, failures and repeat runs with simulated responses.
- [x] 1.3 Implement Play listing edits and test discard, validation, apply and failures with simulated responses.

## 2. Integration checks

- [x] 2.1 Check recipe invocation, helper regressions, documentation and strict OpenSpec validation.

## Evidence

- Validated all 36 generated JPEGs locally. Checked recipe expansion, paths with spaces and rejection of missing credentials. README formatting passed.
- Passed 8 simulated screenshot tests and 57 Apple and Android helper tests (OpenJDK 21). Checked endpoint shapes against Apple OpenAPI 4.6.1 and Google Android Publisher v3.
- No live credentials, listing edits or review submissions were exercised. First use should preview each target and verify the result after an authorized upload.
