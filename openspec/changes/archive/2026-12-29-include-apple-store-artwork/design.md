# Design

## Context

Apple uses one image per creative placement, separate from ordered screenshot galleries. Both placements share a profile.

## Goals / Non-Goals

Refresh both existing iOS images without touching other surfaces or submitting for review.

## Decisions

Render the established two-screen design in WebKit from the final iPhone JPEGs and project icon, with separate Apple dimensions. Use ImageMagick already used in validation for opaque PNG encoding. Key each slot by placement type and profile. Prepare images before detach, preserve library originals, verify by readback. Older exports without artwork leave it untouched.

## Risks / Trade-offs

Apple replaces a single placement by deletion and recreation. Recheck identities, stop on errors and preview before retries. Never replace a video implicitly.
