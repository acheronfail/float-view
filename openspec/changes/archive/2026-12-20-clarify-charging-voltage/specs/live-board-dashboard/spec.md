# Spec Delta

## MODIFIED Requirements

### Requirement: Shared charging indication

Live, Custom and Detailed SHALL share charging evidence. Charging requires a ready board and either the Refloat charging flag or an attached BMS reporting `CHARGING` in a fresh snapshot. Current alone SHALL NOT imply charging. Detailed view SHALL show the combined state as Charging and the raw firmware flag separately as Refloat charging.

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

### Requirement: Independent visual voltage qualification

Visual battery warnings SHALL use fresh unrounded voltage from the ready selected non-BMS board independently of regen and speech eligibility, with riding bypassing charge confirmation. No frontend or host SHALL derive voltage thresholds. Speech thresholds, eligibility, confirmation and cooldown SHALL remain unchanged.

#### Scenario: Independent configuration availability

- **WHEN** a guest has valid Refloat limits but no cell profile, or a saved configured board has no valid Refloat limits
- **THEN** the guest can show low but cannot guess high; the configured saved board can show high without guessing low

### Requirement: Immediate above-full visual threshold

High visuals SHALL enter immediately strictly above the configured zero-current full voltage times validated series count, independent of percentage, except during [charge confirmation](#requirement-charge-confirmation). High SHALL recover after two continuous seconds at or below 99.5% of that voltage and take priority over low. Missing, invalid or mismatched estimation configuration SHALL disable high independently of low.

#### Scenario: Immediate above-full visual

- **WHEN** a valid configured profile has a full-charge pack voltage of 84 V and the first fresh measurement is strictly above 84 V without charging or balancing evidence
- **THEN** the widget immediately shows its high warning even if the estimated percentage is capped at 100, without triggering speech solely because of that visual state

#### Scenario: Equality and recovery

- **WHEN** voltage equals the full-charge voltage with no active warning, or an active high warning falls briefly below its recovery boundary
- **THEN** equality does not enter high and brief recovery does not clear it; sustained fresh recovery for two seconds clears it

## ADDED Requirements

### Requirement: Charge confirmation

While idle and ready with charging or fresh attached BMS cell balancing evidence, a pack above full by at most 0.25% SHALL require two continuous seconds above full for visual high entry. Allow three seconds of brief inactive readings during charge cycling. Larger excursions, reaching the resolved Refloat high limit above full, riding and firmware faults SHALL bypass confirmation. No change to recovery or speech.

#### Scenario: Brief charge peaks

- **WHEN** an 84 V profile shows alternating 83.4 and 84.1 V with charging toggling each second
- **THEN** no high warning starts, even with a 99% estimate
- **AND** a continuous two seconds at 84.1 V qualifies, while 84.3 V qualifies immediately

#### Scenario: Interrupted confirmation

- **WHEN** voltage returns to full or lower before confirmation, the connection changes or observations expire
- **THEN** the pending entry resets and cannot accumulate across interruptions

### Requirement: Cell balancing presentation

The Live header and Live and Custom battery widgets SHALL prefer Balancing over Charging when fresh attached BMS data reports any balancing cell. Bridge brief inactive readings for three seconds, clearing on stale or detached source, riding or connection change. Preserve fault, riding alert and voltage warning priority. Animate activity gently unless reduced motion is requested. Label pack voltage divided by series count as Avg cell.

#### Scenario: Balancing pauses

- **WHEN** the BMS reports a balancing cell then clears all flags for two seconds while charging toggles
- **THEN** Balancing stays visible and Detailed shows current charging and cell balancing separately
- **AND** after three seconds without balancing the display returns to charging or the ordinary board state

#### Scenario: Warning during charge activity

- **WHEN** the board reports charging or balancing and a visual voltage warning qualifies
- **THEN** the warning replaces the activity label in the header and battery widget while firmware faults and IMU timeouts keep header priority

#### Scenario: Missing evidence

- **WHEN** only voltage fluctuations or a retained beep suggest balancing
- **THEN** no balancing label appears and active protection indications remain immediate
