# Supported storage baseline

The v1.0.0 candidate establishes owned-storage marker **100**, before external
TestFlight testing. A marketing version, Git tag or installation channel does not
authorize deletion. From baseline 100 onward, incompatible storage changes need
an incremented marker and an explicit, tested, crash-safe upgrade for supported
data. Do not add a migration framework until there is an actual supported
transition. Portable archives use format **4** or **5**. SQLite PRAGMA
user_version and individual SQL schemas are independently numbered.

## Supported transition 100 → 101

Marker **101** adds one catalog `ride_checkpoint` row for the current saved ride.
The upgrade validates the exact baseline schema, creates this table transactionally,
then atomically publishes the marker. A restart between commit and marker publication
recognizes the exact upgraded schema and finishes publication. Existing settings gain
`rideResumeWindowMinutes` with a default of 60; baseline recordings and format-4
archives remain unchanged. Corruption and schema drift fail without deleting data.

## Supported transition 101 → 102

Marker **102** is published atomically after catalog validation. Existing
recordings remain readable in place. Recording a point with valid altitude adds
the nullable altitude column in the same transaction that stores the point.
Archives with that column use format 5. Format 4 is supported for import and for
exporting sessions without the altitude column. A marker-100 root still completes
the existing catalog transition before marker 102 is published.

## Supported transition 102 → 103

Marker **103** adds catalog membership for one prune preview or confirmed batch.
Opening supported older stores validates their catalog, creates missing tables and
cancels old batches lacking membership in one transaction. A restart after commit
validates the upgraded schema before publishing the marker. Recording schemas
and archive formats are unchanged.

## Supported transition 103 → 104

Marker **104** records the current prune's original count, in-flight revision and
measured space savings. Deferred compaction belongs to the original recording
and survives replacement of the current job. The catalog upgrade preserves
marker 103 batch membership and validates the committed schema on retry. A queued
single-ride prune without recorded membership is cancelled because an import
can reuse its target ID. Pre-upgrade jobs have no size baseline, so their
recovered bytes remain unknown.
Recording files and portable archives keep their existing formats.

## Supported transition 104 → 105

Marker **105** adds a private BMS route hint per saved board. Startup validates
the existing catalog and adds the empty table transactionally. A restart after
commit completes marker publication without replaying maintenance upgrades.
Recordings and portable archive formats are unchanged.

## Owned state and reset boundary

The shared product store owns one root:

- Apple: Application Support/FloatView/Sessions inside the current installation's
  container (or direct Mac Application Support directory).
- Android: files/float-view/logs inside the current app's private files directory.

Within that root, the reset covers catalog.sqlite and its sidecars (settings,
saved boards/associations, battery profiles, auto-connect selection, tunes and
editor drafts), issued session-UUID.sqlite files and sidecars, issued unpublished
session/import files, the bounded refloat-schema-cache and Exports staging files.
The shared root's .service.lock is coordination only and is retained. Exports
staging contains temporary files presented by the OS; copies saved/shared outside
that root are user-owned and are not reset. Unknown databases/directories or
unrecognised files inside the two owned staging/cache directories refuse reset.
Unrelated regular files alongside known storage are preserved.

The only recognised earlier shared markers found in Git history are 12, 13, 14,
15, 17, 18, 19, 20, 21, 22, 23, 24, 25 and 26. This exact allowlist permits a
one-time reset of that development state. Marker 16, arbitrary lower numbers,
unknown/newer markers, malformed/oversized/non-UTF-8 markers and a missing marker
on a nonempty root do not authorize erasure. Earlier unrelated native layouts
are not migrated or treated as a known shared-store format. Changing iOS app IDs
creates a different container; the app does not reach into the former container.

All owned paths are checked before deleting, with no symlink/hardlink following,
bounded directory enumeration and an exclusive cross-process root owner. The
old recognised marker remains until owned deletions finish. A failed/interrupted
deletion can repeat; the new marker is written with fsync/atomic rename only
afterward. Interrupted empty marker initialization can retry. Already-supported
data is not reset; a missing catalog beside recordings is treated as corruption.
SQL/data corruption, protected storage and other operational failures preserve
files and fail rather than recreate the store.

The frontend's only durable WebView hints are theme/accent. The first canonical
baseline settings snapshot overwrites their values; they never restore product
data into the new service. Apple has no project-authored UserDefaults store.
Android PermissionBroker preferences record permission-resolution history and
must remain intact, as must operating-system permission decisions on all hosts.
Do not clear all WebView/OS preferences or revoke grants to simulate a data reset.

## Independent diagnostics

[Diagnostic storage and ZIP reports](diagnostics.md) have their own versions
and upgrade rules. The diagnostic directory sits alongside the product root and
is outside product resets. Unknown or corrupt diagnostics never authorize a
product reset. Existing session diagnostic rows and baseline fixtures remain
supported.

## Frozen regression evidence

[The synthetic baseline fixtures](../backends/fixtures/public-baseline/100/README.md)
contain a minimal catalog with a board/non-default settings and an independently
exported archive-format-4 recording with synthetic location and a ride marker.
Regression tests open/import these frozen files, preserve settings across reopen,
reject unsupported archives without catalog changes, and exercise pre-baseline
reset and unsupported-marker byte preservation. Never replace the fixtures just
to make an incompatible change pass.

Apple startup now presents a native retry/recovery message instead of terminating
on a fallible database/service initialization. Retrying never offers a destructive
reset or changes the storage policy. The Rust storage tests alone do not establish
native OS presentation. Android's nonfatal startup presentation remains a separate
readiness item.

For native failure/retry verification, use a disposable test container with
synthetic unsupported storage. Confirm that startup explains the failure and
Retry preserves every file. Then use a recognised development marker to verify
one-time reset and frontend recovery; reopen a baseline fixture to verify
settings and saved-board preservation across process launches. Never manipulate
real user databases to provoke failure. Keep detailed execution and device
results local; public build-linked outcomes belong in the release verification
summary. Real BLE/background behavior requires its separately scoped device check.

Footpad announcement settings are additive within baseline 100's existing settings
JSON: absent `footpadEnabled` and `footpadDelaySeconds` default to false and 1.
Present invalid values fail validation; all existing announcement preferences and
recordings are preserved. New complete settings updates persist both fields,
with whole-second delay validation from 1 through 5. This adds no storage marker,
archive version, reset or schema transition. Frozen baseline fixtures remain unchanged.
