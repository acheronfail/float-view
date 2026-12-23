# Diagnostic logs and manual bug reports

In Settings → Help with a problem, select **Export logs** and save the ZIP using the system
file chooser or share sheet. This single action exports current context together
with the most recent retained incident, if available. There is no incident picker,
preview or separate save step. Capture limitations are included in the ZIP.

Nothing is uploaded automatically. First check the project's
[existing GitHub issues](https://github.com/acheronfail/float-view/issues).
For a reproducible bug that has not been reported, manually write an issue with
steps, expected and actual behavior, and known hardware/firmware details. Unknown
motor or battery details are fine. Attach the saved diagnostic ZIP in the issue's
attachment area and review your issue before submitting. The app does not prefill
or submit issues. GitHub issues and attachments are public. Do not include route
files, private screenshots or credentials.

The ZIP contains `report.md`, `events.jsonl` and `manifest.json`. See
[Local diagnostic logs](../PRIVACY.md#local-diagnostic-logs) for what Float View
collects and excludes. The report includes build and firmware details, connection
generations, failure categories, request outcomes, timing and queue counters.
It can also include configuration values, schema identities, sampled non-location
telemetry and selected VESC packet payloads. Before sharing publicly, review the
device identifiers and names, saved tune values, error messages and stacks.
Tune descriptions are excluded.

In `manifest.json`, `incident` describes the retained trigger and `current`
describes preparation. Each window indexes `events.jsonl` by zero-based
`eventOffset` and `eventCount`. Times restart for each window and events may
overlap. Match the run and both generations before associating a board with
an event. `current.snapshot.connectionIndex` selects the active entry in
`current.connections`. Earlier entries may describe disconnected boards.
A missing index means there is no identified current Refloat context.
Historical incidents may have no connection summaries.

Each window's `lastConnectionAttempt` identifies the most recent transport
attempt at that snapshot, including failed setup. Match its run and generation
to `bluetooth_device` events. The `detail.bluetooth` object holds the platform
identifier and advertised name. Scan results alone do not create these records.

Compare `current.snapshot.tunes` with that connection's schema. An audited
fingerprint alias can match even when the fingerprints differ. A matching
identity can still have a separate apply blocker. A structural comparison
explains unfamiliar layouts against the closest audited release in the same
minor family when possible. It never grants write access. Counts refer to
the included tunes. Each item's `values` holds saved settings at preparation,
even for incompatible tunes. Nonempty text is masked as for board configuration.
Check truncation, omissions and missing facts before drawing conclusions.

Discovery records preserve the exact payload bytes, including controller and BMS
UUIDs, firmware text and outgoing CAN forwarding headers. These bytes help diagnose
which device answered a probe, even when the reply was unexpected. Generation
numbers are local to a report, but hardware UUIDs can recur across reports.
Nonempty configuration text is redacted. The collector omits unclassified and
location-bearing packets, including telemetry packets with board GNSS coordinates.

Diagnostics are independent of ride retention and available before successful
controller setup, including guest connections. Up to ten incidents can fit within
the seven-day retention window. Each incident is limited to 1 MiB and all incidents
share 3 MiB within the combined 8 MiB journal and incident budget. The app keeps
up to 256 records from the last 30 seconds in memory, so busy windows can be
shorter. Repeated errors coalesce within 60 seconds.
Manual marks are limited to one per ten seconds. Loss, clipping and incomplete
post-windows are disclosed; these logs are not a complete process crash report.

Report preparation runs automatically before native presentation. Reports belong
to their connected frontend, expire after ten minutes and occupy one of two
slots. Repeated exports replace the previous prepared report while native
presentations retain their file lease through completion. ZIPs are bounded to
5 MiB. Saved/shared copies remain under the user's control. The backend clear
operation invalidates unpresented reports without interrupting an active share;
the simplified Settings UI exposes only export.

The shared Rust service owns the typed vocabulary, background writer, journal,
incident policy and report preparation. Native adapters supply OS facts and
present service-issued files. Diagnostic persistence failure degrades to bounded
memory collection without blocking recording. Export requires usable diagnostic
storage. Native recovery remains responsible when the service cannot start.

The private diagnostic root is beside product storage: Apple
`Application Support/FloatView/Diagnostics`, Android
`files/float-view/diagnostics`. Test roots use a unique `.diagnostics` sibling.
Diagnostic storage and ZIP manifests use version 2 independently of product
storage and session archives. The collector preserves version 1 incidents and
journal entries when upgrading and can resume an interrupted upgrade.
Unknown versions, malformed committed files and unexpected layouts remain
untouched and make diagnostic storage unavailable. If the last journal write was
interrupted, the collector reports incomplete data and preserves earlier entries.

The existing authenticated control channel exposes `diagnostics.list` and
`diagnostics.capture` with empty parameters, `diagnostics.prepare` with
`{ "incidentId": null }` for recent context or a listed incident ID,
`diagnostics.export` with its prepared `reportId`, and `diagnostics.clear` with
empty parameters. Preparing another preview can explicitly release the previous
owned handle with `replaceReportId`; native presentation leases remain pinned.
`diagnostics.uiError` accepts closed category/feature codes, optional numeric
source positions and optional message and stack strings, with per-client and
service rate limits. Messages are limited to 2,048 UTF-8 bytes and stacks to
8,192. Within each window, group `ui_error` events by `facts.content_id`.
Concatenate `detail.message` and `detail.stack` separately in `facts.offset`
order. Compare each length with `facts.total_bytes` to spot missing fragments.
The frontend marks shortened text with an ellipsis. App URLs and source
positions can appear in frames. Review free text before posting publicly.
`diagnostics.report` accepts bounded UI timing aggregates, closed tune review
events and blocked selections with a tune ID for lookup. Responses
use existing error envelopes; unknown fields/invalid input fail with
`invalid_request`, missing/foreign/expired handles with `not_found`, and capacity
or unavailable storage with `unavailable`. Diagnostic operations do not advance
product revisions or expose event streams in application state.

## Failed backend requests

Every failed authenticated backend control request records its allowlisted
operation name and stable error code, including validation, state, permission,
not-found and conflict errors. Unknown method text becomes `unknown`. These failure records
include the service error message and exclude request parameters and response
bodies. OS failures supplied only as codes have no associated stack.
Session HTTP read/import/export failures use fixed route categories. Diagnostic
requests are excluded to prevent recursion.

Failures trigger bounded incidents even when the UI handles the error. Coalesced
backend failures remain in the incident after its ten-second follow-up window,
within existing event/byte limits, without extending that window. Client-side
transport, timeout and HTTP response-validation failures queue UI categories
and available messages and stacks in memory. At most ten per minute and ten
pending are allowed. The frontend retries on an ordinary request or reconnect.
The service records backend responses. HTTP failures can also have a UI failure. Deliberately cancelled
session reads are excluded. Pending frontend evidence can be lost if its WebView
is destroyed before reconnection. Successful tune changes and every user tap
are not recorded as an activity history.

## Reading timing and connection fields

Timing summaries use `[count, p50, p95, max]`. Percentiles use the nearest-rank
convention consistently, including one- and two-observation samples, over the
bounded last 256 observations; count and max cover the whole summary interval.
Scheduler outcomes include `sent`, `sent_only`, `response`, `timeout`,
`queue_full`, `cancelled` and `stale`.

New captures use `generation` for the transport connection and
`application_generation` for the controller protocol generation. A request or
activation carries both where available, so a protocol/controller change can be
associated with its transport without treating the counters as one namespace.
Exports independently rebase each namespace to report-local ordinals. Older
captures retain their original fields; they cannot retroactively gain a missing
outcome or separate generation namespace.

Store archives preserve the full stable/candidate source tag for embedded
frontend and Rust diagnostic metadata, while Apple's marketing version stays
numeric. A `request_delay` incident describes a timing observation, not proof of
an app-visible error. Partial/clipped captures and dropped records remain
explicitly reported; the ZIP is not a complete activity history.
