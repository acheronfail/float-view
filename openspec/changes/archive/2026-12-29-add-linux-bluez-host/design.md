# Design

## Context

VESC Tool's bleuart.cpp uses Qt Bluetooth with Nordic UART. Linux Qt uses BlueZ. Float View already handles that profile, including saved identity eligibility and conservative segmentation.

## Goals / Non-Goals

Keep the existing OS exchange and real BLE path identical between normal runs and isolated fixture launches. Exclude separate protocol code and additional unsafe bindings.

## Decisions

- A Linux Rust executable borrows the process service directly. Use the existing browser bootstrap and downloads to avoid a Linux-specific frontend or window toolkit.
- Use the dbus crate for typed system bus calls and signals, avoiding shell parsing, raw HCI privileges and a second Qt event loop. Use safe signal and filesystem APIs for shutdown and free-space observations.
- Keep radio work outside the service lock. Scope subscriptions to a connection, bound waits and let the existing timers and generation checks govern failure and reconnect.
- Use an XDG user data directory and the unchanged product store. Physical tests set a temporary XDG root and use the production endpoint.

## Risks / Trade-offs

- Cached devices can outlive advertisements. Require current discovery evidence and validate the resolved service and characteristic parents.
- Distro policy and radio power vary. Report capabilities, recover when available and leave power control to the user.
- One fixture cannot establish all peripheral combinations. Exercise capability variants deterministically and record physical limits.
