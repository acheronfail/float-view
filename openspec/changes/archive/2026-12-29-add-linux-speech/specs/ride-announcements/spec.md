## ADDED Requirements

### Requirement: Linux offline speech

The Linux host SHALL use available local offline English speech for both previews and automatic announcements, with the shared wording, volume, single-slot admission and deadline. It SHALL keep the speech dependency optional, limit cancellation to Float View speech, and never put readings in command arguments or default logs.

#### Scenario: Missing speech provider

- **WHEN** no supported offline voice or speech service is available
- **THEN** the host reports speech unavailable without blocking Bluetooth, recording or notifications
- **AND** a later activation or explicit refresh can restore speech without restarting Float View

#### Scenario: Desktop speech interruption

- **WHEN** an announcement is cancelled, times out or the host exits
- **THEN** the host stops its own outstanding speech without replay or cancelling another application's speech
- **AND** late events cannot complete a later announcement

#### Scenario: Desktop audio mixing

- **WHEN** other audio is playing and the speech service offers no per-utterance lowering control
- **THEN** Float View uses desktop mixing policy and leaves system and other stream volumes unchanged
