# Design

## Context

The Linux process already runs BlueZ, the product service and authenticated loopback server. A separate active change owns ride notification preferences, text and eligibility.

## Goals / Non-Goals

Keep a single service through UI reloads and retain a display-independent browser mode. Scope desktop work to OS presentation and provider capabilities. No platform-specific frontend, extra runtime, location collection at launch or persistent permission surrogate.

## Decisions

- Use GTK 3 and WebKitGTK 4.1 with the distribution's libsoup 3 WebKit. Their safe Rust bindings provide window lifecycle, navigation policy and save dialogs without a bundled browser or new unsafe binding. Keep them behind a desktop feature for headless checks.
- Run GTK on the main thread and keep the existing OS loop off it. Bound messages crossing that boundary. Use the same listener and export leases as other native hosts. Preserve browser downloads for development.
- Use the freedesktop notification service over the session bus. Track separate warning IDs scoped to the daemon. Delivery is best effort. Do not infer display or consent from service availability.
- Assess the XDG Location portal and GeoClue separately from WebView permissions. The portal exposes a session start prompt and coordinate stream, not a separate permission-only request. Without an available provider, keep location unavailable and leave Bluetooth independent.

## Risks / Trade-offs

- GTK 3 needs distribution WebKitGTK 4.1 packages. Keep setup instructions and the browser option.
- A WebView failure must leave the process healthy. Offer recovery and limit navigation to the app origin.
- Desktop environments vary in notification and positioning support. Verify local capabilities without changing desktop settings or reading coordinates.

## Location feasibility

Use the [XDG Location portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Location.html) for a future native adapter. Interface discovery alone cannot establish that a positioning provider works. A portal session needs a parent window handle and an explicit user action to start. Its asynchronous permission result can begin live updates immediately. Close the session on cancellation or stop, and discard late updates from earlier capture IDs. Translate timestamp, position, accuracy and supported optional fields through the existing OS facts. Do not synthesize speed accuracy.

Before enabling this path, test denial, a real fix, loss of the provider and ride stop on a desktop with GeoClue. The current host keeps location unavailable. No coordinates were requested.
