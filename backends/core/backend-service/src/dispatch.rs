//! Ordered portable request dispatch and exactly-once completion ownership.
use crate::{
    BackendService, facts as f,
    operations::{Failure, Operation},
    os, projection as p, store_failure,
};
use float_view_application_runtime::{Command, coordinator as c};
use float_view_product_store as store;
use std::collections::BTreeMap;
use tokio::sync::oneshot;

pub enum Dispatch {
    Complete(Box<f::Completion>),
    /// The service timer owns completion. Loopback allows extra time for delivery.
    Pending(oneshot::Receiver<Result<f::Completion, Failure>>, u64),
}
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum PendingKind {
    Speech,
    VoiceSettings,
    Permission,
    Bluetooth,
    Location,
    Settings,
    Controls,
    Read(bool),
    RefreshTune,
    Write,
    Open,
    BmsOpen,
    BmsRead(bool),
    BmsWrite,
    WheelDiameter,
    CalibrationStart { manual_diameter_mm: Option<f64> },
}
// Service budgets in milliseconds include time in the scheduler queue. Both
// clients import the same values and allow extra time for returning the result.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct BoardTimeouts {
    single_request: u64,
    verified_write: u64,
    calibration_start: u64,
    calibration_apply: u64,
    schema_download: u64,
}

static BOARD: std::sync::LazyLock<BoardTimeouts> = std::sync::LazyLock::new(|| {
    serde_json::from_str(include_str!("board-timeouts.json")).expect("valid board timeouts")
});

impl PendingKind {
    pub(crate) fn board_timeout_ms(self) -> Option<u64> {
        match self {
            Self::Controls | Self::Read(_) | Self::RefreshTune | Self::BmsRead(_) => {
                Some(BOARD.single_request)
            }
            Self::Write | Self::BmsWrite => Some(BOARD.verified_write),
            Self::CalibrationStart { .. } => Some(BOARD.calibration_start),
            Self::WheelDiameter => Some(BOARD.calibration_apply),
            Self::Open | Self::BmsOpen => Some(BOARD.schema_download),
            Self::Speech
            | Self::VoiceSettings
            | Self::Permission
            | Self::Bluetooth
            | Self::Location
            | Self::Settings => None,
        }
    }
}

pub(crate) struct Pending {
    pub owner: u64,
    pub kind: PendingKind,
    pub deadline: u64,
    pub diagnostic_kind: Option<&'static str>,
    pub started_ms: u64,
    pub application_generation: u64,
    pub sender: oneshot::Sender<Result<f::Completion, Failure>>,
}
impl BackendService {
    pub fn dispatch(&mut self, owner: u64, operation: Operation) -> Result<Dispatch, Failure> {
        let disconnecting = matches!(&operation, Operation::Disconnect);
        if self.stopping && !disconnecting {
            return Err(Failure::Unavailable);
        }
        if !disconnecting {
            self.admit_revision()?;
            self.policy.exchange.admit()?;
            if self.pending.len() >= 64
                || self.pending.values().filter(|p| p.owner == owner).count() >= 8
            {
                return Err(Failure::Unavailable);
            }
        }
        let now = self.policy.exchange.now;
        let epoch = self.policy.exchange.epoch;
        let generation = self.runtime.snapshot().application.generation;
        if !disconnecting {
            self.expire_paused_ride()?;
        }
        let result = match operation {
            Operation::StartSpeedCalibration { diameter_mm } => {
                let runtime = self.runtime.snapshot().application;
                if !c::controller_data::wheel_diameter::valid(diameter_mm) {
                    return Err(Failure::InvalidRequest);
                }
                if runtime.phase != c::Phase::Ready
                    || runtime.standalone_bms
                    || !self
                        .policy
                        .active
                        .as_ref()
                        .is_some_and(|a| a.state == os::LinkState::Ready)
                {
                    return Err(Failure::InvalidState);
                }
                if !matches!(
                    self.policy.location_authorization,
                    os::LocationAuthorization::Authorized
                        | os::LocationAuthorization::ForegroundOnly
                ) {
                    return Err(Failure::PermissionRequired);
                }
                if self.calibration.collecting() || runtime.wheel_diameter.pending {
                    return Err(Failure::InvalidState);
                }
                return self.kernel_request(
                    owner,
                    PendingKind::CalibrationStart {
                        manual_diameter_mm: runtime
                            .wheel_diameter
                            .current_mm
                            .is_none()
                            .then_some(diameter_mm),
                    },
                    c::Command::ReadWheelDiameter {
                        generation,
                        now_ms: now,
                    },
                );
            }
            Operation::FinishSpeedCalibration => {
                if !matches!(self.calibration.state.status.as_str(), "ready" | "applied") {
                    if !self.calibration.collecting()
                        || self.calibration.state.recommended_diameter_mm.is_none()
                    {
                        return Err(Failure::InvalidState);
                    }
                    self.calibration.finish();
                    self.location_eligibility()?;
                }
                f::Completion::Unit
            }
            Operation::CancelSpeedCalibration => {
                let preparing: Vec<_> = self
                    .pending
                    .iter()
                    .filter(|(_, p)| matches!(p.kind, PendingKind::CalibrationStart { .. }))
                    .map(|(id, _)| *id)
                    .collect();
                for id in preparing {
                    self.finish_pending(id, Err(Failure::InvalidState));
                }
                if self.runtime.snapshot().application.wheel_diameter.pending {
                    return Err(Failure::InvalidState);
                }
                self.calibration = crate::calibration::Calibration::default();
                self.location_eligibility()?;
                f::Completion::Unit
            }
            Operation::ApplySpeedCalibration => {
                let runtime = self.runtime.snapshot().application;
                if !self.calibration.snapshot(&runtime).apply_available {
                    return Err(Failure::InvalidState);
                }
                return self.kernel_request(
                    owner,
                    PendingKind::WheelDiameter,
                    c::Command::ApplyWheelDiameter {
                        generation,
                        expected_mm: self
                            .calibration
                            .state
                            .starting_diameter_mm
                            .ok_or(Failure::InvalidState)?,
                        diameter_mm: self
                            .calibration
                            .state
                            .recommended_diameter_mm
                            .ok_or(Failure::InvalidState)?,
                        now_ms: now,
                    },
                );
            }
            Operation::ClearAppData => {
                self.clear_saved_app_data().map_err(store_failure)?;
                f::Completion::Unit
            }
            Operation::ExtendRidePause { session_id } => {
                self.extend_ride_pause(&session_id)?;
                f::Completion::Unit
            }
            Operation::EndRide { session_id } => {
                self.end_ride(&session_id)?;
                f::Completion::Unit
            }
            Operation::AnnouncementHistory => {
                let entries = self.policy.announcement_history().cloned().collect();
                return Ok(Dispatch::Complete(Box::new(
                    f::Completion::AnnouncementHistory(entries),
                )));
            }
            Operation::OpenVoiceSettings => return self.open_voice_settings(owner),
            Operation::TestAnnouncement { kind } => return self.test_announcement(owner, kind),
            Operation::AddRideMarker {
                session_id,
                operation_id,
            } => {
                let active = self
                    .policy
                    .active
                    .as_ref()
                    .filter(|a| a.saved)
                    .ok_or(Failure::InvalidState)?;
                active
                    .session
                    .as_ref()
                    .filter(|s| s.session_id == session_id)
                    .ok_or(Failure::InvalidState)?;
                let elapsed = active.session_elapsed_offset.saturating_add(
                    now.saturating_sub(active.session_start.ok_or(Failure::InvalidState)?),
                );
                let capture = self.policy.settings.location_recording_enabled
                    && (self.policy.foreground
                        || (self.policy.location_background
                            && self.policy.location_authorization
                                == os::LocationAuthorization::Authorized))
                    && matches!(
                        self.policy.location_authorization,
                        os::LocationAuthorization::Authorized
                            | os::LocationAuthorization::ForegroundOnly
                    );
                let (marker, boundary) = self
                    .runtime
                    .save_ride_marker(&operation_id, elapsed, epoch, capture)
                    .map_err(|e| match e {
                        float_view_application_runtime::RuntimeError::Persistence(
                            float_view_application_runtime::session::WriterError::InvalidInput,
                        ) => Failure::InvalidRequest,
                        _ => Failure::Unavailable,
                    })?;
                self.diagnostics.event(
                    now,
                    epoch,
                    "ride_marker",
                    serde_json::json!({"sequence":marker.sequence,"elapsed_ms":marker.elapsed_ms}),
                    true,
                );
                self.diagnostics.capture(now, epoch, "ride_marker", true);
                self.store
                    .apply_session_marker(&session_id, &boundary)
                    .map_err(store_failure)?;
                let session = self.store.session(&session_id).map_err(store_failure)?;
                let boundary = p::boundary(&session);
                self.policy
                    .active
                    .as_mut()
                    .ok_or(Failure::InvalidState)?
                    .session = Some(session);
                self.refresh_boards().map_err(store_failure)?;
                f::Completion::RideMarker { marker, boundary }
            }
            Operation::RecoverPermission { permission, action } => {
                return self.recover_permission(owner, permission, action, PendingKind::Permission);
            }
            Operation::RequestBluetoothPermission => {
                return self.request_ui(owner, PendingKind::Bluetooth);
            }
            Operation::RequestLocationPermission => {
                return self.request_ui(owner, PendingKind::Location);
            }
            Operation::OpenLocationSettings => {
                return self.request_ui(owner, PendingKind::Settings);
            }
            Operation::Scan { timeout_ms } => {
                self.start_scan(timeout_ms)?;
                f::Completion::Unit
            }
            Operation::Connect { device_id, saved } => {
                crate::policy::checked_device(&device_id, None)?;
                self.cancel_manual_auto_connect()?;
                self.connect(&device_id, saved)?;
                f::Completion::Unit
            }
            Operation::Disconnect => {
                self.cancel_auto_connect();
                self.stop_scan();
                self.disconnect("explicit_disconnect")?;
                f::Completion::Unit
            }
            Operation::SelectController { device_id, can_id } => {
                let a = self
                    .policy
                    .active
                    .as_ref()
                    .filter(|a| a.device.id == device_id)
                    .ok_or(Failure::InvalidState)?;
                if self.runtime.snapshot().application.phase != c::Phase::SelectingController
                    || !self
                        .runtime
                        .snapshot()
                        .application
                        .discovery
                        .candidates
                        .iter()
                        .any(|v| v.can_id == can_id)
                {
                    return Err(Failure::InvalidState);
                }
                if a.saved {
                    self.policy
                        .active
                        .as_mut()
                        .ok_or(Failure::InvalidState)?
                        .selected_can_id = Some(can_id);
                }
                self.runtime_command(Command::Application(c::Command::SelectController {
                    generation,
                    can_id,
                    now_ms: now,
                }))?;
                f::Completion::Unit
            }
            Operation::SetControl { control, enabled } => {
                let control = match control.as_str() {
                    "package" => c::mutation::BooleanControl::Package,
                    "flywheel" => c::mutation::BooleanControl::Flywheel,
                    "leds" => c::mutation::BooleanControl::Leds,
                    "headlights" => c::mutation::BooleanControl::Headlights,
                    _ => return Err(Failure::InvalidRequest),
                };
                return self.kernel_request(
                    owner,
                    PendingKind::Controls,
                    c::Command::SetControl {
                        generation,
                        control,
                        enabled,
                        now_ms: now,
                    },
                );
            }
            Operation::RemoteTilt { gesture_id, input } => {
                self.remote_tilt_input(owner, gesture_id, input)?;
                f::Completion::Unit
            }
            Operation::ClearFatalError => {
                return self.kernel_request(
                    owner,
                    PendingKind::Controls,
                    c::Command::ClearFatalError {
                        generation,
                        now_ms: now,
                    },
                );
            }
            Operation::ShutdownController => {
                self.cancel_manual_auto_connect()?;
                self.runtime_command(Command::Application(c::Command::ShutdownController {
                    generation,
                    now_ms: now,
                }))?;
                f::Completion::Unit
            }
            Operation::OpenBmsConfiguration => {
                return self.kernel_request(
                    owner,
                    PendingKind::BmsOpen,
                    c::Command::BmsConfiguration {
                        generation,
                        action: c::BmsConfigurationAction::Open,
                        now_ms: now,
                    },
                );
            }
            Operation::BmsConfigurationSchema {
                generation: expected,
            } => {
                let app = self.require_bms_configuration(expected)?;
                let profile = app.bms_configuration.ok_or(Failure::InvalidState)?;
                let identity = bms_configuration_identity(&app)?;
                let mut schema = schema(
                    self.runtime
                        .configuration_schema()
                        .ok_or(Failure::InvalidState)?,
                );
                for field in &mut schema.fields {
                    field.tunable = false;
                    field.max_string_bytes = profile.string_limit(&field.name);
                }
                f::Completion::BmsConfigurationSchema {
                    schema,
                    identity,
                    generation: expected,
                }
            }
            Operation::ReadBmsConfiguration {
                defaults,
                refresh,
                generation: expected,
            } => {
                let app = self.require_bms_configuration(expected)?;
                if !refresh && let Ok(result) = bms_configuration_result(&app, defaults, false) {
                    return Ok(Dispatch::Complete(Box::new(result)));
                }
                return self.kernel_request(
                    owner,
                    PendingKind::BmsRead(defaults),
                    c::Command::BmsConfiguration {
                        generation,
                        action: c::BmsConfigurationAction::Read { defaults },
                        now_ms: now,
                    },
                );
            }
            Operation::WriteBmsConfiguration {
                generation: expected,
                identity,
                revision,
                values,
            } => {
                self.require_bms_configuration(expected)?;
                return self.kernel_request(
                    owner,
                    PendingKind::BmsWrite,
                    c::Command::BmsConfiguration {
                        generation,
                        action: c::BmsConfigurationAction::Write {
                            version: identity.package_version,
                            fingerprint: identity.schema_fingerprint,
                            signature: identity.wire_signature,
                            revision,
                            values: codec_values(values),
                        },
                        now_ms: now,
                    },
                );
            }
            Operation::ConfigurationSchema => {
                if self.runtime.snapshot().application.standalone_bms {
                    return Err(Failure::InvalidState);
                }
                f::Completion::ConfigurationSchema(schema(
                    self.runtime
                        .configuration_schema()
                        .ok_or(Failure::InvalidState)?,
                ))
            }
            Operation::RefreshTune => {
                return self.kernel_request(
                    owner,
                    PendingKind::RefreshTune,
                    c::Command::RefreshTune {
                        generation,
                        now_ms: now,
                    },
                );
            }
            Operation::OpenConfiguration => {
                let app = self.runtime.snapshot().application;
                if app.standalone_bms {
                    return Err(Failure::Unavailable);
                }
                if app.configuration.availability == c::configuration::Availability::Deferred {
                    return self.kernel_request(
                        owner,
                        PendingKind::Open,
                        c::Command::OpenConfiguration {
                            generation,
                            now_ms: now,
                        },
                    );
                }
                f::Completion::ConfigurationSummary(p::configuration(&app))
            }
            Operation::ReadConfiguration { defaults, refresh } => {
                if self.runtime.snapshot().application.standalone_bms
                    || self.runtime.configuration_schema().is_none()
                {
                    return Err(Failure::InvalidState);
                }
                if !defaults && !self.runtime.current_configuration_allowed(now) {
                    return Err(Failure::InvalidState);
                }
                if !refresh {
                    self.policy
                        .active
                        .as_ref()
                        .filter(|a| a.state == os::LinkState::Ready)
                        .ok_or(Failure::InvalidState)?;
                    let config = self.runtime.snapshot().application.configuration;
                    let retained = if defaults {
                        config.defaults
                    } else {
                        config.current
                    };
                    if retained.is_some() {
                        return Ok(Dispatch::Complete(Box::new(
                            self.configuration_result(defaults)?,
                        )));
                    }
                }
                return self.kernel_request(
                    owner,
                    PendingKind::Read(defaults),
                    c::Command::ReadConfiguration {
                        generation,
                        defaults,
                        now_ms: now,
                    },
                );
            }
            Operation::WriteConfiguration {
                package_version,
                fingerprint,
                signature,
                revision,
                values,
            } => {
                return self.kernel_request(
                    owner,
                    PendingKind::Write,
                    c::Command::WriteConfiguration {
                        generation,
                        mutation: c::mutation::ConfigurationMutation::Write,
                        package_version,
                        fingerprint,
                        wire_signature: signature,
                        base_revision: revision,
                        values: codec_values(values),
                        now_ms: now,
                    },
                );
            }
            Operation::PreviewTune {
                observation_id,
                page,
            } => {
                let mut source = self.checked_observation(now, &observation_id)?;
                let layout = self
                    .runtime
                    .observation_schema()
                    .ok_or(Failure::InvalidState)?;
                let mut all_fields = schema(layout)
                    .fields
                    .into_iter()
                    .filter(|field| field.tunable)
                    .peekable();
                let fields: Vec<_> = all_fields
                    .by_ref()
                    .skip(usize::from(page) * 32)
                    .take(32)
                    .collect();
                if fields.is_empty() {
                    return Err(Failure::InvalidRequest);
                }
                let more = all_fields.peek().is_some();
                let mut values = BTreeMap::new();
                for field in &fields {
                    let v = source
                        .values
                        .remove(&field.name)
                        .ok_or(Failure::InvalidState)?;
                    values.insert(
                        field.name.clone(),
                        match v {
                            store::TuneValue::Double(v) => f::ConfigurationValue::Double(v),
                            store::TuneValue::Integer(v) => f::ConfigurationValue::Integer(v),
                            store::TuneValue::Boolean(v) => f::ConfigurationValue::Boolean(v),
                            store::TuneValue::String(v) => f::ConfigurationValue::String(v),
                        },
                    );
                }
                f::Completion::TunePreview {
                    fields,
                    values,
                    more,
                }
            }
            Operation::SaveObservedTune {
                observation_id,
                name,
                description,
            } => {
                let source = self.checked_observation(now, &observation_id)?;
                let layout = self
                    .runtime
                    .observation_schema()
                    .ok_or(Failure::InvalidState)?;
                let saved = self
                    .store
                    .create_tune(
                        &name,
                        description.as_deref(),
                        &source.identity,
                        &source.values,
                        layout,
                        epoch,
                    )
                    .map_err(store_failure)?;
                f::Completion::Tune(tune(&saved)?)
            }
            Operation::OverwriteObservedTune {
                observation_id,
                id,
                revision,
            } => {
                let source = self.checked_observation(now, &observation_id)?;
                let existing = self.store.tune(&id).map_err(store_failure)?;
                if existing.revision != revision {
                    return Err(Failure::Conflict);
                }
                if !existing.identity.compatible_with(&source.identity) {
                    return Err(Failure::InvalidState);
                }
                let layout = self
                    .runtime
                    .observation_schema()
                    .ok_or(Failure::InvalidState)?;
                let saved = self
                    .store
                    .update_tune(
                        &id,
                        revision,
                        &existing.name,
                        existing.description.as_deref(),
                        &source.values,
                        layout,
                        epoch,
                    )
                    .map_err(store_failure)?;
                f::Completion::Tune(tune(&saved)?)
            }
            Operation::ListTunes {
                observed,
                identity,
                limit,
                cursor,
            } => {
                let source = observed.then(|| self.observed_tune(now)).transpose()?;
                let filter = identity.map(identity_store);
                let page = self
                    .store
                    .tunes_filtered(
                        source.as_ref().map(|s| &s.identity).or(filter.as_ref()),
                        limit,
                        cursor.as_deref(),
                    )
                    .map_err(store_failure)?;
                let observation = source.map(|source| f::TuneObservation {
                    id: source.id,
                    matching_ids: page
                        .items
                        .iter()
                        .filter(|t| t.values == source.values)
                        .map(|t| t.configuration_id.clone())
                        .collect(),
                });
                f::Completion::Tunes(f::TunePage {
                    observation,
                    items: page.items.iter().map(tune).collect::<Result<_, _>>()?,
                    next_cursor: page.next_cursor,
                })
            }
            Operation::GetTune { id } => {
                f::Completion::Tune(tune(&self.store.tune(&id).map_err(store_failure)?)?)
            }
            Operation::CreateTune {
                name,
                description,
                identity,
                revision,
                values,
            } => {
                self.validate_configuration_source(&identity, revision)?;
                let schema = self
                    .runtime
                    .configuration_schema()
                    .ok_or(Failure::InvalidState)?;
                f::Completion::Tune(tune(
                    &self
                        .store
                        .create_tune(
                            &name,
                            description.as_deref(),
                            &identity_store(identity),
                            &store_values(values),
                            schema,
                            epoch,
                        )
                        .map_err(store_failure)?,
                )?)
            }
            Operation::UpdateTune {
                id,
                revision,
                name,
                description,
                values,
            } => {
                let existing = self.store.tune(&id).map_err(store_failure)?;
                if existing.revision != revision {
                    return Err(Failure::Conflict);
                }
                let values = store_values(values);
                if existing.values != values {
                    let actual = self
                        .runtime
                        .snapshot()
                        .application
                        .configuration
                        .identity
                        .ok_or(Failure::InvalidState)?;
                    if !existing.identity.compatible_with(&store::TuneIdentity {
                        package_name: "refloat".into(),
                        package_version: actual.package_version,
                        schema_fingerprint: actual.fingerprint,
                        wire_signature: actual.wire_signature,
                    }) {
                        return Err(Failure::InvalidState);
                    }
                }
                let schema = self
                    .runtime
                    .observation_schema()
                    .ok_or(Failure::InvalidState)?;
                f::Completion::Tune(tune(
                    &self
                        .store
                        .update_tune(
                            &id,
                            revision,
                            &name,
                            description.as_deref(),
                            &values,
                            schema,
                            epoch,
                        )
                        .map_err(store_failure)?,
                )?)
            }
            Operation::DeleteTune { id, revision } => {
                self.store
                    .delete_tune(&id, revision)
                    .map_err(store_failure)?;
                f::Completion::Unit
            }
            Operation::ApplyTune {
                id,
                revision,
                base_revision,
            } => {
                let tune = self.store.tune(&id).map_err(store_failure)?;
                if tune.revision != revision {
                    return Err(Failure::Conflict);
                }
                let schema = self
                    .runtime
                    .configuration_schema()
                    .ok_or(Failure::InvalidState)?;
                store::validate_tune_values(&tune.identity, &tune.values, schema)
                    .map_err(store_failure)?;
                let configuration = self.runtime.snapshot().application.configuration;
                let actual = configuration.identity.ok_or(Failure::InvalidState)?;
                if !tune.identity.compatible_with(&store::TuneIdentity {
                    package_name: "refloat".into(),
                    package_version: actual.package_version.clone(),
                    schema_fingerprint: actual.fingerprint.clone(),
                    wire_signature: actual.wire_signature,
                }) {
                    return Err(Failure::InvalidState);
                }
                let values = configuration.current.ok_or(Failure::InvalidState)?;
                if values.revision != base_revision {
                    return Err(Failure::Conflict);
                }
                let values = merge_tune_values(values.values, tune.values);
                return self.kernel_request(
                    owner,
                    PendingKind::Write,
                    c::Command::WriteConfiguration {
                        generation,
                        mutation: c::mutation::ConfigurationMutation::TuneApply,
                        package_version: actual.package_version,
                        fingerprint: actual.fingerprint,
                        wire_signature: actual.wire_signature,
                        base_revision,
                        values,
                        now_ms: now,
                    },
                );
            }
            Operation::UpdateSavedBoard { id, revision, name } => {
                let b = self
                    .store
                    .update_board(&id, revision, name.as_deref())
                    .map_err(store_failure)?;
                self.refresh_boards().map_err(store_failure)?;
                f::Completion::SavedBoard(self.board_facts(&b).map_err(store_failure)?)
            }
            Operation::DeleteSavedBoard { id } => {
                if self
                    .policy
                    .active
                    .as_ref()
                    .is_some_and(|a| a.board.as_ref().is_some_and(|b| b.saved_device_id == id))
                {
                    return Err(Failure::InvalidState);
                }
                if !self.store.forget_board(&id).map_err(store_failure)? {
                    return Ok(Dispatch::Complete(Box::new(f::Completion::Unit)));
                }
                self.policy.settings = self.store.settings().map_err(store_failure)?;
                self.refresh_boards().map_err(store_failure)?;
                self.step_auto_connect()?;
                f::Completion::Unit
            }
            Operation::UpdateSettings {
                revision,
                patch_json,
            } => {
                let patch: serde_json::Value =
                    serde_json::from_str(&patch_json).map_err(|_| Failure::InvalidRequest)?;
                if revision != self.policy.settings.revision {
                    return Err(Failure::Conflict);
                }
                if patch
                    .get("announcements")
                    .and_then(|v| v.get("lowerOtherAudio"))
                    .and_then(|v| v.as_bool())
                    == Some(false)
                    && self.policy.announcements.audio.lowering_control
                        != crate::announcements::Lowering::Adjustable
                {
                    return Err(Failure::Unavailable);
                }
                let previous = self.policy.settings.announcements.clone();
                let previous_polling = (
                    self.policy.settings.idle_probe_interval_ms,
                    self.policy.settings.post_ride_tail_ms,
                );
                self.policy.settings = self
                    .store
                    .update_settings(revision, &patch_json)
                    .map_err(store_failure)?;
                if patch
                    .get("autoConnectSavedDeviceId")
                    .is_some_and(serde_json::Value::is_null)
                {
                    self.cancel_auto_connect();
                }
                let mut current = self.policy.settings.announcements.clone();
                if current.notifications_enabled && !previous.notifications_enabled {
                    let _ = self
                        .policy
                        .exchange
                        .push(crate::os::Effect::RequestAnnouncementAccess);
                }
                current.notifications_enabled = previous.notifications_enabled;
                current.volume_percent = previous.volume_percent;
                current.lower_other_audio = previous.lower_other_audio;
                if current.footpad_enabled != previous.footpad_enabled
                    || current.footpad_delay_seconds != previous.footpad_delay_seconds
                {
                    self.policy.announcements.reset_footpads();
                }
                if current != previous {
                    self.cancel_speech(crate::announcements::Outcome::Interrupted);
                }
                self.step_announcements()?;
                let polling = (
                    self.policy.settings.idle_probe_interval_ms,
                    self.policy.settings.post_ride_tail_ms,
                );
                if self.policy.active.is_some() && polling != previous_polling {
                    self.runtime_command(Command::Application(c::Command::UpdateSettings {
                        generation,
                        settings: c::telemetry::Settings::new(polling.0, polling.1)
                            .map_err(|_| Failure::InvalidRequest)?,
                        now_ms: now,
                    }))?;
                }
                self.location_eligibility()?;
                self.step_auto_connect()?;
                f::Completion::Settings(p::settings(&self.policy.settings))
            }
            Operation::GetProfile { id } => {
                f::Completion::Profile(profile(&self.store.profile(&id).map_err(store_failure)?)?)
            }
            Operation::UpdateProfile {
                id,
                revision,
                patch_json,
            } => {
                let value = self
                    .store
                    .update_profile(&id, revision, &patch_json, epoch)
                    .map_err(store_failure)?;
                if self
                    .policy
                    .active
                    .as_ref()
                    .and_then(|a| a.board.as_ref())
                    .is_some_and(|b| b.saved_device_id == id)
                    && self.runtime.snapshot().session_attached
                {
                    self.runtime_command(Command::ProfileChanged {
                        saved_device_id: id,
                        revision: value.revision,
                        values_json: serde_json::to_string(&value.values)
                            .map_err(|_| Failure::Internal)?,
                        at_ms: epoch,
                    })?;
                }
                self.refresh_boards().map_err(store_failure)?;
                f::Completion::Profile(profile(&value)?)
            }
            Operation::ListSessions {
                history_id,
                limit,
                cursor,
                completed_only,
            } => {
                let page = self
                    .store
                    .sessions(
                        history_id.as_deref(),
                        limit,
                        cursor.as_deref(),
                        completed_only,
                    )
                    .map_err(store_failure)?;
                f::Completion::Sessions(f::SessionPage {
                    items: page.items.iter().map(p::session).collect(),
                    next_cursor: page.next_cursor,
                })
            }
            Operation::GetSession { id } => {
                let value = self.store.session(&id).map_err(store_failure)?;
                f::Completion::Session(f::SessionSource {
                    summary: p::session(&value),
                    boundary: p::boundary(&value),
                    path: self
                        .store
                        .session_path(&id)
                        .map_err(store_failure)?
                        .to_str()
                        .ok_or(Failure::Internal)?
                        .into(),
                })
            }
            Operation::DeleteSession { id } => {
                self.store.delete_session(&id).map_err(store_failure)?;
                self.refresh_boards().map_err(store_failure)?;
                f::Completion::Unit
            }
            Operation::GetMaintenance => f::Completion::Maintenance(
                self.store
                    .maintenance()
                    .map_err(store_failure)?
                    .as_ref()
                    .map(p::maintenance),
            ),
            Operation::ResumeMaintenance { id } => {
                f::Completion::Maintenance(Some(p::maintenance(
                    &self
                        .store
                        .resume_batch(&id)
                        .map_err(|_| Failure::InvalidState)?,
                )))
            }
            Operation::CancelMaintenance { id } => f::Completion::Maintenance(Some(
                p::maintenance(&self.cancel_maintenance(&id, epoch).map_err(store_failure)?),
            )),
            Operation::BeginAppImport { .. }
            | Operation::ExportSession { .. }
            | Operation::WriteTransfer { .. }
            | Operation::ReadTransfer { .. }
            | Operation::BeginImport { .. }
            | Operation::FinishImport { .. }
            | Operation::CleanupTransfer { .. } => return Err(Failure::InvalidRequest),
        };
        self.changed()?;
        Ok(Dispatch::Complete(Box::new(result)))
    }
    fn checked_observation(&self, now: u64, id: &str) -> Result<ObservedTune, Failure> {
        let source = self.observed_tune(now)?;
        if source.id != id {
            return Err(Failure::InvalidState);
        }
        Ok(source)
    }

    // Observation is local only. Never promote a bundled decoder to an editor identity.
    fn observed_tune(&self, now: u64) -> Result<ObservedTune, Failure> {
        let app = self.runtime.snapshot().application;
        let config = &app.configuration;
        if app.standalone_bms
            || app.phase != c::Phase::Ready
            || config.pending.is_some()
            || !self.runtime.current_configuration_allowed(now)
            || !self
                .policy
                .active
                .as_ref()
                .is_some_and(|a| a.state == os::LinkState::Ready)
        {
            return Err(Failure::InvalidState);
        }
        let schema = self
            .runtime
            .observation_schema()
            .ok_or(Failure::InvalidState)?;
        let current = config.current.as_ref().ok_or(Failure::InvalidState)?;
        let package_version = if let Some(identity) = &config.identity {
            identity.package_version.clone()
        } else {
            let version = config
                .observation_version
                .ok_or(Failure::InvalidState)?
                .to_string();
            // Early 1.0 firmware reports no patch. Resolve it only from the audited layout.
            if version == "1.0" {
                c::compatibility::audited_configuration_version(
                    &version,
                    "",
                    &schema.fingerprint,
                    schema.wire_signature,
                )
                .ok_or(Failure::InvalidState)?
                .to_owned()
            } else {
                version
            }
        };
        let current_values: BTreeMap<_, _> = current.values.iter().map(|(k, v)| (k, v)).collect();
        let mut values = BTreeMap::new();
        for field in &schema.fields {
            if store::is_tune_field(&field.name, schema) {
                let v = current_values
                    .get(&field.name)
                    .ok_or(Failure::InvalidState)?;
                values.insert(field.name.clone(), value(v));
            }
        }
        if values.is_empty() {
            return Err(Failure::InvalidState);
        }
        Ok(ObservedTune {
            id: format!("{}-{}", app.generation.0, current.revision),
            identity: store::TuneIdentity {
                package_name: "refloat".into(),
                package_version,
                schema_fingerprint: schema.fingerprint.clone(),
                wire_signature: schema.wire_signature,
            },
            values: store_values(values),
        })
    }

    pub(crate) fn validate_configuration_source(
        &self,
        identity: &f::ConfigurationIdentity,
        revision: u64,
    ) -> Result<(), Failure> {
        let config = self.runtime.snapshot().application.configuration;
        let actual = config.identity.ok_or(Failure::InvalidState)?;
        if actual.package_name != "refloat"
            || identity.package_name != "refloat"
            || identity.package_version != actual.package_version
            || identity.schema_fingerprint != actual.fingerprint
            || identity.wire_signature != actual.wire_signature
        {
            return Err(Failure::InvalidState);
        }
        if (!self
            .runtime
            .current_configuration_allowed(self.policy.exchange.now)
            || config
                .current
                .as_ref()
                .is_none_or(|v| v.revision != revision))
            && config
                .defaults
                .as_ref()
                .is_none_or(|v| v.revision != revision)
        {
            return Err(Failure::Conflict);
        }
        Ok(())
    }
    fn request_ui(&mut self, owner: u64, kind: PendingKind) -> Result<Dispatch, Failure> {
        use crate::permissions::{Action, Id};
        let permission = if kind == PendingKind::Bluetooth {
            if self
                .permission_rows()
                .iter()
                .any(|r| r.permission == Id::Bluetooth)
            {
                Id::Bluetooth
            } else {
                Id::Location
            }
        } else {
            self.location_recovery_row()
                .map(|r| r.permission)
                .unwrap_or(Id::Location)
        };
        let row = self
            .permission_rows()
            .into_iter()
            .find(|r| r.permission == permission)
            .ok_or(Failure::Unavailable)?;
        if row.action != Some(Action::RequestPermission) && kind != PendingKind::Settings {
            return Ok(Dispatch::Complete(Box::new(
                if kind == PendingKind::Bluetooth {
                    f::Completion::Bluetooth(self.bluetooth_facts())
                } else {
                    f::Completion::Location(self.location_facts())
                },
            )));
        }
        let action = if kind == PendingKind::Settings {
            Action::OpenSettings
        } else {
            row.action.ok_or(Failure::InvalidState)?
        };
        self.recover_permission(owner, permission, action, kind)
    }
    fn recover_permission(
        &mut self,
        owner: u64,
        permission: crate::permissions::Id,
        action: crate::permissions::Action,
        kind: PendingKind,
    ) -> Result<Dispatch, Failure> {
        if self.policy.permission_presentation.is_some()
            || self
                .pending
                .values()
                .any(|p| p.kind == PendingKind::VoiceSettings)
        {
            return Err(Failure::Conflict);
        }
        let row = self
            .permission_rows()
            .into_iter()
            .find(|r| r.permission == permission)
            .ok_or(Failure::InvalidState)?;
        let denied_notification_settings = permission == crate::permissions::Id::Notifications
            && row.status == crate::permissions::Status::Denied
            && action == crate::permissions::Action::OpenSettings;
        if row.action != Some(action) && !denied_notification_settings {
            return Err(Failure::InvalidState);
        }
        if !self.policy.foreground {
            return Err(Failure::Unavailable);
        }
        const PERMISSION_MS: u64 = 30_000;
        let (id, reply) = self.add_pending(owner, kind, PERMISSION_MS)?;
        self.policy.permission_presentation = Some((
            id,
            permission,
            self.policy.exchange.now.saturating_add(PERMISSION_MS),
        ));
        self.policy.exchange.push(os::Effect::RecoverPermission {
            id,
            permission,
            action,
        })?;
        self.changed()?;
        Ok(reply)
    }
    fn open_voice_settings(&mut self, owner: u64) -> Result<Dispatch, Failure> {
        if !self.policy.foreground || !self.policy.announcements.audio.voice_settings_available {
            return Err(Failure::Unavailable);
        }
        if self.policy.permission_presentation.is_some()
            || self
                .pending
                .values()
                .any(|p| p.kind == PendingKind::VoiceSettings)
        {
            return Err(Failure::Conflict);
        }
        const VOICE_SETTINGS_MS: u64 = 5_000;
        let (id, reply) = self.add_pending(owner, PendingKind::VoiceSettings, VOICE_SETTINGS_MS)?;
        if let Err(error) = self.policy.exchange.push(os::Effect::OpenVoiceSettings {
            id,
            expires_at_ms: self.policy.exchange.now.saturating_add(VOICE_SETTINGS_MS),
        }) {
            self.finish_pending(id, Err(error.clone()));
            return Err(error);
        }
        Ok(reply)
    }
    pub(crate) fn complete_voice_settings(&mut self, id: u64, success: bool) {
        if self
            .pending
            .get(&id)
            .is_some_and(|p| p.kind == PendingKind::VoiceSettings)
        {
            self.finish_pending(
                id,
                if success {
                    Ok(f::Completion::Unit)
                } else {
                    Err(Failure::Unavailable)
                },
            );
        }
    }
    fn add_pending(
        &mut self,
        owner: u64,
        kind: PendingKind,
        timeout: u64,
    ) -> Result<(u64, Dispatch), Failure> {
        let id = self.policy.exchange.id()?;
        let (sender, receiver) = oneshot::channel();
        self.pending.insert(
            id,
            Pending {
                owner,
                kind,
                deadline: self.policy.exchange.now.saturating_add(timeout),
                diagnostic_kind: None,
                started_ms: self.policy.exchange.now,
                application_generation: self.runtime.snapshot().application.generation.0,
                sender,
            },
        );
        self.arm_timer(crate::policy::Timer::Request(id), timeout, None)?;
        Ok((id, Dispatch::Pending(receiver, timeout)))
    }
    pub(crate) fn board_request_pending(&self) -> bool {
        self.pending
            .values()
            .any(|p| p.kind.board_timeout_ms().is_some())
    }

    fn kernel_request(
        &mut self,
        owner: u64,
        kind: PendingKind,
        command: c::Command,
    ) -> Result<Dispatch, Failure> {
        if matches!(
            command,
            c::Command::WriteConfiguration { .. } | c::Command::ReadConfiguration { .. }
        ) {
            self.record_configuration_contents(Some(&command));
        }
        let context = self.operation_context(&command);
        let timeout = kind.board_timeout_ms().ok_or(Failure::Internal)?;
        if self.board_request_pending() {
            if let Some(mut context) = context {
                if let Some((&id, pending)) = self
                    .pending
                    .iter()
                    .find(|(_, p)| p.diagnostic_kind.is_some())
                {
                    context["blocking_operation"] = serde_json::json!(id);
                    context["blocking_kind"] = serde_json::json!(pending.diagnostic_kind);
                }
                self.operation_event(context, "rejected", Some("service_busy"));
            }
            return Err(Failure::InvalidState);
        }
        let (id, reply) = self.add_pending(owner, kind, timeout)?;
        self.pending
            .get_mut(&id)
            .expect("new pending")
            .diagnostic_kind = crate::diagnostics::operations::operation_kind(&command);
        if let Some(mut context) = context {
            context["operation"] = serde_json::json!(id);
            self.operation_event(context, "submitted", None);
        }
        if let Err(error) = self.runtime_command(Command::Application(command)) {
            self.finish_pending(id, Err(error.clone()));
            return Err(error);
        }
        self.complete_configuration();
        self.changed()?;
        Ok(reply)
    }
    pub(crate) fn timeout_operation(&mut self, id: u64) -> Result<(), Failure> {
        let expired_write = self
            .pending
            .get(&id)
            .filter(|p| p.kind == PendingKind::Write)
            .map(|p| c::Command::ExpireConfigurationWrite {
                generation: c::Generation(p.application_generation),
                started_ms: p.started_ms,
                now_ms: self.policy.exchange.now,
            });
        self.record_operation_timeout(id);
        self.finish_pending(id, Err(Failure::Unavailable));
        // Process expiry before the OS fact that could release a queued write.
        if let Some(command) = expired_write {
            self.runtime_command(Command::Application(command))?;
        }
        Ok(())
    }

    pub(crate) fn finish_pending(&mut self, id: u64, result: Result<f::Completion, Failure>) {
        if let Some(pending) = self.pending.remove(&id) {
            if let Some(kind) = pending.diagnostic_kind {
                let application_generation = pending.application_generation;
                let facts = serde_json::json!({"kind":kind,"operation":id,
                    "application_generation":application_generation,
                    "duration_ms":self.policy.exchange.now.saturating_sub(pending.started_ms)});
                let outcome = if result.is_ok() {
                    "completed"
                } else {
                    "failed"
                };
                // Public failure codes are a closed enum; retain them alongside causal events.
                let mut facts = facts;
                if let Err(error) = &result {
                    facts["code"] = serde_json::json!(error);
                }
                self.operation_event(facts, outcome, None);
            }
            self.cancel_timer(crate::policy::Timer::Request(id));
            let _ = pending.sender.send(result);
        }
    }
    pub(crate) fn complete_ui(&mut self, id: u64, success: bool) {
        if self
            .policy
            .permission_presentation
            .is_none_or(|(active, _, _)| active != id)
        {
            return;
        }
        self.policy.permission_presentation = None;
        if let Some(p) = self.pending.get(&id) {
            let result = if !success {
                Err(Failure::Unavailable)
            } else {
                match p.kind {
                    PendingKind::Permission => {
                        Ok(f::Completion::Permissions(self.permission_rows()))
                    }
                    PendingKind::Bluetooth => Ok(f::Completion::Bluetooth(self.bluetooth_facts())),
                    PendingKind::Location | PendingKind::Settings => {
                        Ok(f::Completion::Location(self.location_facts()))
                    }
                    _ => return,
                }
            };
            self.finish_pending(id, result);
        }
    }
    pub(crate) fn complete_calibration_start(&mut self) -> Result<(), Failure> {
        let runtime = self.runtime.snapshot().application;
        if runtime.wheel_diameter.reading {
            return Ok(());
        }
        let pending = self.pending.iter().find_map(|(id, p)| match p.kind {
            PendingKind::CalibrationStart { manual_diameter_mm } => {
                Some((*id, p.application_generation, manual_diameter_mm))
            }
            _ => None,
        });
        if let Some((id, generation, manual_diameter_mm)) = pending {
            let result = if runtime.generation.0 != generation
                || runtime.phase != c::Phase::Ready
                || !self
                    .policy
                    .active
                    .as_ref()
                    .is_some_and(|a| a.state == os::LinkState::Ready)
            {
                Err(Failure::InvalidState)
            } else if !matches!(
                self.policy.location_authorization,
                os::LocationAuthorization::Authorized | os::LocationAuthorization::ForegroundOnly
            ) {
                Err(Failure::PermissionRequired)
            } else if let Some(mm) = runtime.wheel_diameter.current_mm.or(manual_diameter_mm) {
                self.calibration
                    .start(self.policy.exchange.now, generation, mm);
                self.location_eligibility()?;
                Ok(f::Completion::Unit)
            } else {
                Err(Failure::Unavailable)
            };
            self.finish_pending(id, result);
        }
        Ok(())
    }

    pub(crate) fn complete_mutation(&mut self, success: bool) {
        if let Some((&id, p)) = self.pending.iter().find(|(_, p)| {
            matches!(
                p.kind,
                PendingKind::WheelDiameter | PendingKind::Controls | PendingKind::Write
            )
        }) {
            let result = if !success {
                Err(Failure::Unavailable)
            } else {
                match p.kind {
                    PendingKind::WheelDiameter => {
                        self.calibration.state.status = "applied".into();
                        Ok(f::Completion::Unit)
                    }
                    PendingKind::Controls => p::controls(&self.runtime.snapshot().application)
                        .map(f::Completion::Controls)
                        .ok_or(Failure::InvalidState),
                    _ => self.configuration_result(false),
                }
            };
            self.finish_pending(id, result);
        }
    }
    fn configuration_result(&self, defaults: bool) -> Result<f::Completion, Failure> {
        let state = self.runtime.snapshot().application.configuration;
        let loaded = if defaults {
            state.defaults
        } else {
            state.current
        }
        .ok_or(Failure::Unavailable)?;
        Ok(f::Completion::ConfigurationValues(f::ConfigurationValues {
            revision: loaded.revision,
            source: p::camel(loaded.source),
            values: loaded
                .values
                .into_iter()
                .map(|(k, v)| (k, value(&v)))
                .collect(),
        }))
    }
    pub(crate) fn complete_configuration(&mut self) {
        let app = self.runtime.snapshot().application;
        self.sample_configuration(&app);
        self.record_current_tune(&app);
        if app.configuration.pending.is_some() {
            return;
        }
        if let Some((id, result)) = self.pending.iter().find_map(|(&id, pending)| {
            let result = match pending.kind {
                PendingKind::RefreshTune => app
                    .configuration
                    .current
                    .as_ref()
                    .map(|_| f::Completion::Unit)
                    .ok_or(Failure::Unavailable),
                PendingKind::Read(defaults) => self.configuration_result(defaults),
                PendingKind::Open => app
                    .configuration
                    .identity
                    .as_ref()
                    .filter(|_| {
                        !app.configuration.current_mode_allowed
                            || app.configuration.current.is_some()
                    })
                    .map(|_| f::Completion::ConfigurationSummary(p::configuration(&app)))
                    .ok_or(Failure::Unavailable),
                PendingKind::BmsOpen => p::bms_configuration(&app)
                    .filter(|summary| summary.summary.schema_fingerprint.is_some())
                    .map(f::Completion::BmsConfigurationSummary)
                    .ok_or(Failure::Unavailable),
                PendingKind::BmsRead(defaults) => bms_configuration_result(&app, defaults, false),
                PendingKind::BmsWrite => bms_configuration_result(&app, false, true),
                _ => return None,
            };
            Some((
                id,
                if pending.application_generation == app.generation.0 {
                    result
                } else {
                    Err(Failure::Unavailable)
                },
            ))
        }) {
            self.finish_pending(id, result);
        }
    }
    fn require_bms_configuration(&self, generation: u64) -> Result<c::Snapshot, Failure> {
        let app = self.runtime.snapshot().application;
        if app.generation.0 != generation || p::bms_configuration(&app).is_none() {
            return Err(Failure::InvalidState);
        }
        Ok(app)
    }
    pub(crate) fn fail_kernel_requests(&mut self, reason: &'static str) {
        let ids: Vec<_> = self
            .pending
            .iter()
            .filter(|(_, p)| p.kind.board_timeout_ms().is_some())
            .map(|(id, _)| *id)
            .collect();
        for id in ids {
            self.cancel_operation(id, reason);
            self.finish_pending(id, Err(Failure::Unavailable));
        }
    }
    pub fn disconnect_client(&mut self, owner: u64) {
        self.speech_client_disconnected(owner);
        self.disconnect_remote_tilt_client(owner);
        let ids: Vec<_> = self
            .pending
            .iter()
            .filter(|(_, p)| p.owner == owner)
            .map(|(id, _)| *id)
            .collect();
        for id in ids {
            self.cancel_operation(id, "client_disconnected");
            self.finish_pending(id, Err(Failure::Unavailable));
        }
        self.disconnect_file_client(owner);
    }
}
struct ObservedTune {
    id: String,
    identity: store::TuneIdentity,
    values: store::TuneValues,
}

fn identity_store(i: f::ConfigurationIdentity) -> store::TuneIdentity {
    store::TuneIdentity {
        package_name: i.package_name,
        package_version: i.package_version,
        schema_fingerprint: i.schema_fingerprint,
        wire_signature: i.wire_signature,
    }
}
fn store_values(v: BTreeMap<String, f::ConfigurationValue>) -> store::TuneValues {
    v.into_iter()
        .map(|(k, v)| {
            (
                k,
                match v {
                    f::ConfigurationValue::Double(v) => store::TuneValue::Double(v),
                    f::ConfigurationValue::Integer(v) => store::TuneValue::Integer(v),
                    f::ConfigurationValue::Boolean(v) => store::TuneValue::Boolean(v),
                    f::ConfigurationValue::String(v) => store::TuneValue::String(v),
                },
            )
        })
        .collect()
}
fn merge_tune_values(
    current: c::configuration_codec::ConfigurationValues,
    tune: store::TuneValues,
) -> c::configuration_codec::ConfigurationValues {
    // ConfigurationValues is a sequence; merge by name before encoding so each
    // field appears once and the board's non-Tune settings remain intact.
    let mut merged: BTreeMap<_, _> = current.into_iter().collect();
    merged.extend(tune.into_iter().map(|(name, value)| {
        (
            name,
            match value {
                store::TuneValue::Double(value) => {
                    c::configuration_codec::ConfigurationValue::Decimal(value)
                }
                store::TuneValue::Integer(value) => {
                    c::configuration_codec::ConfigurationValue::Integer(value)
                }
                store::TuneValue::Boolean(value) => {
                    c::configuration_codec::ConfigurationValue::Boolean(value)
                }
                store::TuneValue::String(value) => {
                    c::configuration_codec::ConfigurationValue::String(value)
                }
            },
        )
    }));
    merged.into_iter().collect()
}

fn codec_values(
    v: BTreeMap<String, f::ConfigurationValue>,
) -> c::configuration_codec::ConfigurationValues {
    v.into_iter()
        .map(|(k, v)| {
            (
                k,
                match v {
                    f::ConfigurationValue::Double(v) => {
                        c::configuration_codec::ConfigurationValue::Decimal(v)
                    }
                    f::ConfigurationValue::Integer(v) => {
                        c::configuration_codec::ConfigurationValue::Integer(v)
                    }
                    f::ConfigurationValue::Boolean(v) => {
                        c::configuration_codec::ConfigurationValue::Boolean(v)
                    }
                    f::ConfigurationValue::String(v) => {
                        c::configuration_codec::ConfigurationValue::String(v)
                    }
                },
            )
        })
        .collect()
}
fn value(v: &c::configuration_codec::ConfigurationValue) -> f::ConfigurationValue {
    match v {
        c::configuration_codec::ConfigurationValue::Decimal(v) => f::ConfigurationValue::Double(*v),
        c::configuration_codec::ConfigurationValue::Integer(v) => {
            f::ConfigurationValue::Integer(*v)
        }
        c::configuration_codec::ConfigurationValue::Boolean(v) => {
            f::ConfigurationValue::Boolean(*v)
        }
        c::configuration_codec::ConfigurationValue::String(v) => {
            f::ConfigurationValue::String(v.clone())
        }
    }
}
fn bms_configuration_identity(app: &c::Snapshot) -> Result<f::ConfigurationIdentity, Failure> {
    let identity = app
        .configuration
        .identity
        .as_ref()
        .filter(|identity| identity.package_name == "bms")
        .ok_or(Failure::Unavailable)?;
    Ok(f::ConfigurationIdentity {
        package_name: identity.package_name.into(),
        package_version: identity.package_version.clone(),
        schema_fingerprint: identity.fingerprint.clone(),
        wire_signature: identity.wire_signature,
    })
}

fn bms_configuration_result(
    app: &c::Snapshot,
    defaults: bool,
    write: bool,
) -> Result<f::Completion, Failure> {
    let state = &app.configuration;
    let current = state.current.as_ref().ok_or(Failure::Unavailable)?;
    let loaded = if defaults {
        state.defaults.as_ref().ok_or(Failure::Unavailable)?
    } else {
        current
    };
    let changed_fields = if write {
        Some(
            state
                .bms_readback_differences
                .clone()
                .ok_or(Failure::Unavailable)?,
        )
    } else {
        None
    };
    Ok(f::Completion::BmsConfigurationValues {
        identity: bms_configuration_identity(app)?,
        generation: app.generation.0,
        values: f::ConfigurationValues {
            // Defaults edit against the current configuration of this generation.
            revision: current.revision,
            source: p::camel(loaded.source),
            values: loaded
                .values
                .iter()
                .map(|(name, v)| (name.clone(), value(v)))
                .collect(),
        },
        changed_fields,
    })
}
fn schema(s: &c::configuration_codec::ConfigurationSchema) -> f::ConfigurationSchema {
    f::ConfigurationSchema {
        fingerprint: s.fingerprint.clone(),
        wire_signature: s.wire_signature,
        fields: s
            .fields
            .iter()
            .map(|v| f::ConfigurationField {
                name: v.name.clone(),
                long_name: v.long_name.clone(),
                field_type: v.field_type as u8,
                wire_type: v.wire_type.map(|w| w as u8),
                default_value: value(&v.default_value),
                minimum: v.minimum,
                maximum: v.maximum,
                step: v.step,
                precision: v.precision.and_then(|v| v.try_into().ok()),
                editor_scale: v.editor_scale,
                edit_as_percentage: v.edit_as_percentage,
                wire_minimum: v.numeric_wire_bounds().map(|bounds| bounds.0),
                wire_maximum: v.numeric_wire_bounds().map(|bounds| bounds.1),
                scale: v.scale,
                suffix: v.suffix.clone(),
                choices: v.choices.clone(),
                description: v.description.clone(),
                tunable: store::is_tune_field(&v.name, s),
                max_string_bytes: None,
            })
            .collect(),
        groups: s
            .groups
            .iter()
            .map(|g| f::ConfigurationGroup {
                name: g.name.clone(),
                subgroups: g
                    .subgroups
                    .iter()
                    .map(|g| f::ConfigurationSubgroup {
                        name: g.name.clone(),
                        fields: g.fields.clone(),
                    })
                    .collect(),
            })
            .collect(),
    }
}
fn profile(p: &store::Profile) -> Result<f::Profile, Failure> {
    Ok(f::Profile {
        saved_device_id: p.saved_device_id.clone(),
        revision: p.revision,
        values_json: serde_json::to_string(&p.values).map_err(|_| Failure::Internal)?,
        missing_fields: p.missing_fields().into_iter().map(str::to_owned).collect(),
    })
}
fn tune(t: &store::Tune) -> Result<f::Tune, Failure> {
    Ok(f::Tune {
        configuration_id: t.configuration_id.clone(),
        revision: t.revision,
        name: t.name.clone(),
        description: t.description.clone(),
        identity: f::ConfigurationIdentity {
            package_name: t.identity.package_name.clone(),
            package_version: t.identity.package_version.clone(),
            schema_fingerprint: t.identity.schema_fingerprint.clone(),
            wire_signature: t.identity.wire_signature,
        },
        values_json: serde_json::to_string(&t.values).map_err(|_| Failure::Internal)?,
        created_at: p::date(t.created_at_ms),
        updated_at: p::date(t.updated_at_ms),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use c::configuration_codec::{decode_qt_compressed, decode_values, encode_values};
    use std::path::Path;

    #[test]
    fn applying_tunes_replaces_fields_and_preserves_board_settings_for_every_schema() {
        let root =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/refloat-configuration");
        for version in [
            "1.0.0", "1.0.1", "1.1.0", "1.1.1", "1.1.2", "1.2.0", "1.2.1", "1.2.2", "1.2.3",
            "1.3.0",
        ] {
            let schema = decode_qt_compressed(
                &std::fs::read(root.join(format!("schemas/{version}.qcompress"))).unwrap(),
            )
            .unwrap();
            let current = decode_values(
                &std::fs::read(root.join(format!("values/{version}-current.bin"))).unwrap(),
                &schema,
            )
            .unwrap();
            let saved = decode_values(
                &std::fs::read(root.join(format!("values/{version}-write.bin"))).unwrap(),
                &schema,
            )
            .unwrap();
            let tune: store::TuneValues = saved
                .iter()
                .filter(|(name, _)| store::is_tune_field(name, &schema))
                .map(|(name, v)| {
                    let v = match value(v) {
                        f::ConfigurationValue::Double(v) => store::TuneValue::Double(v),
                        f::ConfigurationValue::Integer(v) => store::TuneValue::Integer(v),
                        f::ConfigurationValue::Boolean(v) => store::TuneValue::Boolean(v),
                        f::ConfigurationValue::String(v) => store::TuneValue::String(v),
                    };
                    (name.clone(), v)
                })
                .collect();
            assert!(!tune.is_empty(), "{version}");
            assert!(
                saved.iter().any(|(name, v)| {
                    tune.contains_key(name)
                        && current.iter().any(|(n, before)| n == name && before != v)
                }),
                "fixture must change a Tune value: {version}"
            );
            let merged = merge_tune_values(current.clone(), tune.clone());
            let encoded = encode_values(&merged, &schema)
                .unwrap_or_else(|error| panic!("{version}: {error}"));
            let readback = decode_values(&encoded, &schema).unwrap();
            assert_eq!(merged.len(), current.len(), "{version}");
            for (name, before) in &current {
                let expected = if tune.contains_key(name) {
                    &saved.iter().find(|(n, _)| n == name).unwrap().1
                } else {
                    before
                };
                assert_eq!(
                    &readback.iter().find(|(n, _)| n == name).unwrap().1,
                    expected,
                    "{version}: {name}"
                );
            }
        }
    }
}

#[cfg(test)]
mod timeout_tests {
    use super::BOARD;
    use float_view_application_runtime::coordinator::scheduler::timeout;

    #[test]
    fn board_operations_allow_queueing_and_all_required_replies() {
        const QUEUE_MS: u64 = 1_000;
        assert!(
            BOARD.single_request >= timeout::CONFIGURATION_MS.max(timeout::CONTROL_MS) + QUEUE_MS
        );
        assert!(BOARD.verified_write >= 2 * timeout::CONFIGURATION_MS + QUEUE_MS);
        assert!(BOARD.calibration_start >= timeout::CALIBRATION_MS + QUEUE_MS);
        assert!(BOARD.calibration_apply >= 3 * timeout::CALIBRATION_MS + QUEUE_MS);
        assert!(BOARD.schema_download > timeout::CONFIGURATION_MS);
        assert!(BOARD.schema_download <= 60_000);
    }
}
