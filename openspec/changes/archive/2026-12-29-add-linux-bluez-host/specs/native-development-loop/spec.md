## MODIFIED Requirements

### Requirement: Platform-selected native development

The repository SHALL provide `just dev mock|linux|macos|ios|android [target]` as the public hot-reload entry point. A native selection MUST run the shared frontend in a development-host browser against exactly one selected real native backend, while `mock` MUST run the deterministic mock backend.

#### Scenario: Linux frontend iteration

- **WHEN** a developer runs `just dev linux`
- **THEN** the browser uses the authenticated Vite proxy with one local Linux BlueZ backend and the ordinary user storage root

#### Scenario: macOS frontend iteration

- **WHEN** a developer runs `just dev macos`
- **THEN** Vite hot module replacement serves the shared frontend in the host browser while the macOS process owns the production CoreBluetooth, application-service, storage, permission, and export paths

#### Scenario: Selected mobile target

- **WHEN** a developer runs `just dev ios <target>` or `just dev android <target>`
- **THEN** the selected installed application owns its native backend while the host browser uses that backend through the platform forwarding transport

#### Scenario: Deterministic mock

- **WHEN** a developer runs `just dev mock`
- **THEN** Vite starts with the deterministic mock backend and no native application is built or launched
