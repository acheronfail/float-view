## 1. Render and sync

- [x] 1.1 Render and document the two opaque PNGs and inspect their previews and dimensions.
- [x] 1.2 Cover separate creative slots, safe replacement and repeat previews with simulated Apple tests.

## 2. Verification

- [x] 2.1 Validate the export, verify the Apple diff scope and run strict spec checks.

## Evidence

- Rendered both images using WebKit with the approved iPhone inputs, inspected previews and validated 38 images. All 36 original JPEGs remained identical.
- Twelve screenshot sync tests passed along with formatting and diff checks.
- The Apple preview identified only two replacements. After authorized application a fresh API read verified both iOS placements and all four screenshot galleries. No review submitted.
