# Spec Delta

## MODIFIED Requirements

### Requirement: Standalone direct BMS polling lifecycle

A BMS-only connection SHALL select the direct BMS route, request bounded read-only command-96 values after reaching ready, replace its live snapshot on valid responses, and retain the existing bounded unavailable/recovery behavior. It MUST NOT persist BMS values or create, resume, or interrupt a ride session.

#### Scenario: Direct values arrive

- **WHEN** a ready BMS-only device returns a valid direct `COMM_BMS_GET_VALUES` response
- **THEN** authoritative state becomes attached with the decoded live snapshot and schedules the next bounded direct poll

#### Scenario: Direct values are unavailable

- **WHEN** the standalone BMS misses the configured bounded response threshold while BLE remains connected
- **THEN** BMS state becomes unavailable while the active BMS connection remains ready and eligible to recover on a later valid response

#### Scenario: Saved BMS-only connection

- **WHEN** an exact direct VBMS is connected with saved intent
- **THEN** the backend remembers it as a BMS before publishing readiness without creating a durable session, location track, controller identity, or historical BMS row

## ADDED Requirements

### Requirement: Saved standalone BMS names

The Connect tab SHALL identify a recognized saved standalone BMS by its custom name or advertised name and connect to it without a first-time prompt. The saved BMS view SHALL allow setting or clearing the custom name. Saved BMS devices MUST NOT appear as boards in Sessions.

#### Scenario: First connection as guest

- **WHEN** a previously unknown standalone BMS is connected as a guest
- **THEN** the live BMS view opens without a Rename action or a saved association

#### Scenario: Rename and reconnect

- **WHEN** a user renames a saved standalone BMS
- **THEN** the BMS heading updates and its Connect row shows the same name after disconnecting or restarting
- **AND** selecting the row connects directly and revalidates the exact BMS identity without starting a ride

#### Scenario: Clear custom name

- **WHEN** a user saves an empty custom name
- **THEN** both views return to the advertised name

#### Scenario: No meaningful firmware identity

- **WHEN** a supported direct BMS reports no meaningful unique firmware ID
- **THEN** the backend can remember it using only its exact local Bluetooth association and does not infer a match on a different platform identifier
