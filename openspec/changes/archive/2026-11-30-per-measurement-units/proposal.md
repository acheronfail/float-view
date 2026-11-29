# Proposal

## Why

Riders need to choose familiar units for each measurement independently. For example, speed in mph can be useful alongside elevation in metres and temperatures in Celsius.

## What Changes

- Add a Units category to Settings with Metric and Imperial selectors for speed, distance, elevation, and temperature.
- Apply each choice to the corresponding measurements in live and recorded rides, board history, BMS readings, spoken speed alerts, and native ride summaries.
- **BREAKING** Replace the single public settings field with a complete set of unit preferences. Carry the previous preference forward from supported local data and backups.

## Capabilities

### Modified Capabilities

- `app-navigation` covers the Units destination under Settings.
- `app-appearance` covers selection and consistent measurement presentation.
- `backend-contract` covers the settings shape and persistence.

## Impact

The shared settings store, mock, public contract, frontend charts, and native ride presentation will change. Telemetry, firmware editing, and exported ride measurement formats are outside scope.
