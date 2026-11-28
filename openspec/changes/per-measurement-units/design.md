# Design

## Context

A single setting currently drives unit conversions in Svelte, speech generation, and native ride summaries. Stored telemetry and widget ranges have canonical units.

## Decisions

- The current settings contract uses a complete `unitPreferences` object. Each UI selector sends a revision-checked replacement composed from the authoritative choices.
- The product store accepts the previous global value in supported stored settings and backups. It expands the value to four choices for presentation and writes the current shape on settings updates. This is a compatible read extension under the existing storage and archive markers.
- The display layer converts live measurements and dashboard ranges by measurement type. Session charts convert labels and values at render time with canonical series and geometry. Short ride distance and elevation both use metres or feet with their respective preferences.
- Speech generation uses speed. The native ride-summary projection carries separate distance and temperature choices.

## Risks / Trade-offs

- Mixed units can expose missed consumers. Exercise mixed selections in browser, store, and service checks, including native ride presentation.
- Settings can change while a request is pending. Use existing revision checks and disable the selectors during their own update.
