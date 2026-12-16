## 1. Visible windows

- [x] 1.1 Schedule complete visible chart groups first and bound offscreen rendering.
- [x] 1.2 Optimize ordinary reads and test exact results, invalidation, limits and cancellation.

## 2. Verification

- [x] 2.1 Check affected Rust crates, frontend, browser scenarios and specs.
- [x] 2.2 Measure opening, panning, zooming and cache hits on the long ride and check interaction edge cases on the phone.

## Verification evidence

- Rust formatting, Clippy, affected crate and native integration tests passed. Compared cached and streamed reductions across gaps, policies, partial snapshots and writes. Exercised count and byte limits, cancellation and eviction.
- Frontend checks, production build, 737 unit tests, 44 Chromium and WebKit cases, conformance type checks and direct and mock conformance passed.
- On one long recording in the iOS debug app, the first chart took 277, 280 and 278 ms from selection after separate launches. With the route visible, 96 new windows across 16 plots took 14–35 ms from simulated touch release to the first animation frame with updated series for the active group. The median was 32 ms. Returning to a prior range or resetting took 14–40 ms. Separate keyboard navigation had a 44 ms median and a 77 ms maximum across 24 actions. Web Inspector measured the active group on one phone. Adjacent groups may still be loading at that frame.
- Checked both screenshot ranges, rapid reversals, cancellation, scrolling and revisits, narrow windows, pauses, gaps, spikes, inspection, smoothing and energy resets. Compared settled current, speed and voltage ranges against SQLite across 44 windows. The recording and detailed measurements stay local.
