# Tasks

## 1. Pan previews

- [x] 1.1 Schedule bounded preview reads with padding and coverage checks. Test compact time and session edges.
- [x] 1.2 Paint useful results during a drag and protect cancellation and release. Verify both timeline and two-contact pans in browser tests.

## 2. Integration

- [x] 2.1 Check the frontend types, lint, formatting, production build and affected chart browser tests.

## Verification

- 41 focused frontend tests passed. Svelte checks, conformance TypeScript checks, targeted lint and formatting, and the production build passed.
- 32 Chromium and WebKit tests passed across session chart touch, mouse, ranges, visibility, energy, recording breaks, tooltips and events. The timeline test found both spikes before release, reused padded data between reads, restored the original range on cancellation and retained the plot while the final response was delayed.
