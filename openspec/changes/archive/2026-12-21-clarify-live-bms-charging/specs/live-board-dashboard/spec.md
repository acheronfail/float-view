## MODIFIED Requirements

### Requirement: Shared charging indication

Live, Custom and Detailed SHALL share charging evidence. Charging requires a ready board and either the Refloat charging flag or an attached BMS reporting `CHARGING` or `CHARGING | BAL` in a fresh snapshot. Current alone SHALL NOT imply charging. Detailed view SHALL show the combined state as Charging and the raw firmware flag separately as Refloat charging.

#### Scenario: Only the BMS reports charging

- **WHEN** Refloat reports no charging and the attached BMS reports `CHARGING` in a fresh snapshot
- **THEN** the header and battery widgets indicate charging in the absence of balancing or alerts even at zero measured current
- **AND** Detailed view shows Charging as active and Refloat charging as inactive

#### Scenario: BMS freshness changes

- **WHEN** the BMS snapshot reaches five seconds old, has an invalid or future timestamp, or the BMS is no longer attached
- **THEN** it no longer contributes to charging, even when no new snapshot arrives
- **AND** a ready board can still indicate charging through Refloat

#### Scenario: Retained sample during reconnection

- **WHEN** the connection leaves the ready state with a retained charging flag
- **THEN** the combined charging indication stays inactive until the connection is ready

#### Scenario: Alerts while charging

- **WHEN** the ready board reports charging and an active alert
- **THEN** firmware faults and IMU timeouts take priority in the header and [voltage warnings](#requirement-live-battery-voltage-warning-presentation) take priority in battery widgets

### Requirement: Shared estimated battery percentage in live views

The live power widget and Detailed view SHALL prefer the shared battery estimate. Both SHALL fall back to a valid controller reading only when a saved board lacks estimation configuration. Detailed view and the widget's accessible label SHALL identify the source. Text, fill, colour thresholds and accessibility SHALL use the same rounded integer percentage. Detailed view SHALL show the controller reading exactly once, as either the primary fallback or a separate diagnostic row.

#### Scenario: Raw controller percentage outside the display range

- **WHEN** the estimate is 50 percent and the controller reports a fraction of 1.1
- **THEN** the primary readings and widget fill remain at 50 percent
- **AND** the secondary Controller-reported battery level row shows 110 percent. This diagnostic row preserves finite readings above 100 percent or below zero without clamping

#### Scenario: Controller percentage disagrees

- **WHEN** an active sample reports controller level 0.8 and the shared estimate is 0.5
- **THEN** both primary percentage displays and widget fill use 50 percent
- **AND** the detailed controller-reported field shows 80 percent

#### Scenario: Missing estimate

- **WHEN** a saved board lacks estimation configuration and reports battery level 0.8
- **THEN** both primary percentage displays and widget fill use 80 percent with controller-reported source semantics and a battery setup warning
- **AND** Detailed view shows no second controller row

#### Scenario: Reported zero or unavailable value

- **WHEN** a saved board lacks estimation configuration
- **THEN** a reported fraction of zero displays 0 percent
- **AND** if the reading is missing, non-finite or outside `[0, 1]`, the primary percentage is unavailable with no fabricated fill or duplicate diagnostic row
- **AND** the battery setup warning remains available in either case

#### Scenario: Other estimate failures

- **WHEN** estimation is unavailable because of a series mismatch, missing voltage, or a guest or BMS-only connection
- **THEN** the primary percentage stays unavailable and the missing-configuration fallback and setup warning are not shown

#### Scenario: Voltage and charging indicators

- **WHEN** the selected percentage source changes or becomes unavailable
- **THEN** raw pack voltage and charging indication remain independent of that selection
- **AND** the controller fallback uses the same resolved series count as estimation for per-cell voltage and omits the average when the count is unknown

#### Scenario: Zero or missing pack voltage

- **WHEN** no coherent BMS pack is available and the controller reports zero pack voltage
- **THEN** Live, Detailed and Custom display zero wherever pack voltage is shown
- **AND** Live shows `0.00 V` per cell when the series count is known and omits the cell reading when it is unknown
- **WHEN** neither source supplies pack voltage
- **THEN** the pack reading is unavailable and no per-cell voltage is calculated

#### Scenario: Connection becomes nonready

- **WHEN** the last sample and matching estimate are retained while reconnecting
- **THEN** both views retain the same selected percentage and source using their existing dimmed/stale presentation

### Requirement: Live battery voltage warning presentation

Standard and custom battery widgets SHALL display controller and cell warnings independently of speech settings and cooldown. They SHALL show an icon, source-specific warning text, amber voltage and a full-track amber outline breathing over three seconds. High warnings SHALL add diagonal hatching. Warnings SHALL override charging animation, preserve actual fill/percentage and use no firmware fault display. Reduced motion SHALL keep steady warning cues.

#### Scenario: Low charge remains visible

- **WHEN** a low warning is confirmed at one percent charge
- **THEN** the whole track outline and Battery low label remain visible while the fill and value remain one percent

#### Scenario: High warning overrides charging

- **WHEN** an over-voltage warning is confirmed while charging
- **THEN** a controller warning, an amber outline and diagonal hatching replace the charging animation without changing the reported charge

#### Scenario: Speech is disabled

- **WHEN** battery speech is disabled, muted, unavailable or cooling down
- **THEN** a confirmed fresh warning remains visible in all battery widget sizes

#### Scenario: Recovery or invalid context

- **WHEN** the shared warning recovers, telemetry becomes stale or the connection/configuration is invalidated
- **THEN** the widget removes warning presentation according to the authoritative snapshot

#### Scenario: Reduced motion

- **WHEN** reduced motion is preferred
- **THEN** labels, steady outlines and high-voltage hatching remain with no warning animation

### Requirement: Cell balancing presentation

The Live header and Live and Custom battery widgets SHALL prefer Balancing over Charging when fresh attached BMS data reports any balancing cell. Bridge brief inactive readings for three seconds, clearing on stale or detached source, riding or connection change. Preserve fault, riding alert and voltage warning priority. Animate activity gently unless reduced motion is requested. Label the displayed cell average as Avg cell.

#### Scenario: Balancing pauses

- **WHEN** the BMS reports a balancing cell then clears all flags for two seconds while charging toggles
- **THEN** Balancing stays visible unless interruptions qualify and Detailed shows current charging and cell balancing separately
- **AND** after three seconds without balancing the display returns to charging or the ordinary board state

#### Scenario: Warning during charge activity

- **WHEN** the board reports ordinary charging or balancing and a visual voltage warning qualifies
- **THEN** the warning replaces the activity label in the header and battery widget while firmware faults and IMU timeouts keep header priority

#### Scenario: Missing evidence

- **WHEN** only voltage fluctuations or a retained beep suggest balancing
- **THEN** no balancing label appears and active protection indications remain immediate

## ADDED Requirements

### Requirement: Automatic BMS readings

Live, Custom and Detailed SHALL prefer fresh attached BMS pack voltage and the mean measured cell voltage without user setup. They SHALL identify the source and fall back to controller readings on invalid, stale or mismatched data. Detailed SHALL retain raw controller measurements. The BMS view SHALL label charger voltage as measured and distinguish input from IC current.

#### Scenario: Different readings

- **WHEN** the controller reads 84.04 V and a coherent 20-cell BMS reports 82.98 V during charging
- **THEN** battery widgets use the BMS reading, the average is 4.15 V where shown, and a controller warning identifies the controller
- **AND** the BMS summary and live view surface signed charging current even if controller and BMS input currents are zero

#### Scenario: Conflicting evidence

- **WHEN** the pack differs from the sum of finite positive cells by more than one percent, the cell count conflicts or the source expires
- **THEN** the pack display falls back without suppressing confirmed warnings or changing estimated percentage

#### Scenario: Charge current and raw channels

- **WHEN** a fresh BMS reports charging with zero input and nonzero IC current
- **THEN** show the signed IC reading as charging current and keep both raw fields accessible
- **AND** explicitly selected controller pack and battery current boxes retain their values and identify their source
- **AND** a reported BMS charge overcurrent remains visible even during a held activity indication

#### Scenario: Independent warnings

- **WHEN** a fresh above-profile cell indication overlaps a controller warning and firmware fault
- **THEN** both voltage sources remain identifiable and the firmware fault keeps header priority

### Requirement: Recurring charge interruptions

The live views SHALL distinguish recurring charging interruptions from ordinary charging and balancing on the same idle board. They SHALL require two observed BMS charging stops followed by resumptions within 30 seconds and expire the indication after 15 seconds without another resumption. Current or voltage alone SHALL NOT establish charging.

#### Scenario: Repeated interruptions

- **WHEN** two interruptions occur within the window despite brief pauses being bridged for charging animation
- **THEN** the dashboard identifies charge cycling even if a voltage warning is present and Detailed retains separate charging and balancing flags

#### Scenario: Interrupted observation

- **WHEN** readings expire, the board reconnects, the route changes, riding begins or the view is recreated
- **THEN** previous interruptions cannot qualify a new indication
