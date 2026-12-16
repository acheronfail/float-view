## 1. History reads

- [x] 1.1 Reuse integrity checks for unchanged files and test invalidation.
- [x] 1.2 Compute bounded energy series with reusable cumulative values, reset and gap coverage.
- [x] 1.3 Make cancellation during JSON serialization release the read slot and test the writer.

## 2. Shared request and review

- [x] 2.1 Update the server, client, mock and canonical scenarios and remove frontend paging.
- [x] 2.2 Check Rust, frontend, browser, mock, direct and shared native integration.
- [x] 2.3 Measure initial and repeated windows on the phone and compare totals with the archive.

## Verification

- The iOS Debug build retrieved one initial Energy window in 274 ms and reached its first animation frame in 296 ms on a five-hour recording. Across 30 zoom, pan and reset actions, the median was 64.5 ms and one frame took 104 ms. All repeat queries finished within 71 ms.
- The same run passed 287 interaction checks, including totals against the original recording, resets, pauses, rapid reversals, cancellation and subsequent uncached reads. Detailed reports are local.
- Frontend build, type checks, lint, 736 unit tests and 44 Chromium and WebKit checks passed. Mock and direct conformance passed. The shared service, transport, history and native Apple FFI and Android JNI tests cover the common path. No host ABI changed.
