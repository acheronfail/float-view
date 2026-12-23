PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = FULL;

CREATE TABLE IF NOT EXISTS saved_device (
  saved_device_id TEXT PRIMARY KEY NOT NULL,
  device_history_id TEXT UNIQUE NOT NULL,
  opaque_platform_id TEXT UNIQUE,
  advertised_name TEXT,
  custom_display_name TEXT,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at_ms INTEGER NOT NULL,
  last_seen_at_ms INTEGER,
  last_connected_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS board_profile (
  saved_device_id TEXT PRIMARY KEY NOT NULL
    REFERENCES saved_device(saved_device_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 0),
  json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

-- Private connection hint. controller_uuid is a 12-byte firmware UUID encoded
-- as 24 lowercase hex characters and is never exposed through the API.
CREATE TABLE IF NOT EXISTS controller_route_hint (
  saved_device_id TEXT PRIMARY KEY NOT NULL
    REFERENCES saved_device(saved_device_id) ON DELETE CASCADE,
  can_id INTEGER NOT NULL CHECK (can_id BETWEEN 0 AND 253),
  controller_uuid TEXT CHECK (
    controller_uuid IS NULL OR length(controller_uuid) = 24
  ),
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session_catalog (
  session_id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT UNIQUE NOT NULL,
  device_history_id TEXT NOT NULL,
  device_snapshot_json TEXT NOT NULL,
  profile_snapshot_json TEXT NOT NULL,
  profile_revision INTEGER NOT NULL,
  file_name TEXT UNIQUE NOT NULL,
  started_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER,
  state TEXT NOT NULL,
  integrity TEXT NOT NULL,
  committed_sequence INTEGER NOT NULL DEFAULT 0,
  committed_event_sequence INTEGER NOT NULL DEFAULT 0,
  sample_count INTEGER NOT NULL DEFAULT 0,
  stored_sample_count INTEGER NOT NULL DEFAULT 0,
  event_count INTEGER NOT NULL DEFAULT 0,
  committed_elapsed_ms INTEGER NOT NULL DEFAULT 0,
  history_revision INTEGER NOT NULL DEFAULT 0,
  requested_idle_ms INTEGER NOT NULL,
  effective_idle_ms INTEGER NOT NULL,
  requested_riding_ms INTEGER NOT NULL,
  effective_riding_ms INTEGER NOT NULL,
  close_reason TEXT,
  riding_elapsed_ms INTEGER NOT NULL DEFAULT 0,
  total_elapsed_ms INTEGER NOT NULL DEFAULT 0,
  distance_m REAL,
  max_speed_mps REAL,
  max_duty_cycle REAL,
  max_speed_source_sequence INTEGER,
  max_duty_source_sequence INTEGER,
  last_sample_elapsed_ms INTEGER,
  last_speed_mps REAL,
  committed_location_sequence INTEGER NOT NULL DEFAULT 0,
  committed_location_elapsed_ms INTEGER NOT NULL DEFAULT 0,
  location_count INTEGER NOT NULL DEFAULT 0,
  recorded_location_count INTEGER NOT NULL DEFAULT 0,
  stored_location_count INTEGER NOT NULL DEFAULT 0,
  location_status TEXT NOT NULL DEFAULT 'disabled',
  pending_delete INTEGER NOT NULL DEFAULT 0 CHECK (pending_delete IN (0, 1))
);
-- Match equality filters followed by the complete keyset ordering. Avoid
-- indexing live distance/duration aggregates: those change on every batch.
CREATE INDEX IF NOT EXISTS session_catalog_device_started
  ON session_catalog(device_history_id, pending_delete, started_at_ms DESC, session_id DESC);
CREATE INDEX IF NOT EXISTS session_catalog_started
  ON session_catalog(pending_delete, started_at_ms DESC, session_id DESC);
CREATE INDEX IF NOT EXISTS session_catalog_pending_delete
  ON session_catalog(pending_delete, session_id);
CREATE INDEX IF NOT EXISTS session_catalog_active
  ON session_catalog(device_history_id, session_id) WHERE state = 'active';

CREATE TABLE IF NOT EXISTS settings (
  singleton INTEGER PRIMARY KEY NOT NULL CHECK (singleton = 1),
  revision INTEGER NOT NULL,
  json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_maintenance_job (
  singleton INTEGER PRIMARY KEY NOT NULL CHECK (singleton = 1),
  operation_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('prune_preview', 'prune')),
  scope TEXT NOT NULL CHECK (scope IN ('one', 'all')),
  session_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('pending', 'running', 'cancel_requested', 'completed', 'failed', 'cancelled')),
  target_resolution_seconds INTEGER NOT NULL CHECK (target_resolution_seconds BETWEEN 1 AND 300),
  upper_session_id TEXT,
  last_session_id TEXT,
  completed_sessions INTEGER NOT NULL DEFAULT 0,
  skipped_sessions INTEGER NOT NULL DEFAULT 0,
  retained_samples INTEGER NOT NULL DEFAULT 0,
  reclaimable_bytes INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  updated_at_ms INTEGER NOT NULL
);

-- Application-wide, exact-schema complete Refloat configurations. These are
-- called Tunes in the UI but are never inferred from Refloat's QML Tune subset.
CREATE TABLE IF NOT EXISTS refloat_configuration (
  configuration_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 128),
  description TEXT CHECK (description IS NULL OR length(description) <= 1024),
  package_name TEXT NOT NULL CHECK (package_name = 'refloat'),
  package_version TEXT NOT NULL CHECK (length(package_version) BETWEEN 1 AND 128),
  schema_fingerprint TEXT NOT NULL CHECK (
    length(schema_fingerprint) = 64 AND schema_fingerprint NOT GLOB '*[^0-9a-f]*'
  ),
  wire_signature INTEGER NOT NULL CHECK (wire_signature BETWEEN 0 AND 4294967295),
  values_json TEXT NOT NULL CHECK (length(values_json) BETWEEN 2 AND 49152),
  created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
  updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= created_at_ms)
);
CREATE INDEX IF NOT EXISTS refloat_configuration_compatibility_updated
  ON refloat_configuration(
    package_name, package_version, schema_fingerprint, wire_signature,
    updated_at_ms DESC, configuration_id DESC
  );

-- One bounded resumable editing session per physical controller. No device writes.
CREATE TABLE IF NOT EXISTS refloat_editor_draft (
  controller_key TEXT PRIMARY KEY NOT NULL CHECK (length(controller_key) = 24),
  json TEXT NOT NULL CHECK (length(json) BETWEEN 2 AND 60000),
  updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0)
);

-- One process-independent ride owner. No Bluetooth operation is implied by recovery.
CREATE TABLE IF NOT EXISTS ride_checkpoint (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  session_id TEXT UNIQUE NOT NULL REFERENCES session_catalog(session_id) ON DELETE CASCADE,
  saved_device_id TEXT NOT NULL REFERENCES saved_device(saved_device_id) ON DELETE CASCADE,
  controller_uuid BLOB NOT NULL CHECK (length(controller_uuid) = 12),
  window_minutes INTEGER NOT NULL CHECK (window_minutes BETWEEN 1 AND 1440),
  paused_at_ms INTEGER,
  resume_until_ms INTEGER
);

-- The current preview or prune owns these members. Reimporting a deleted recording
-- with its original UUID must never restore authority to prune it.
CREATE TABLE IF NOT EXISTS prune_member (
  session_id TEXT PRIMARY KEY NOT NULL REFERENCES session_catalog(session_id) ON DELETE CASCADE,
  history_revision INTEGER NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1))
) WITHOUT ROWID;

-- One executing ride can commit before the catalog sees its completion.
CREATE TABLE IF NOT EXISTS prune_progress (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  total INTEGER NOT NULL,
  recovered_bytes INTEGER,
  inflight TEXT REFERENCES session_catalog(session_id) ON DELETE SET NULL,
  prior_revision INTEGER,
  prior_bytes INTEGER
);

-- Compaction is independent of the current preview or execution.
CREATE TABLE IF NOT EXISTS prune_cleanup (
  session_id TEXT PRIMARY KEY NOT NULL REFERENCES session_catalog(session_id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL,
  before_bytes INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 0 AND 3),
  retry_at_ms INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS prune_cleanup_due ON prune_cleanup(retry_at_ms) WHERE attempts < 3;
CREATE INDEX IF NOT EXISTS prune_cleanup_operation ON prune_cleanup(operation_id, attempts);

-- Private, verified auxiliary route. Independent of the controller route.
CREATE TABLE IF NOT EXISTS bms_route_hint (
  saved_device_id TEXT PRIMARY KEY NOT NULL
    REFERENCES saved_device(saved_device_id) ON DELETE CASCADE,
  can_id INTEGER NOT NULL CHECK (can_id BETWEEN 0 AND 253),
  bms_uuid BLOB NOT NULL CHECK (length(bms_uuid) = 12)
);
