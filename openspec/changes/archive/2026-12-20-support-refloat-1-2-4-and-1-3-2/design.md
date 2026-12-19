# Design

## Context

The shared compatibility catalogue supplies both minor profile selection and exact Remote tilt admission. The UART move guards in 1.2.4 and 1.3.2 match the previously audited implementations in 1.2.3 and 1.3.1 respectively.

## Goals / Non-Goals

Use each release's existing telemetry, control and Tune family. Keep the exact tilt boundary and all stored identities.

## Decisions

- Add exact catalogue entries. A minor wildcard would allow unaudited releases to send joystick input.
- Share verified fixture bytes while retaining separate tag and commit evidence. The 1.2.4 firmware sources match 1.2.3. The only change from 1.3.2-beta1 to 1.3.2 is the version file.
- Exercise the shared service and simulator. These releases introduce no new transport, host, UART or telemetry behavior used by Float View.

## Risks / Trade-offs

- The 1.3.2 wire signature matches 1.3.1 despite eight changed limits. Check the protected schema and exercise writes against the actual release schema.
- The 1.3.2 firmware rounds scaled floats. Check round trips and readback at wire precision. The extended runtime tuning command remains excluded.
