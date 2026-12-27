# Design

## Context

Session metadata already supplies bounded break intervals with original endpoints and reasons. The chart projects them onto a shared axis.

## Goals / Non-Goals

Preserve the full elapsed viewport and every recorded segment. Leave recording policy and saved reasons untouched.

## Decisions

Use the same recording boundaries for forward and inverse time projection, map filtering and separator labels. Apply the strict 60-second threshold to complete recorded breaks before viewport clipping. Applying it to adjacent samples would misclassify ordinary telemetry gaps. Automatic zoom would hide the earlier readings.

## Risks / Trade-offs

A separator near the edge can be hard to identify. Show the label and duration above the plots and keep original endpoints in each plot’s accessible description. Keep the legend bounded on rides with many breaks.
