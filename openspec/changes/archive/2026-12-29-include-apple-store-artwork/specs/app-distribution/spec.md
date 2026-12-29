## ADDED Requirements

### Requirement: Apple header and search artwork

Generated store exports SHALL include separate iOS product page header and search results images using the exported dashboard and ride charts. The screenshot workflow SHALL preview and verify these independently, preserve unrelated placements and skip matching images. An export without artwork SHALL leave both slots unchanged.

#### Scenario: Both placements share a display profile

- **WHEN** one image differs and the other matches
- **THEN** only the changed placement is replaced on explicit application without reordering screenshots

#### Scenario: Incomplete or incompatible input

- **WHEN** artwork is incomplete, fails validation or targets a video
- **THEN** stop before replacing any placement
