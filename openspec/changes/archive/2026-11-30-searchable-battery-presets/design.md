# Design

## Context

Basic battery setup is shared by the full board editor and the battery-only modal. An explicit preset choice saves the existing atomic patch.

## Goals / Non-Goals

Improve discovery and distinguish pack variants before selection. Keep Advanced and the preset catalog contract out of the change.

## Decisions

Expand the list in the existing form. Browse by manufacturer or filter locally by manufacturer, name, cell, and S/P count. Rows show the model, cell, configuration, and nominal capacity. Keep the custom option below the scrollable results.

## Risks / Trade-offs

An inline list needs bounded height on phones and predictable keyboard focus when it opens or collapses. Filtering and switching to Advanced are local interactions. A preset saves only when a row is explicitly activated.
