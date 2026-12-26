## ADDED Requirements

### Requirement: Normal Live View Current Tune slot

Each normal Live View slot SHALL offer Current Tune with the same label as the Tunes action and no additional board requests. Existing layouts and defaults SHALL remain unchanged.

#### Scenario: Open Tunes

- **WHEN** the rider taps or keyboard-activates a configured Current Tune slot while Tunes is available
- **THEN** the Tune library opens and closing it returns to normal Live View

#### Scenario: Configure or preview

- **WHEN** the rider holds the slot or uses its configuration shortcut
- **THEN** the picker opens even if Tunes is unavailable
- **AND** offline previews and unavailable slots cannot open Tunes
