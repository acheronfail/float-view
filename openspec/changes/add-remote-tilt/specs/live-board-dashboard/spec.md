## ADDED Requirements

### Requirement: Momentary Remote tilt surface

The Live Refloat menu SHALL expose Remote tilt for capability-supported boards across all Live views. Opening it SHALL send no input. The control SHALL start centered and display the board-reported tilt angle when available. Release, cancellation, loss of availability, close and lifecycle interruption SHALL center the control and end the gesture. The view SHALL show actionable availability when an eligible board is temporarily blocked.

#### Scenario: Hold and release

- **WHEN** the rider begins a fresh primary gesture, drags from its origin and then releases
- **THEN** the control follows displacement, springs to center and requests neutral without waiting for the next periodic update

#### Scenario: Default slider direction

- **WHEN** Remote tilt opens with its default direction
- **THEN** moving up lowers the nose and moving down raises it

#### Scenario: Touch drag anywhere on the rail

- **WHEN** a touch gesture starts anywhere within the slider rail
- **THEN** it controls the slider without scrolling the panel, even if the panel can otherwise scroll

#### Scenario: Reverse slider direction

- **WHEN** the user enables Reverse slider direction
- **THEN** the labels and gesture mapping swap, any active gesture ends, and changing the option supplies no new tilt input

#### Scenario: Restore the saved slider direction

- **WHEN** the user returns to Remote tilt after recreating the frontend or restarting the app
- **THEN** the panel uses the saved app-wide slider direction and opens centered

#### Scenario: Stock UART arbitration

- **WHEN** the rider opens Remote tilt on a compatible board
- **THEN** the panel explains that phone input shares the board's UART remote input

#### Scenario: Prepare Refloat settings in the app

- **WHEN** the connected board needs Refloat setup
- **THEN** the panel overlays the setup action on the disabled rail and offers to prepare the settings in the in-app editor for review before writing
