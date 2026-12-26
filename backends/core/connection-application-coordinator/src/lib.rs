//! Coordinates discovery, telemetry, configuration and device mutations for
//! one connection.
//!
//! The coordinator applies commands to the connection state machines and
//! returns ordered effects. The caller handles framing, timers and storage.

#![forbid(unsafe_code)]

use std::collections::VecDeque;

mod diagnostic_packet;
mod remote_tilt;
mod reply_health;
pub use diagnostic_packet::PacketCapture;
pub use remote_tilt::Availability as RemoteTiltAvailability;
pub use reply_health::WARNING as CAN_REPLY_WARNING;

pub use float_view_controller_discovery as discovery;
pub use float_view_device_mutation_coordinator as mutation;
pub use float_view_refloat_compatibility as compatibility;
pub use float_view_refloat_configuration_codec as configuration_codec;
pub use float_view_refloat_configuration_service as configuration;
use float_view_refloat_dynamic_telemetry as dynamic;
use float_view_refloat_legacy_telemetry as legacy;
pub use float_view_refloat_telemetry_service as telemetry;
pub use float_view_vesc_bms_telemetry_service as bms;
pub use float_view_vesc_controller_data as controller_data;
use float_view_vesc_custom_configuration as custom_configuration;
pub use float_view_vesc_firmware_identity as firmware;
pub use float_view_vesc_request_scheduler as scheduler;
mod wheel_diameter;
pub use wheel_diameter::WheelDiameter;

use scheduler::timeout;
const LIGHTING_REFRESH_MS: u64 = 1_000;
const MIN_CAN_SCAN_INTERVAL_MS: u64 = 2_000;
pub const MAX_TRANSITION_EFFECTS: usize = 512;

const GET_FIRMWARE_VERSION_COMMAND: u8 = 0;
const FORWARD_CAN_COMMAND: u8 = 34;
const PING_CAN_COMMAND: u8 = 62;
const CUSTOM_APP_DATA_COMMAND: u8 = 36;
const REFLOAT_INFO_COMMAND: u8 = 0;
const CURRENT_MODE_FRESHNESS_MS: u64 = 1_500;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct Generation(pub u64);

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Phase {
    #[default]
    Disconnected,
    Identifying,
    SelectingController,
    AwaitingActivation,
    Ready,
    Failed,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BeginFacts {
    pub now_ms: u64,
    pub settings: telemetry::Settings,
    pub preferred_controller_can_id: Option<u8>,
    pub routing_hint: Option<discovery::RoutingHint>,
    pub continuity: discovery::Continuity,
}

impl BeginFacts {
    pub fn validate(&self) -> Result<(), CoordinatorError> {
        self.settings
            .validate()
            .map_err(CoordinatorError::Telemetry)?;
        validate_optional_can_id(self.preferred_controller_can_id)?;
        validate_optional_route(self.continuity.route)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActivationFacts {
    pub generation: Generation,
    pub selected: discovery::RoutedIdentity,
    pub transport: firmware::FirmwareIdentity,
    pub compatibility: Option<compatibility::CompatibilityProfile>,
    pub refloat_version: compatibility::WireVersion,
    pub configuration_cache_identity: Option<configuration::CacheIdentity>,
    pub inventory: Vec<discovery::RoutedIdentity>,
    pub inventory_complete: bool,
}

/// Highest-priority blocker for an edited configuration write.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ConfigurationWriteBlockReason {
    Reconnecting,
    Loading,
    Unavailable,
    ReadOnly,
    UnverifiedFirmware,
    Busy,
    Flywheel,
    ImuTimeoutActive,
    ImuTimeoutUnconfirmed,
    Riding,
    StateUnknown,
    PackageNotReady,
    ModeNotNormal,
    CurrentRequired,
}

#[derive(Clone, PartialEq)]
pub struct Snapshot {
    pub refloat_git_hash: Option<u32>,
    pub reported_refloat_version: Option<String>,
    pub possible_can_id_conflict: bool,
    pub generation: Generation,
    pub phase: Phase,
    pub standalone_bms: bool,
    pub bms_configuration: Option<configuration::BmsProfile>,
    pub limited_refloat: bool,
    pub awaiting_activation: Option<ActivationFacts>,
    pub discovery: discovery::Snapshot,
    pub scheduler: scheduler::Snapshot,
    pub telemetry: telemetry::Snapshot,
    pub bms: bms::Snapshot,
    pub mutations: mutation::Snapshot,
    pub configuration: configuration::Snapshot,
    pub configuration_write_block_reason: Option<ConfigurationWriteBlockReason>,
    pub wheel_diameter: WheelDiameter,
    pub wheel_diameter_write_available: bool,
    pub current_limits: Option<controller_data::CurrentLimits>,
    pub remote_tilt: Option<RemoteTiltAvailability>,
}

impl std::fmt::Debug for Snapshot {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("Snapshot")
            .field("possible_can_id_conflict", &self.possible_can_id_conflict)
            .field("generation", &self.generation)
            .field("phase", &self.phase)
            .field("standalone_bms", &self.standalone_bms)
            .field("awaiting_activation", &self.awaiting_activation)
            .field("discovery", &self.discovery)
            .field("scheduler", &self.scheduler)
            .field("telemetry", &self.telemetry)
            .field("bms", &self.bms)
            .field("mutations", &self.mutations)
            .field(
                "configuration_availability",
                &self.configuration.availability,
            )
            .field("configuration_writable", &self.configuration.writable)
            .field("configuration_identity", &self.configuration.identity)
            .field(
                "has_configuration_current",
                &self.configuration.current.is_some(),
            )
            .field(
                "has_configuration_defaults",
                &self.configuration.defaults.is_some(),
            )
            .field("configuration_pending", &self.configuration.pending)
            .field("has_current_limits", &self.current_limits.is_some())
            .finish()
    }
}

#[derive(Clone, Eq, PartialEq)]
pub struct ConfigurationCacheEffect(configuration::CacheEffect);

impl ConfigurationCacheEffect {
    #[must_use]
    pub const fn as_inner(&self) -> &configuration::CacheEffect {
        &self.0
    }

    #[must_use]
    pub fn into_inner(self) -> configuration::CacheEffect {
        self.0
    }
}

impl std::fmt::Debug for ConfigurationCacheEffect {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match &self.0 {
            configuration::CacheEffect::Store { bytes, .. } => formatter
                .debug_struct("ConfigurationCacheStore")
                .field("identity", &"[redacted]")
                .field("bytes", &bytes.len())
                .finish(),
            configuration::CacheEffect::Remove { .. } => formatter
                .debug_struct("ConfigurationCacheRemove")
                .field("identity", &"[redacted]")
                .finish(),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MutationTimerToken {
    Confirmation(mutation::MutationToken),
    Shutdown(mutation::MutationToken),
    LightingRefresh(scheduler::Generation),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TimerToken {
    Identification,
    GatewayRescan,
    Refloat(telemetry::TimerToken),
    Bms(bms::TimerToken),
    Mutation(MutationTimerToken),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MalformedResponse {
    Empty,
    Firmware,
    CanInventory,
    RefloatInfo,
    RefloatLayout,
    RefloatTelemetry,
    RefloatConfiguration,
    CurrentLimits,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Diagnostic {
    StaleEvent,
    UnexpectedResponse,
    MalformedResponse(MalformedResponse),
    Scheduler(scheduler::Diagnostic),
    Telemetry(telemetry::Diagnostic),
    Bms(bms::Diagnostic),
    EnqueueRejected,
    Mutation(mutation::Diagnostic),
    ConfigurationStale,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Failure {
    Discovery(discovery::Issue),
    Telemetry(telemetry::Failure),
    Configuration(configuration::ServiceError),
    Mutation {
        token: mutation::MutationToken,
        reason: mutation::FailureReason,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MutationEvent {
    Idempotent,
    Confirmed(mutation::MutationToken),
    Released(mutation::MutationToken),
    Failed {
        token: mutation::MutationToken,
        reason: mutation::FailureReason,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub enum Effect {
    CancelDeadline(scheduler::DeadlineToken),
    ArmDeadline {
        token: scheduler::DeadlineToken,
        timeout_ms: u64,
    },
    Write(scheduler::ScheduledRequest),
    ReplaceTimer {
        token: TimerToken,
        interval_ms: u64,
    },
    CancelTimer(TimerToken),
    ClearRoutingHint,
    StoreRoutingHint(discovery::RoutedIdentity),
    PrepareActivation(Box<ActivationFacts>),
    StandaloneBmsIdentified(firmware::FirmwareIdentity),
    PublishState(Box<Snapshot>),
    PublishTelemetry(Box<telemetry::NormalizedSample>),
    PublishFaultHistory(telemetry::FaultHistoryObservation),
    UpdateBmsRoutingHint(Option<discovery::RoutingHint>),
    PublishBmsState(bms::Snapshot),
    PublishBmsObservation(Box<bms::BmsObservation>),
    ApplyConfigurationCache(ConfigurationCacheEffect),
    Mutation(MutationEvent),
    Failure(Failure),
    Diagnostic(Diagnostic),
}

#[derive(Clone, PartialEq)]
pub enum Command {
    Begin(BeginFacts),
    SelectController {
        generation: Generation,
        can_id: u8,
        now_ms: u64,
    },
    Receive {
        generation: Generation,
        payload: Vec<u8>,
        now_ms: u64,
        observed_at_epoch_ms: i64,
    },
    DeadlineFired {
        generation: Generation,
        token: scheduler::DeadlineToken,
        now_ms: u64,
    },
    TimerFired {
        generation: Generation,
        token: TimerToken,
        now_ms: u64,
    },
    Activate {
        generation: Generation,
        now_ms: u64,
        session_started: bool,
        cached_configuration_schema: Option<Vec<u8>>,
        bms_routing: bms::Routing,
    },
    SetControl {
        generation: Generation,
        control: mutation::BooleanControl,
        enabled: bool,
        now_ms: u64,
    },
    ClearFatalError {
        generation: Generation,
        now_ms: u64,
    },
    ShutdownController {
        generation: Generation,
        now_ms: u64,
    },
    ReadWheelDiameter {
        generation: Generation,
        now_ms: u64,
    },
    ApplyWheelDiameter {
        generation: Generation,
        expected_mm: f64,
        diameter_mm: f64,
        now_ms: u64,
    },
    RefreshTune {
        generation: Generation,
        now_ms: u64,
    },
    OpenConfiguration {
        generation: Generation,
        now_ms: u64,
    },
    ReadConfiguration {
        generation: Generation,
        defaults: bool,
        now_ms: u64,
    },
    BmsConfiguration {
        generation: Generation,
        action: BmsConfigurationAction,
        now_ms: u64,
    },
    ExpireConfigurationWrite {
        generation: Generation,
        started_ms: u64,
        now_ms: u64,
    },
    WriteConfiguration {
        generation: Generation,
        mutation: mutation::ConfigurationMutation,
        package_version: String,
        fingerprint: String,
        wire_signature: u32,
        base_revision: u64,
        values: configuration_codec::ConfigurationValues,
        now_ms: u64,
    },
    UpdateSettings {
        generation: Generation,
        settings: telemetry::Settings,
        now_ms: u64,
    },
    Refresh {
        generation: Generation,
        now_ms: u64,
    },
    Reset {
        now_ms: u64,
    },
}

#[derive(Clone, PartialEq)]
pub enum BmsConfigurationAction {
    Open,
    Read {
        defaults: bool,
    },
    Write {
        version: String,
        fingerprint: String,
        signature: u32,
        revision: u64,
        values: configuration_codec::ConfigurationValues,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub enum CoordinatorError {
    InvalidCanId,
    InvalidObservationTime,
    InvalidMonotonicTime,
    InvalidPayload,
    EffectLimit,
    Discovery(discovery::DiscoveryInputError),
    Scheduler(scheduler::SchedulerError),
    Telemetry(telemetry::ServiceError),
    Bms(bms::ServiceError),
    Mutation(mutation::CoordinatorError),
    Configuration(configuration::ServiceError),
    CustomConfiguration(custom_configuration::CustomConfigurationError),
}

impl From<discovery::DiscoveryInputError> for CoordinatorError {
    fn from(value: discovery::DiscoveryInputError) -> Self {
        Self::Discovery(value)
    }
}

impl From<scheduler::SchedulerError> for CoordinatorError {
    fn from(value: scheduler::SchedulerError) -> Self {
        Self::Scheduler(value)
    }
}

impl From<telemetry::ServiceError> for CoordinatorError {
    fn from(value: telemetry::ServiceError) -> Self {
        Self::Telemetry(value)
    }
}

impl From<bms::ServiceError> for CoordinatorError {
    fn from(value: bms::ServiceError) -> Self {
        Self::Bms(value)
    }
}

impl From<mutation::CoordinatorError> for CoordinatorError {
    fn from(value: mutation::CoordinatorError) -> Self {
        Self::Mutation(value)
    }
}

impl From<configuration::ServiceError> for CoordinatorError {
    fn from(value: configuration::ServiceError) -> Self {
        Self::Configuration(value)
    }
}

impl From<custom_configuration::CustomConfigurationError> for CoordinatorError {
    fn from(value: custom_configuration::CustomConfigurationError) -> Self {
        Self::CustomConfiguration(value)
    }
}

#[derive(Clone, Debug)]
pub struct RequestTiming {
    pub generation: u64,
    pub sequence: u64,
    pub kind: &'static str,
    pub stage: Option<&'static str>,
    pub configuration_operation: Option<u64>,
    pub outcome: &'static str,
    pub packet: Option<PacketCapture>,
    pub queue_ms: u64,
    pub response_ms: u64,
}

pub struct ConnectionApplicationCoordinator {
    reply_health: reply_health::ReplyHealth,
    timings: VecDeque<RequestTiming>,
    generation: Generation,
    phase: Phase,
    standalone_bms: bool,
    bms_configuration: Option<configuration::BmsProfile>,
    settings: telemetry::Settings,
    preferred_controller_can_id: Option<u8>,
    routing_hint: Option<discovery::RoutingHint>,
    continuity: discovery::Continuity,
    awaiting_activation: Option<ActivationFacts>,
    direct_firmware_attempt: u8,
    identification_deadline_ms: u64,
    selection_started_ms: u64,
    can_rescan_at_ms: Option<u64>,
    unverified_controller: Option<discovery::RoutedIdentity>,
    refloat_git_hash: Option<u32>,
    reported_refloat_version: Option<String>,
    refloat_version: Option<compatibility::WireVersion>,
    refloat_gnss: bool,
    public_reads: Option<telemetry::PublicReadGroups>,
    dynamic_layout: Option<dynamic::DynamicLayout>,
    configuration_token: Option<mutation::MutationToken>,
    last_now_ms: Option<u64>,
    discovery: discovery::ControllerDiscovery,
    scheduler: scheduler::VescRequestScheduler,
    telemetry: telemetry::RefloatTelemetryService,
    bms: bms::VescBmsTelemetryService,
    mutations: mutation::DeviceMutationCoordinator,
    configuration: configuration::ConfigurationService,
    last_telemetry_ms: Option<u64>,
    configuration_state_known: bool,
    motor: wheel_diameter::Owner,
    current_limits: Option<controller_data::CurrentLimits>,
    remote_tilt_app_config: Option<remote_tilt::AppConfigLayout>,
    remote_tilt_motor_output: remote_tilt::MotorOutput,
    remote_tilt_balancing: bool,
}

impl Default for ConnectionApplicationCoordinator {
    fn default() -> Self {
        Self {
            reply_health: reply_health::ReplyHealth::default(),
            timings: VecDeque::new(),
            generation: Generation(0),
            phase: Phase::Disconnected,
            standalone_bms: false,
            bms_configuration: None,
            settings: telemetry::Settings {
                idle_interval_ms: 1_000,
                post_ride_tail_ms: 5_000,
            },
            preferred_controller_can_id: None,
            routing_hint: None,
            continuity: discovery::Continuity::default(),
            awaiting_activation: None,
            direct_firmware_attempt: 0,
            identification_deadline_ms: 0,
            selection_started_ms: 0,
            can_rescan_at_ms: None,
            unverified_controller: None,
            refloat_git_hash: None,
            reported_refloat_version: None,
            refloat_version: None,
            refloat_gnss: false,
            public_reads: None,
            dynamic_layout: None,
            configuration_token: None,
            last_now_ms: None,
            discovery: discovery::ControllerDiscovery::new(),
            scheduler: scheduler::VescRequestScheduler::default(),
            telemetry: telemetry::RefloatTelemetryService::default(),
            bms: bms::VescBmsTelemetryService::new(),
            mutations: mutation::DeviceMutationCoordinator::new(),
            configuration: configuration::ConfigurationService::new(),
            last_telemetry_ms: None,
            configuration_state_known: false,
            motor: wheel_diameter::Owner::default(),
            current_limits: None,
            remote_tilt_app_config: None,
            remote_tilt_motor_output: remote_tilt::MotorOutput::Unchecked,
            remote_tilt_balancing: false,
        }
    }
}

impl std::fmt::Debug for ConnectionApplicationCoordinator {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("ConnectionApplicationCoordinator")
            .field("snapshot", &self.snapshot())
            .field("settings", &self.settings)
            .field("routing_hint", &self.routing_hint)
            .field("continuity", &self.continuity)
            .field("has_dynamic_layout", &self.dynamic_layout.is_some())
            .field("has_refloat_version", &self.refloat_version.is_some())
            .field("configuration_token", &self.configuration_token)
            .field("has_current_limits", &self.current_limits.is_some())
            .finish_non_exhaustive()
    }
}

impl ConnectionApplicationCoordinator {
    pub fn clear_recording(&mut self) {
        self.telemetry = telemetry::RefloatTelemetryService::default();
    }

    pub fn restore_recording(
        &mut self,
        now_ms: u64,
        elapsed_ms: u64,
        sequence: u64,
        riding_ms: u64,
        distance_m: Option<f64>,
        max_speed_kph: Option<f64>,
    ) {
        self.telemetry.restore_recording(
            now_ms,
            elapsed_ms,
            sequence,
            riding_ms,
            distance_m,
            max_speed_kph,
        );
    }

    pub fn take_request_timings(&mut self) -> Vec<RequestTiming> {
        self.timings.drain(..).collect()
    }

    fn record_request(
        &mut self,
        request: &scheduler::ScheduledRequest,
        outcome: &'static str,
        now_ms: u64,
        response: Option<&[u8]>,
    ) {
        use scheduler::RequestContext as C;
        let kind = match request.context {
            C::RefloatTelemetry(_) => {
                let offset = usize::from(request.payload.first() == Some(&34)) * 2;
                let payload = request.payload.get(offset..).unwrap_or_default();
                if payload == dynamic::selectable_fast_request() {
                    "fast"
                } else if payload.get(2) == Some(&33) {
                    "slow"
                } else if payload == [36, 101, 10, 0] {
                    "fault"
                } else {
                    "telemetry"
                }
            }
            C::CanPing | C::AuxiliaryCanPing => "can_scan",
            C::RefloatLighting(_) => "lighting",
            C::BmsValues(_) => "bms",
            C::CurrentLimits(_) => "limits",
            C::RefloatConfigurationSchema { .. }
            | C::RefloatConfigurationValues { .. }
            | C::RefloatConfigurationWrite { .. }
            | C::RefloatConfigurationVerification { .. } => "configuration",
            _ => "discovery_or_control",
        };
        if self.timings.len() == 128 {
            self.timings.pop_front();
        }
        let (stage, configuration_operation) = match request.context {
            C::RefloatConfigurationSchema { operation, .. } => (Some("schema"), Some(operation)),
            C::RefloatConfigurationValues {
                defaults,
                operation,
                ..
            } => (
                Some(if defaults {
                    "read_default"
                } else {
                    "read_current"
                }),
                Some(operation),
            ),
            C::RefloatConfigurationWrite { operation, .. } => (Some("write_ack"), Some(operation)),
            C::RefloatConfigurationVerification { operation, .. } => {
                (Some("readback"), Some(operation))
            }
            _ => (None, None),
        };
        self.timings.push_back(RequestTiming {
            generation: request.generation.0,
            sequence: request.sequence,
            kind,
            stage,
            configuration_operation,
            outcome,
            packet: matches!(outcome, "sent" | "response" | "unexpected_response").then(|| {
                let schema = if self.standalone_bms {
                    None
                } else {
                    self.configuration.loaded_schema()
                };
                diagnostic_packet::capture(request, response, schema)
            }),
            queue_ms: request
                .dispatched_at_ms
                .unwrap_or(now_ms)
                .saturating_sub(request.enqueued_at_ms),
            response_ms: request
                .dispatched_at_ms
                .map_or(0, |start| now_ms.saturating_sub(start)),
        });
    }

    #[must_use]
    pub fn board_bms_observation(&self) -> Option<&bms::BmsObservation> {
        if self.standalone_bms || self.phase != Phase::Ready {
            return None;
        }
        self.bms.reliable_observation(self.generation.0)
    }

    #[must_use]
    pub fn snapshot(&self) -> Snapshot {
        let mut configuration = self.configuration.snapshot();
        if !self.current_configuration_allowed(self.last_now_ms.unwrap_or(0)) {
            configuration.current = None;
            configuration.writable = false;
        }
        Snapshot {
            refloat_git_hash: self.refloat_git_hash,
            reported_refloat_version: self.reported_refloat_version.clone(),
            possible_can_id_conflict: self.reply_health.warned,
            generation: self.generation,
            phase: self.phase,
            standalone_bms: self.standalone_bms,
            bms_configuration: self.bms_configuration,
            limited_refloat: self.phase == Phase::Ready && self.public_reads.is_some(),
            awaiting_activation: self.awaiting_activation.clone(),
            discovery: self.discovery.snapshot(),
            scheduler: self.scheduler.snapshot(),
            telemetry: self.telemetry.snapshot(),
            bms: self.bms.snapshot(),
            mutations: self.mutations.snapshot(),
            configuration,
            configuration_write_block_reason: self.configuration_write_block_reason(),
            wheel_diameter: self.motor.snapshot.clone(),
            wheel_diameter_write_available: self
                .mutations
                .configuration_block_reason(
                    self.scheduler.snapshot().generation,
                    mutation::ConfigurationMutation::WheelDiameter,
                )
                .is_none()
                && self
                    .last_telemetry_ms
                    .zip(self.last_now_ms)
                    .is_some_and(|(at, now)| now.saturating_sub(at) <= 1_500),
            current_limits: self.current_limits,
            remote_tilt: self.remote_tilt_availability(self.last_now_ms.unwrap_or(0)),
        }
    }

    fn configuration_write_block_reason(&self) -> Option<ConfigurationWriteBlockReason> {
        self.configuration_mutation_block_reason(
            mutation::ConfigurationMutation::Write,
            self.last_now_ms.unwrap_or(0),
        )
    }

    /// Read the same admission policy at an attempt's clock without changing state.
    pub fn configuration_mutation_block_reason(
        &self,
        mutation: mutation::ConfigurationMutation,
        now_ms: u64,
    ) -> Option<ConfigurationWriteBlockReason> {
        use ConfigurationWriteBlockReason as R;
        use mutation::ConfigurationBlockReason as M;
        if self.phase != Phase::Ready || self.standalone_bms {
            return Some(R::Reconnecting);
        }
        let configuration = self.configuration.snapshot();
        match configuration.availability {
            configuration::Availability::Deferred | configuration::Availability::Loading => {
                return Some(R::Loading);
            }
            configuration::Availability::Unavailable => return Some(R::Unavailable),
            configuration::Availability::Ready => {}
        }
        if !self.configuration.write_protocol_supported()
            || (configuration.current.is_some() && !self.configuration.current_write_supported())
            || (mutation == mutation::ConfigurationMutation::TuneApply
                && !configuration.tune_apply_supported)
        {
            return Some(R::UnverifiedFirmware);
        }
        if !self.mutations.configuration_writes_permitted() {
            return Some(R::ReadOnly);
        }
        if !self.configuration_write_mode_allowed(now_ms) {
            return Some(R::StateUnknown);
        }
        if self.imu_timeout_available() {
            match self.telemetry.imu_timeout_state(now_ms) {
                Some(true) => return Some(R::ImuTimeoutActive),
                Some(false) => {}
                None => return Some(R::ImuTimeoutUnconfirmed),
            }
        }
        if let Some(reason) = self
            .mutations
            .configuration_block_reason(self.scheduler.snapshot().generation, mutation)
        {
            return Some(match reason {
                M::Reconnecting => R::Reconnecting,
                M::ReadOnly => R::ReadOnly,
                M::Busy => R::Busy,
                M::Flywheel => R::Flywheel,
                M::ImuTimeoutActive => R::ImuTimeoutActive,
                M::ImuTimeoutUnconfirmed => R::ImuTimeoutUnconfirmed,
                M::Riding => R::Riding,
                M::StateUnknown => R::StateUnknown,
                M::PackageNotReady => R::PackageNotReady,
                M::ModeNotNormal => R::ModeNotNormal,
            });
        }
        if configuration.pending.is_some() {
            return Some(R::Busy);
        }
        if configuration.current.is_none() {
            return Some(R::CurrentRequired);
        }
        None
    }

    #[must_use]
    pub fn configuration_schema(&self) -> Option<&configuration_codec::ConfigurationSchema> {
        self.configuration.loaded_schema()
    }

    pub fn observation_schema(&self) -> Option<&configuration_codec::ConfigurationSchema> {
        self.configuration.observation_schema()
    }

    pub fn apply(&mut self, command: Command) -> Result<Vec<Effect>, CoordinatorError> {
        let now_ms = match &command {
            Command::Begin(facts) => facts.now_ms,
            Command::SelectController { now_ms, .. }
            | Command::Receive { now_ms, .. }
            | Command::DeadlineFired { now_ms, .. }
            | Command::TimerFired { now_ms, .. }
            | Command::Activate { now_ms, .. }
            | Command::SetControl { now_ms, .. }
            | Command::ClearFatalError { now_ms, .. }
            | Command::ShutdownController { now_ms, .. }
            | Command::RefreshTune { now_ms, .. }
            | Command::OpenConfiguration { now_ms, .. }
            | Command::ReadConfiguration { now_ms, .. }
            | Command::BmsConfiguration { now_ms, .. }
            | Command::ExpireConfigurationWrite { now_ms, .. }
            | Command::WriteConfiguration { now_ms, .. }
            | Command::UpdateSettings { now_ms, .. }
            | Command::Refresh { now_ms, .. }
            | Command::ReadWheelDiameter { now_ms, .. }
            | Command::ApplyWheelDiameter { now_ms, .. }
            | Command::Reset { now_ms } => *now_ms,
        };
        validate_now(now_ms)?;
        self.last_now_ms = Some(now_ms);
        // A response or per-request timer can beat the overall timer callback
        // to the queue. Never advance identification beyond its deadline.
        if self.phase == Phase::Identifying
            && now_ms >= self.identification_deadline_ms
            && matches!(&command,
                Command::Receive { generation, .. }
                | Command::DeadlineFired { generation, .. }
                | Command::TimerFired { generation, .. } if *generation == self.generation)
        {
            return self.expire_identification(now_ms);
        }
        match command {
            Command::Begin(facts) => self.begin(facts),
            Command::SelectController {
                generation,
                can_id,
                now_ms,
            } => self.select_controller(generation, can_id, now_ms),
            Command::Receive {
                generation,
                payload,
                now_ms,
                observed_at_epoch_ms,
            } => self.receive(generation, payload, now_ms, observed_at_epoch_ms),
            Command::DeadlineFired {
                generation,
                token,
                now_ms,
            } => self.deadline_fired(generation, token, now_ms),
            Command::TimerFired {
                generation,
                token,
                now_ms,
            } => self.timer_fired(generation, token, now_ms),
            Command::Activate {
                generation,
                now_ms,
                session_started,
                cached_configuration_schema,
                bms_routing,
            } => self.activate(
                generation,
                now_ms,
                session_started,
                cached_configuration_schema,
                bms_routing,
            ),
            Command::SetControl {
                generation,
                control,
                enabled,
                now_ms,
            } => self.set_control(generation, control, enabled, now_ms),
            Command::ClearFatalError { generation, now_ms } => {
                self.clear_fatal_error(generation, now_ms)
            }
            Command::ShutdownController { generation, now_ms } => {
                self.shutdown_controller(generation, now_ms)
            }
            Command::ReadWheelDiameter { generation, now_ms } => {
                self.read_wheel_diameter(generation, now_ms)
            }
            Command::ApplyWheelDiameter {
                generation,
                expected_mm,
                diameter_mm,
                now_ms,
            } => self.begin_wheel_diameter(generation, expected_mm, diameter_mm, now_ms),
            Command::RefreshTune { generation, now_ms } => {
                self.ready_generation(generation, now_ms)?;
                if !self.current_configuration_allowed(now_ms) {
                    return Err(configuration::ServiceError::InvalidState.into());
                }
                let child = self.configuration.refresh_observation()?;
                let mut effects = Vec::new();
                self.process_configuration(child, now_ms, &mut effects)?;
                Ok(effects)
            }
            Command::OpenConfiguration { generation, now_ms } => {
                self.ready_generation(generation, now_ms)?;
                let child = self.configuration.open()?;
                let mut effects = Vec::new();
                self.process_configuration(child, now_ms, &mut effects)?;
                Ok(effects)
            }
            Command::ReadConfiguration {
                generation,
                defaults,
                now_ms,
            } => self.read_configuration(generation, defaults, now_ms),
            Command::BmsConfiguration {
                generation,
                action,
                now_ms,
            } => self.configure_bms(generation, action, now_ms),
            Command::ExpireConfigurationWrite {
                generation,
                started_ms,
                now_ms,
            } => {
                let mut effects = Vec::new();
                if self.generation == generation && self.configuration_token.is_some() {
                    // The single configuration lease enqueues its write synchronously
                    // at admission. Never cancel a verification read or a newer lease.
                    let cancelled = self.scheduler.cancel_queued(|request| {
                        request.enqueued_at_ms == started_ms
                            && matches!(
                                request.context,
                                scheduler::RequestContext::RefloatConfigurationWrite { .. }
                            )
                    });
                    self.process_scheduler(cancelled, now_ms, 1, &mut effects)?;
                }
                Ok(effects)
            }
            Command::WriteConfiguration {
                generation,
                mutation,
                package_version,
                fingerprint,
                wire_signature,
                base_revision,
                values,
                now_ms,
            } => self.write_configuration(
                generation,
                mutation,
                &package_version,
                &fingerprint,
                wire_signature,
                base_revision,
                &values,
                now_ms,
            ),
            Command::UpdateSettings {
                generation,
                settings,
                now_ms,
            } => self.update_settings(generation, settings, now_ms),
            Command::Refresh { generation, now_ms } => self.refresh(generation, now_ms),
            Command::Reset { now_ms } => self.reset(now_ms),
        }
    }

    fn begin(&mut self, facts: BeginFacts) -> Result<Vec<Effect>, CoordinatorError> {
        facts.validate()?;
        validate_now(facts.now_ms)?;
        let mut effects = Vec::new();
        self.reset_internal(
            facts.now_ms,
            false,
            facts.continuity.has_active_session,
            &mut effects,
        )?;
        self.settings = facts.settings;
        self.preferred_controller_can_id = facts.preferred_controller_can_id;
        self.routing_hint = facts.routing_hint;
        self.continuity = facts.continuity;
        self.start_identification(facts.now_ms, timeout::IDENTIFICATION_MS, &mut effects)?;
        self.direct_firmware_attempt = 1;
        let transition = self.discovery.begin();
        self.process_discovery(transition, facts.now_ms, &mut effects)?;
        self.publish_state(&mut effects)?;
        Ok(effects)
    }

    fn start_identification(
        &mut self,
        now_ms: u64,
        remaining_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        self.phase = Phase::Identifying;
        self.identification_deadline_ms = now_ms + remaining_ms;
        push_effect(
            effects,
            Effect::ReplaceTimer {
                token: TimerToken::Identification,
                interval_ms: remaining_ms,
            },
        )
    }

    fn expire_identification(&mut self, now_ms: u64) -> Result<Vec<Effect>, CoordinatorError> {
        let mut effects = Vec::new();
        let cancelled = self
            .scheduler
            .cancel_generation(self.scheduler.snapshot().generation, now_ms)?;
        self.process_scheduler(cancelled, now_ms, 1, &mut effects)?;
        let child = self.telemetry.apply(telemetry::Command::ResetConnection)?;
        self.process_telemetry(child, now_ms, &mut effects)?;
        self.unverified_controller = None;
        let generation = self.discovery.snapshot().identification_generation;
        let transition = self.discovery.identification_timed_out(generation);
        self.process_discovery(transition, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn select_controller(
        &mut self,
        generation: Generation,
        can_id: u8,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation || self.phase != Phase::SelectingController {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        validate_can_id(can_id)?;
        let transition = self.discovery.select_controller(can_id)?;
        let mut effects = Vec::new();
        let remaining = self.identification_deadline_ms - self.selection_started_ms;
        self.start_identification(now_ms, remaining, &mut effects)?;
        self.process_discovery(transition, now_ms, &mut effects)?;
        self.publish_state(&mut effects)?;
        Ok(effects)
    }

    fn receive(
        &mut self,
        generation: Generation,
        payload: Vec<u8>,
        now_ms: u64,
        observed_at_epoch_ms: i64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        if observed_at_epoch_ms <= 0 {
            return Err(CoordinatorError::InvalidObservationTime);
        }
        let expected = expected_response(&payload)?;
        let outstanding = self.scheduler.snapshot().in_flight;
        let in_flight = outstanding
            .iter()
            .find(|request| request.expected_response == expected);
        // Forwarded replies omit their source route. Require the controller's
        // own CAN ID before admitting a motor identity to discovery. A late ID
        // reply for another route must leave this request and deadline intact.
        if let Some(request) = in_flight.or_else(|| outstanding.first())
            && diagnostic_packet::is_discovery_request(&request.context)
            && diagnostic_packet::is_discovery_reply(&payload)
        {
            let wrong_can_id = matches!(request.context,
                scheduler::RequestContext::ControllerRouteVerification(scheduler::Route::Can(can_id))
                    if controller_data::decode_controller_can_id(&payload).is_ok_and(|id| id != can_id)
            );
            if wrong_can_id || request.expected_response != expected {
                self.record_request(request, "unexpected_response", now_ms, Some(&payload));
            }
            if wrong_can_id {
                return self.unexpected_reply(&payload, now_ms, Diagnostic::UnexpectedResponse);
            }
        }
        // Schema pages share command 92. Correlate the echoed index/offset
        // before the scheduler retires a request; delayed pages must not fail
        // an otherwise valid cold download or cancel its current deadline.
        if expected.command == custom_configuration::GET_SCHEMA_COMMAND
            && let Some(request) = in_flight
            && let scheduler::RequestContext::RefloatConfigurationSchema { index, offset, .. } =
                request.context
            && let Ok(configuration::Response::SchemaChunk {
                index: actual_index,
                offset: actual_offset,
                ..
            }) = configuration_response(&payload)
            && (actual_index != index || actual_offset != offset)
        {
            return self.unexpected_reply(&payload, now_ms, Diagnostic::ConfigurationStale);
        }
        // Fast and slow command-33 replies share a command ID, but echo different
        // field masks. A late reply must not retire the other request's deadline.
        if expected.command == CUSTOM_APP_DATA_COMMAND
            && expected.refloat_command == Some(dynamic::SELECTABLE_REALTIME_DATA_COMMAND)
            && let Some(header) = payload.get(3..12)
            && let Some(request) = in_flight
            && let scheduler::RequestContext::RefloatTelemetry(route) = request.context
        {
            let offset = match route {
                scheduler::Route::Direct => 0,
                scheduler::Route::Can(_) => 2,
            };
            if request.payload.get(offset + 3..offset + 12) != Some(header) {
                return self.unexpected_reply(&payload, now_ms, Diagnostic::UnexpectedResponse);
            }
        }
        let warning_changed = in_flight.is_none() && self.reply_health.unexpected(&payload, now_ms);
        let (_, scheduler_effects) = self.scheduler.receive(
            payload,
            expected,
            &scheduler::ContextMatch::Any,
            true,
            now_ms,
        )?;
        let mut effects = Vec::new();
        if warning_changed {
            self.publish_state(&mut effects)?;
        }
        self.process_scheduler(
            scheduler_effects,
            now_ms,
            observed_at_epoch_ms,
            &mut effects,
        )?;
        let resumed = self.scheduler.resume(now_ms)?;
        self.process_scheduler(resumed, now_ms, observed_at_epoch_ms, &mut effects)?;
        Ok(effects)
    }

    fn unexpected_reply(
        &mut self,
        payload: &[u8],
        now_ms: u64,
        diagnostic: Diagnostic,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        let mut effects = vec![Effect::Diagnostic(diagnostic)];
        if self.reply_health.unexpected(payload, now_ms) {
            self.publish_state(&mut effects)?;
        }
        Ok(effects)
    }

    fn deadline_fired(
        &mut self,
        generation: Generation,
        token: scheduler::DeadlineToken,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        let scheduler_effects = self.scheduler.expire_deadline(token, now_ms)?;
        let mut effects = Vec::new();
        self.process_scheduler(scheduler_effects, now_ms, 1, &mut effects)?;
        Ok(effects)
    }

    fn timer_fired(
        &mut self,
        generation: Generation,
        token: TimerToken,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        let mut effects = Vec::new();
        match token {
            // Expiry is handled before dispatch. A cancelled or early timer is inert.
            TimerToken::Identification => {}
            TimerToken::GatewayRescan => {
                if self.phase == Phase::Identifying
                    && self.discovery.rescanning()
                    && self.can_rescan_at_ms.is_some_and(|due| now_ms >= due)
                {
                    self.ping_can(now_ms, &mut effects)?;
                }
            }
            TimerToken::Refloat(token) => {
                let child = self
                    .telemetry
                    .apply(telemetry::Command::TimerFired { token, now_ms })?;
                self.process_telemetry(child, now_ms, &mut effects)?;
            }
            TimerToken::Bms(token) => {
                let child = self.bms.apply(bms::Command::TimerFired(token))?;
                self.process_bms(child, now_ms, &mut effects)?;
            }
            TimerToken::Mutation(MutationTimerToken::Confirmation(token)) => {
                let child = self.mutations.apply(mutation::Command::Fail {
                    token,
                    reason: mutation::FailureReason::ConfirmationTimedOut,
                })?;
                self.process_mutation(child, now_ms, &mut effects)?;
                if let Some(route) = self.mutations.snapshot().route {
                    let scheduler_effects = self.scheduler.cancel_matching(
                        &scheduler::CancellationSelector::Exact(
                            scheduler::RequestContext::RefloatControl(route),
                        ),
                        true,
                        now_ms,
                    )?;
                    self.process_scheduler(scheduler_effects, now_ms, 1, &mut effects)?;
                }
            }
            TimerToken::Mutation(MutationTimerToken::Shutdown(token)) => {
                let child = self
                    .mutations
                    .apply(mutation::Command::ClearShutdown { token })?;
                self.process_mutation(child, now_ms, &mut effects)?;
                if let Some(route) = self.mutations.snapshot().route {
                    let scheduler_effects = self.scheduler.cancel_matching(
                        &scheduler::CancellationSelector::Exact(
                            scheduler::RequestContext::ControllerShutdown(route),
                        ),
                        true,
                        now_ms,
                    )?;
                    self.process_scheduler(scheduler_effects, now_ms, 1, &mut effects)?;
                }
            }
            TimerToken::Mutation(MutationTimerToken::LightingRefresh(scheduler_generation)) => {
                let child = self.mutations.apply(mutation::Command::RefreshLighting {
                    generation: scheduler_generation,
                })?;
                self.process_mutation(child, now_ms, &mut effects)?;
                if self.phase == Phase::Ready
                    && self.scheduler.snapshot().generation == scheduler_generation
                {
                    push_effect(
                        &mut effects,
                        Effect::ReplaceTimer {
                            token: TimerToken::Mutation(MutationTimerToken::LightingRefresh(
                                scheduler_generation,
                            )),
                            interval_ms: LIGHTING_REFRESH_MS,
                        },
                    )?;
                }
            }
        }
        Ok(effects)
    }

    fn activate(
        &mut self,
        generation: Generation,
        now_ms: u64,
        session_started: bool,
        cached_configuration_schema: Option<Vec<u8>>,
        bms_routing: bms::Routing,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation
            || self.phase != Phase::AwaitingActivation
            || self.standalone_bms
        {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        let Some(activation) = self.awaiting_activation.clone() else {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        };
        let scheduler_generation = self.scheduler.snapshot().generation;
        let route = scheduler_route(activation.selected.route)?;
        let verified = activation.compatibility;
        let family = verified.map_or(telemetry::TelemetryFamily::Selectable, |profile| {
            telemetry_family(profile.telemetry)
        });
        let configuration = telemetry::Configuration {
            service_generation: self.generation.0,
            scheduler_generation,
            route,
            family,
            selectable_gnss: self.refloat_gnss,
            public_reads: self.public_reads,
            alerts_available: verified.is_some_and(|profile| profile.control.fatal_clear_available),
            imu_timeout_available: verified.is_some_and(|profile| profile.imu_timeout_available),
            settings: self.settings,
        };
        configuration.validate()?;

        let mut effects = Vec::new();
        if let Some(profile) = verified {
            let child =
                self.mutations
                    .apply(mutation::Command::Configure(mutation::ConfigureFacts {
                        generation: scheduler_generation,
                        route,
                        firmware: activation.selected.identity.clone(),
                        refloat: profile,
                        connection_ready: true,
                    }))?;
            self.process_mutation(child, now_ms, &mut effects)?;
            self.remote_tilt_app_config = remote_tilt::app_config_layout(
                activation.refloat_version,
                &activation.selected.identity,
            );
            push_effect(
                &mut effects,
                Effect::ReplaceTimer {
                    token: TimerToken::Mutation(MutationTimerToken::LightingRefresh(
                        scheduler_generation,
                    )),
                    interval_ms: LIGHTING_REFRESH_MS,
                },
            )?;
        } else {
            let child = self.mutations.apply(mutation::Command::ConfigureLimited {
                generation: scheduler_generation,
                route,
                firmware: activation.selected.identity.clone(),
            })?;
            self.process_mutation(child, now_ms, &mut effects)?;
        }
        let child = self.configuration.begin(configuration::BeginFacts {
            route: configuration_route(route),
            generation: configuration::Generation(scheduler_generation.0),
            firmware: configuration_firmware(&activation.selected.identity),
            reported_version: activation.refloat_version.to_string(),
            writable: self
                .mutations
                .snapshot()
                .controls
                .is_some_and(|controls| controls.writable),
            limited: verified.is_none(),
            flywheel: false,
            defer_schema: true,
            cached_schema: cached_configuration_schema,
        });
        self.process_configuration(child, now_ms, &mut effects)?;
        self.enqueue(
            current_limits_request_facts(route, scheduler_generation)?,
            now_ms,
            &mut effects,
        )?;
        let child = self.telemetry.apply(telemetry::Command::Start {
            configuration,
            now_ms,
        })?;
        self.process_telemetry(child, now_ms, &mut effects)?;
        if session_started {
            let child = self
                .telemetry
                .apply(telemetry::Command::MarkSessionStarted {
                    service_generation: self.generation.0,
                    now_ms,
                })?;
            self.process_telemetry(child, now_ms, &mut effects)?;
        }

        let child = self.bms.apply(bms::Command::Begin(bms::Configuration {
            service_generation: self.generation.0,
            scheduler_generation,
            local_identity: discovery::RoutedIdentity {
                route: discovery::Route::Direct,
                identity: activation.transport.clone(),
            },
            reusable_inventory: activation
                .inventory_complete
                .then_some(activation.inventory.clone()),
            routing: bms_routing,
        }))?;
        self.process_bms(child, now_ms, &mut effects)?;

        self.awaiting_activation = None;
        self.phase = Phase::Ready;
        self.enable_limited_configuration_safety(now_ms, &mut effects)?;
        if verified.is_none() {
            let child = self.mutations.apply(mutation::Command::RefreshLighting {
                generation: scheduler_generation,
            })?;
            self.process_mutation(child, now_ms, &mut effects)?;
        }
        self.publish_state(&mut effects)?;
        Ok(effects)
    }

    fn set_control(
        &mut self,
        generation: Generation,
        control: mutation::BooleanControl,
        enabled: bool,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        let scheduler_generation = self.ready_generation(generation, now_ms)?;
        if self.public_reads.is_some() && !self.current_configuration_allowed(now_ms) {
            return Err(mutation::CoordinatorError::InvalidState.into());
        }
        if control == mutation::BooleanControl::Package
            || (control == mutation::BooleanControl::Flywheel && enabled)
        {
            self.require_inactive_imu_timeout(now_ms)?;
        }
        let child = self.mutations.apply(mutation::Command::SetControl {
            generation: scheduler_generation,
            control,
            enabled,
        })?;
        let mut effects = Vec::new();
        self.process_mutation(child, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn clear_fatal_error(
        &mut self,
        generation: Generation,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        let scheduler_generation = self.ready_generation(generation, now_ms)?;
        let child = self.mutations.apply(mutation::Command::ClearFatalError {
            generation: scheduler_generation,
        })?;
        let mut effects = Vec::new();
        self.process_mutation(child, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn shutdown_controller(
        &mut self,
        generation: Generation,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        let scheduler_generation = self.ready_generation(generation, now_ms)?;
        let child = self
            .mutations
            .apply(mutation::Command::ShutdownController {
                generation: scheduler_generation,
            })?;
        let mut effects = Vec::new();
        self.process_mutation(child, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn configure_bms(
        &mut self,
        generation: Generation,
        action: BmsConfigurationAction,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        let profile = self
            .bms_configuration
            .ok_or(configuration::ServiceError::InvalidState)?;
        if generation != self.generation || self.phase != Phase::Ready || !self.standalone_bms {
            return Err(configuration::ServiceError::InvalidState.into());
        }
        if self.configuration.snapshot().pending.is_some() {
            return Err(configuration::ServiceError::InvalidState.into());
        }
        let transition = match action {
            BmsConfigurationAction::Open if self.configuration.loaded_schema().is_some() => {
                return Ok(Vec::new());
            }
            BmsConfigurationAction::Open => self.configuration.begin_bms(
                profile,
                configuration::Generation(self.scheduler.snapshot().generation.0),
            ),
            BmsConfigurationAction::Read { defaults } => {
                self.configuration.request_values(defaults)?
            }
            BmsConfigurationAction::Write {
                version,
                fingerprint,
                signature,
                revision,
                values,
            } => self.configuration.request_write(
                &version,
                &fingerprint,
                signature,
                revision,
                &values,
            )?,
        };
        let mut effects = Vec::new();
        self.process_configuration(transition, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn read_configuration(
        &mut self,
        generation: Generation,
        defaults: bool,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        self.ready_generation(generation, now_ms)?;
        if !defaults && !self.current_configuration_allowed(now_ms) {
            return Err(configuration::ServiceError::InvalidState.into());
        }
        let child = self.configuration.request_values(defaults)?;
        let mut effects = Vec::new();
        self.process_configuration(child, now_ms, &mut effects)?;
        Ok(effects)
    }

    #[allow(clippy::too_many_arguments)]
    fn write_configuration(
        &mut self,
        generation: Generation,
        configuration_mutation: mutation::ConfigurationMutation,
        package_version: &str,
        fingerprint: &str,
        wire_signature: u32,
        base_revision: u64,
        values: &configuration_codec::ConfigurationValues,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        let scheduler_generation = self.ready_generation(generation, now_ms)?;
        if !self.configuration_write_mode_allowed(now_ms)
            || configuration_mutation == mutation::ConfigurationMutation::WheelDiameter
            || (configuration_mutation == mutation::ConfigurationMutation::TuneApply
                && !self.configuration.tune_apply_supported())
            || (self.configuration.runtime_schema()
                && self
                    .mutations
                    .configuration_block_reason(scheduler_generation, configuration_mutation)
                    .is_some())
        {
            return Err(mutation::CoordinatorError::InvalidState.into());
        }
        self.require_inactive_imu_timeout(now_ms)?;
        let transition = self.configuration.request_write(
            package_version,
            fingerprint,
            wire_signature,
            base_revision,
            values,
        )?;
        let lease = match self.mutations.apply(mutation::Command::BeginConfiguration {
            generation: scheduler_generation,
            mutation: configuration_mutation,
        }) {
            Ok(effects) => effects,
            Err(error) => {
                self.configuration
                    .abort_active_operation(configuration::Generation(scheduler_generation.0));
                return Err(error.into());
            }
        };
        let mut effects = Vec::new();
        self.process_mutation(lease, now_ms, &mut effects)?;
        self.process_configuration(transition, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn telemetry_fresh(&self, now_ms: u64) -> bool {
        self.last_telemetry_ms
            .is_some_and(|at| now_ms.saturating_sub(at) <= CURRENT_MODE_FRESHNESS_MS)
    }

    pub fn current_configuration_allowed(&self, now_ms: u64) -> bool {
        self.public_reads.is_none()
            || (self.configuration.current_mode_allowed() && self.telemetry_fresh(now_ms))
    }

    fn configuration_write_mode_allowed(&self, now_ms: u64) -> bool {
        self.current_configuration_allowed(now_ms)
            && (!self.configuration.runtime_schema()
                || (self.configuration_state_known && self.telemetry_fresh(now_ms)))
    }

    fn imu_timeout_available(&self) -> bool {
        self.refloat_version
            .and_then(compatibility::compatibility)
            .is_some_and(|profile| profile.imu_timeout_available)
            || (self.public_reads.is_some() && self.configuration.write_protocol_supported())
    }

    fn require_inactive_imu_timeout(&self, now_ms: u64) -> Result<(), CoordinatorError> {
        if self.imu_timeout_available() && self.telemetry.imu_timeout_state(now_ms) != Some(false) {
            return Err(mutation::CoordinatorError::InvalidState.into());
        }
        Ok(())
    }

    fn ready_generation(
        &self,
        generation: Generation,
        now_ms: u64,
    ) -> Result<scheduler::Generation, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation || self.phase != Phase::Ready || self.standalone_bms {
            return Err(CoordinatorError::Mutation(
                mutation::CoordinatorError::InvalidState,
            ));
        }
        Ok(self.scheduler.snapshot().generation)
    }

    fn update_settings(
        &mut self,
        generation: Generation,
        settings: telemetry::Settings,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        settings.validate()?;
        if generation != self.generation {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        self.settings = settings;
        let child = self.telemetry.apply(telemetry::Command::UpdateSettings {
            service_generation: generation.0,
            settings,
            now_ms,
        })?;
        let mut effects = Vec::new();
        self.process_telemetry(child, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn refresh(
        &mut self,
        generation: Generation,
        now_ms: u64,
    ) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        if generation != self.generation || self.phase != Phase::Ready || self.standalone_bms {
            return Ok(vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
        }
        let child = self.telemetry.apply(telemetry::Command::Refresh {
            service_generation: generation.0,
            now_ms,
        })?;
        let mut effects = Vec::new();
        self.process_telemetry(child, now_ms, &mut effects)?;
        Ok(effects)
    }

    fn reset(&mut self, now_ms: u64) -> Result<Vec<Effect>, CoordinatorError> {
        validate_now(now_ms)?;
        let mut effects = Vec::new();
        self.reset_internal(now_ms, true, false, &mut effects)?;
        Ok(effects)
    }

    fn reset_internal(
        &mut self,
        now_ms: u64,
        publish: bool,
        retain_session: bool,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        if self.phase == Phase::Identifying {
            self.stop_identification(effects)?;
        }
        if self.mutations.snapshot().configured {
            push_effect(
                effects,
                Effect::CancelTimer(TimerToken::Mutation(MutationTimerToken::LightingRefresh(
                    self.scheduler.snapshot().generation,
                ))),
            )?;
        }
        let mutation_effects = self.mutations.apply(mutation::Command::Reset)?;
        self.process_mutation(mutation_effects, now_ms, effects)?;
        self.configuration.reset();
        self.last_telemetry_ms = None;
        self.configuration_state_known = false;
        self.motor = wheel_diameter::Owner::default();
        self.current_limits = None;
        self.remote_tilt_app_config = None;
        self.remote_tilt_motor_output = remote_tilt::MotorOutput::Unchecked;
        self.remote_tilt_balancing = false;
        self.reply_health = reply_health::ReplyHealth::default();
        self.configuration_token = None;
        // A reconnect resets connection work, but the retained ride still owns
        // its original monotonic origin and unique sample sequence.
        let telemetry_effects = self.telemetry.apply(if retain_session {
            telemetry::Command::ResetConnection
        } else {
            telemetry::Command::Reset
        })?;
        self.process_telemetry(telemetry_effects, now_ms, effects)?;
        let bms_effects = self.bms.apply(bms::Command::Reset)?;
        self.process_bms(bms_effects, now_ms, effects)?;
        let scheduler_effects = self.scheduler.begin_generation(now_ms)?;
        self.process_scheduler(scheduler_effects, now_ms, 1, effects)?;
        self.discovery.reset();
        self.generation = Generation(self.generation.0.wrapping_add(1));
        self.phase = Phase::Disconnected;
        self.standalone_bms = false;
        self.bms_configuration = None;
        self.awaiting_activation = None;
        self.direct_firmware_attempt = 0;
        self.identification_deadline_ms = 0;
        self.selection_started_ms = 0;
        self.can_rescan_at_ms = None;
        self.unverified_controller = None;
        self.refloat_git_hash = None;
        self.reported_refloat_version = None;
        self.refloat_version = None;
        self.refloat_gnss = false;
        self.public_reads = None;
        self.dynamic_layout = None;
        self.preferred_controller_can_id = None;
        self.routing_hint = None;
        self.continuity = discovery::Continuity::default();
        if publish {
            self.publish_state(effects)?;
        }
        Ok(())
    }

    fn process_discovery(
        &mut self,
        transition: discovery::Transition,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        for effect in transition.effects {
            match effect {
                discovery::Effect::ProbeFirmware { route, .. } => {
                    if route == discovery::Route::Direct && self.direct_firmware_attempt == 0 {
                        self.direct_firmware_attempt = 1;
                    }
                    let facts = discovery_request_facts(
                        DiscoveryRequest::Firmware {
                            route,
                            direct_attempt: self.direct_firmware_attempt,
                        },
                        self.scheduler.snapshot().generation,
                    )?;
                    self.enqueue(facts, now_ms, effects)?;
                }
                discovery::Effect::PingCan => self.ping_can(now_ms, effects)?,
                discovery::Effect::ClearRoutingHint => {
                    self.routing_hint = None;
                    push_effect(effects, Effect::ClearRoutingHint)?;
                }
                discovery::Effect::RequestRefloatInfo {
                    route,
                    remember_controller,
                } => {
                    if let Some(selected) = remember_controller {
                        push_effect(effects, Effect::StoreRoutingHint(selected))?;
                    }
                    let facts = discovery_request_facts(
                        DiscoveryRequest::RefloatInfo { route },
                        self.scheduler.snapshot().generation,
                    )?;
                    self.enqueue(facts, now_ms, effects)?;
                }
                discovery::Effect::RequestTelemetryLayout => {
                    let Some(route) = self.discovery.snapshot().route else {
                        continue;
                    };
                    let child = self.telemetry.apply(telemetry::Command::BeginLayout {
                        service_generation: self.generation.0,
                        scheduler_generation: self.scheduler.snapshot().generation,
                        route: scheduler_route(route)?,
                    })?;
                    self.process_telemetry(child, now_ms, effects)?;
                }
                discovery::Effect::Ready => {
                    self.prepare_activation(effects)?;
                }
                discovery::Effect::SelectingController => {
                    self.selection_started_ms = now_ms;
                    self.stop_identification(effects)?;
                    self.phase = Phase::SelectingController;
                    self.publish_state(effects)?;
                }
                discovery::Effect::Failed(issue) => {
                    self.stop_identification(effects)?;
                    self.phase = Phase::Failed;
                    self.awaiting_activation = None;
                    push_effect(effects, Effect::Failure(Failure::Discovery(issue)))?;
                    self.publish_state(effects)?;
                }
            }
        }
        Ok(())
    }

    fn stop_identification(&mut self, effects: &mut Vec<Effect>) -> Result<(), CoordinatorError> {
        if self.can_rescan_at_ms.take().is_some() && self.discovery.rescanning() {
            push_effect(effects, Effect::CancelTimer(TimerToken::GatewayRescan))?;
        }
        push_effect(effects, Effect::CancelTimer(TimerToken::Identification))
    }

    fn ping_can(&mut self, now_ms: u64, effects: &mut Vec<Effect>) -> Result<(), CoordinatorError> {
        // Count time spent scanning and probing towards the boot delay.
        if self.discovery.rescanning() {
            if let Some(due) = self.can_rescan_at_ms
                && now_ms < due
            {
                return push_effect(
                    effects,
                    Effect::ReplaceTimer {
                        token: TimerToken::GatewayRescan,
                        interval_ms: due - now_ms,
                    },
                );
            }
            self.can_rescan_at_ms = None;
        } else {
            self.can_rescan_at_ms = Some(now_ms + MIN_CAN_SCAN_INTERVAL_MS);
        }
        let facts = discovery_request_facts(
            DiscoveryRequest::CanPing,
            self.scheduler.snapshot().generation,
        )?;
        self.enqueue(facts, now_ms, effects)
    }

    fn prepare_activation(&mut self, effects: &mut Vec<Effect>) -> Result<(), CoordinatorError> {
        let snapshot = self.discovery.snapshot();
        let (Some(selected), Some(transport)) = (snapshot.selected, snapshot.transport) else {
            return Ok(());
        };
        let facts = ActivationFacts {
            generation: self.generation,
            selected: selected.clone(),
            transport,
            compatibility: snapshot.refloat_profile,
            refloat_version: self
                .refloat_version
                .ok_or(CoordinatorError::InvalidPayload)?,
            configuration_cache_identity: configuration::cache_identity(
                &configuration_firmware(&selected.identity),
                &self
                    .refloat_version
                    .ok_or(CoordinatorError::InvalidPayload)?
                    .to_string(),
            ),
            inventory: snapshot.inventory,
            inventory_complete: snapshot.inventory_complete,
        };
        self.stop_identification(effects)?;
        self.phase = Phase::AwaitingActivation;
        self.awaiting_activation = Some(facts.clone());
        push_effect(effects, Effect::PrepareActivation(Box::new(facts)))?;
        self.publish_state(effects)
    }

    fn start_standalone_bms(
        &mut self,
        identity: firmware::FirmwareIdentity,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        self.stop_identification(effects)?;
        self.standalone_bms = true;
        if identity.custom_configuration_count > 0 {
            // Standalone activation already checked the exact supported BMS tuple.
            self.bms_configuration = identity.bms_profile().map(|profile| match profile {
                firmware::BmsProfile::Stock600 => configuration::BmsProfile::Stock600,
                firmware::BmsProfile::Vbms32606 => configuration::BmsProfile::Vbms32606,
                firmware::BmsProfile::Ennoid600 => configuration::BmsProfile::Ennoid600,
                firmware::BmsProfile::Ennoid602 => configuration::BmsProfile::Ennoid602,
                firmware::BmsProfile::Ennoid605 => configuration::BmsProfile::Ennoid605,
                firmware::BmsProfile::Ennoid606 => configuration::BmsProfile::Ennoid606,
            });
        }
        self.phase = Phase::Ready;
        self.awaiting_activation = None;
        push_effect(effects, Effect::StandaloneBmsIdentified(identity.clone()))?;
        self.publish_state(effects)?;
        let child = self.bms.apply(bms::Command::Begin(bms::Configuration {
            service_generation: self.generation.0,
            scheduler_generation: self.scheduler.snapshot().generation,
            local_identity: bms::RoutedIdentity {
                route: bms::Route::Direct,
                identity,
            },
            reusable_inventory: None,
            routing: bms::Routing::Automatic,
        }))?;
        self.process_bms(child, now_ms, effects)
    }

    fn enqueue(
        &mut self,
        mut facts: scheduler::RequestFacts,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        if self.phase == Phase::Identifying {
            facts.timeout_ms = facts
                .timeout_ms
                .min(self.identification_deadline_ms.saturating_sub(now_ms));
        }
        let scheduler_effects = self.scheduler.enqueue(facts, now_ms)?;
        self.process_scheduler(scheduler_effects, now_ms, 1, effects)
    }

    fn process_scheduler(
        &mut self,
        scheduler_effects: Vec<scheduler::Effect>,
        now_ms: u64,
        observed_at_epoch_ms: i64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let mut pending = VecDeque::from(scheduler_effects);
        while let Some(effect) = pending.pop_front() {
            match effect {
                scheduler::Effect::CancelDeadline(token) => {
                    push_effect(effects, Effect::CancelDeadline(token))?;
                }
                scheduler::Effect::ArmDeadline { token, timeout_ms } => {
                    push_effect(effects, Effect::ArmDeadline { token, timeout_ms })?;
                }
                scheduler::Effect::Write(request) => {
                    // Authorization may have changed while this request waited behind
                    // an alert read. Check again before emitting any device traffic.
                    let guarded = match request.context {
                        scheduler::RequestContext::RefloatConfigurationWrite { .. } => true,
                        scheduler::RequestContext::RefloatControl(_) => self
                            .mutations
                            .pending_control_requires_inactive_imu_timeout(),
                        _ => false,
                    };
                    // A telemetry reply can confirm a queued action or report
                    // riding between admission and the first chance to write.
                    let invalid_control =
                        matches!(
                            request.context,
                            scheduler::RequestContext::RefloatControl(_)
                        ) && self.mutations.snapshot().pending.is_none_or(|token| {
                            token.kind == mutation::PendingKind::Package
                                && self.telemetry.snapshot().previous_ride_state
                                    != telemetry::RideState::Idle
                        });
                    let invalid_diameter = matches!(
                        request.context,
                        scheduler::RequestContext::WheelDiameter {
                            stage: scheduler::WheelDiameterStage::Write,
                            ..
                        }
                    ) && !self.wheel_diameter_authorized(now_ms);
                    let unverified_mutation = self.public_reads.is_some()
                        && matches!(
                            request.context,
                            scheduler::RequestContext::ControllerShutdown(_)
                                | scheduler::RequestContext::WheelDiameter {
                                    stage: scheduler::WheelDiameterStage::Write,
                                    ..
                                }
                        );
                    let unverified_control = self.public_reads.is_some()
                        && matches!(request.context, scheduler::RequestContext::RefloatControl(route)
                            if !self.current_configuration_allowed(now_ms)
                                || !self.mutations.limited_lighting_write_pending(request.generation, route));
                    let unverified_configuration_write = !self.standalone_bms
                        && matches!(
                            request.context,
                            scheduler::RequestContext::RefloatConfigurationWrite { .. }
                        )
                        && (!self.configuration.pending_write_valid(
                            configuration::Generation(request.generation.0),
                            configuration_context(&request.context)?,
                        ) || !self.configuration_write_mode_allowed(now_ms)
                            || !self.configuration_token.is_some_and(|token| {
                                self.mutations.configuration_lease_valid(token)
                                    && (token.kind != mutation::PendingKind::TuneApply
                                        || self.configuration.tune_apply_supported())
                            }));
                    let stale_current_mode = matches!(
                        request.context,
                        scheduler::RequestContext::RefloatConfigurationValues {
                            defaults: false,
                            ..
                        }
                    ) && !self.current_configuration_allowed(now_ms);
                    if stale_current_mode {
                        self.configuration.set_current_mode_allowed(false);
                    }
                    if invalid_control
                        || invalid_diameter
                        || unverified_mutation
                        || unverified_control
                        || unverified_configuration_write
                        || stale_current_mode
                        || (guarded && self.require_inactive_imu_timeout(now_ms).is_err())
                    {
                        let mut cancelled = self.scheduler.cancel_matching(
                            &scheduler::CancellationSelector::Exact(request.context.clone()),
                            false,
                            now_ms,
                        )?;
                        if !cancelled.iter().any(|effect| {
                            matches!(effect,
                            scheduler::Effect::Complete { request: value, .. }
                                if value.sequence == request.sequence)
                        }) {
                            // No-response controls already have a synthetic Sent
                            // completion in this batch; replace it with cancellation.
                            pending.retain(|effect| {
                                !matches!(effect,
                                scheduler::Effect::Complete { request: value, .. }
                                    if value.sequence == request.sequence)
                            });
                            cancelled.push(scheduler::Effect::Complete {
                                request,
                                outcome: scheduler::Completion::Cancelled,
                            });
                        }
                        self.process_scheduler(cancelled, now_ms, observed_at_epoch_ms, effects)?;
                        pending.extend(self.scheduler.resume(now_ms)?);
                        continue;
                    }
                    self.record_request(&request, "sent", now_ms, None);
                    push_effect(effects, Effect::Write(request))?;
                }
                scheduler::Effect::Complete { request, outcome } => {
                    if let scheduler::Completion::Response(ref payload) = outcome {
                        self.reply_health.accepted(&request, payload, now_ms);
                    }
                    self.record_request(
                        &request,
                        match outcome {
                            scheduler::Completion::Response(_) => "response",
                            scheduler::Completion::Sent => "sent_only",
                            scheduler::Completion::TimedOut => "timeout",
                            scheduler::Completion::QueueFull => "queue_full",
                            scheduler::Completion::Cancelled => "cancelled",
                            scheduler::Completion::StaleGeneration => "stale",
                        },
                        now_ms,
                        match &outcome {
                            scheduler::Completion::Response(payload) => Some(payload),
                            _ => None,
                        },
                    );
                    self.dispatch_completion(
                        request,
                        outcome,
                        now_ms,
                        observed_at_epoch_ms,
                        effects,
                    )?;
                }
                scheduler::Effect::Diagnostic(value) => {
                    push_effect(effects, Effect::Diagnostic(Diagnostic::Scheduler(value)))?;
                }
            }
        }
        Ok(())
    }

    fn dispatch_completion(
        &mut self,
        request: scheduler::ScheduledRequest,
        outcome: scheduler::Completion,
        now_ms: u64,
        observed_at_epoch_ms: i64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        match request.context.clone() {
            scheduler::RequestContext::ControllerFirmware(route) => {
                self.complete_controller_firmware(route, outcome, now_ms, effects)
            }
            scheduler::RequestContext::ControllerRouteVerification(route) => {
                self.complete_controller_route_verification(route, outcome, now_ms, effects)
            }
            scheduler::RequestContext::CanPing => {
                self.complete_controller_can_ping(outcome, now_ms, effects)
            }
            scheduler::RequestContext::RefloatInfo(_) => {
                self.complete_refloat_info(outcome, now_ms, effects)
            }
            scheduler::RequestContext::RefloatPublicProbe {
                route,
                mask1,
                mask2,
            } => self.complete_public_probe(route, mask1, mask2, outcome, now_ms, effects),
            scheduler::RequestContext::RefloatLayout(_) => {
                self.complete_refloat_layout(outcome, now_ms, effects)
            }
            scheduler::RequestContext::RefloatTelemetry(_) => {
                self.complete_refloat_telemetry(outcome, now_ms, observed_at_epoch_ms, effects)
            }
            scheduler::RequestContext::WheelDiameter { route, stage } => {
                self.complete_wheel_diameter(route, stage, outcome, now_ms, effects)
            }
            scheduler::RequestContext::RemoteTiltConfiguration(_) => {
                if let Some(layout) = self.remote_tilt_app_config {
                    self.remote_tilt_motor_output = match outcome {
                        scheduler::Completion::Response(payload)
                            if layout.chuck_disabled(&payload) =>
                        {
                            remote_tilt::MotorOutput::Disabled
                        }
                        _ => remote_tilt::MotorOutput::Unverified,
                    };
                }
                self.publish_state(effects)
            }
            scheduler::RequestContext::CurrentLimits(_) => {
                self.complete_current_limits(outcome, effects)
            }
            scheduler::RequestContext::AuxiliaryCanPing => self.complete_bms(
                request,
                bms::RequestKind::CanScan,
                None,
                outcome,
                now_ms,
                observed_at_epoch_ms,
                effects,
            ),
            scheduler::RequestContext::AuxiliaryFirmware(route) => self.complete_bms(
                request,
                bms::RequestKind::Firmware,
                Some(bms_route(route)?),
                outcome,
                now_ms,
                observed_at_epoch_ms,
                effects,
            ),
            scheduler::RequestContext::BmsValues(route) => self.complete_bms(
                request,
                bms::RequestKind::Values,
                Some(bms_route(route)?),
                outcome,
                now_ms,
                observed_at_epoch_ms,
                effects,
            ),
            scheduler::RequestContext::RefloatControl(_)
            | scheduler::RequestContext::RefloatLighting(_) => {
                self.complete_mutation_request(request, outcome, now_ms, effects)
            }
            scheduler::RequestContext::ControllerShutdown(_) => {
                self.complete_shutdown_request(outcome, now_ms, effects)
            }
            scheduler::RequestContext::RefloatConfigurationSchema { .. }
            | scheduler::RequestContext::RefloatConfigurationValues { .. }
            | scheduler::RequestContext::RefloatConfigurationWrite { .. }
            | scheduler::RequestContext::RefloatConfigurationVerification { .. } => {
                self.complete_configuration_request(request, outcome, now_ms, effects)
            }
        }
    }

    fn complete_mutation_request(
        &mut self,
        request: scheduler::ScheduledRequest,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let observation = matches!(
            request.context,
            scheduler::RequestContext::RefloatLighting(_)
        );
        match outcome {
            scheduler::Completion::Response(payload) => {
                match self.mutations.apply(mutation::Command::ObserveLighting {
                    generation: request.generation,
                    observation_sequence: request.sequence,
                    payload,
                }) {
                    Ok(child) => return self.process_mutation(child, now_ms, effects),
                    Err(mutation::CoordinatorError::InvalidLightingResponse) => {}
                    Err(error) => return Err(error.into()),
                }
            }
            scheduler::Completion::Sent => return Ok(()),
            _ => {}
        }
        if observation {
            return Ok(());
        }
        let Some(token) = self.mutations.snapshot().pending.filter(|token| {
            matches!(
                token.kind,
                mutation::PendingKind::Package
                    | mutation::PendingKind::Flywheel
                    | mutation::PendingKind::Leds
                    | mutation::PendingKind::Headlights
                    | mutation::PendingKind::ClearFatalError
            )
        }) else {
            return Ok(());
        };
        let child = self.mutations.apply(mutation::Command::Fail {
            token,
            reason: mutation::FailureReason::RequestFailed,
        })?;
        self.process_mutation(child, now_ms, effects)
    }

    fn complete_current_limits(
        &mut self,
        outcome: scheduler::Completion,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let scheduler::Completion::Response(payload) = outcome else {
            return Ok(());
        };
        if self.phase != Phase::Ready {
            return Ok(());
        }
        self.motor.snapshot.current_mm = controller_data::wheel_diameter::diameter_mm(&payload);
        self.motor.snapshot.supported =
            self.discovery
                .snapshot()
                .selected
                .as_ref()
                .is_some_and(|s| {
                    controller_data::wheel_diameter::supported_for(
                        &payload,
                        s.identity.major,
                        s.identity.minor,
                    )
                });
        match controller_data::decode_current_limits(&payload) {
            Ok(current_limits) => {
                self.current_limits = Some(current_limits);
                self.publish_state(effects)
            }
            Err(_) => push_effect(
                effects,
                Effect::Diagnostic(Diagnostic::MalformedResponse(
                    MalformedResponse::CurrentLimits,
                )),
            ),
        }
    }

    fn complete_shutdown_request(
        &mut self,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        if outcome == scheduler::Completion::Sent {
            return Ok(());
        }
        let Some(token) = self
            .mutations
            .snapshot()
            .pending
            .filter(|token| token.kind == mutation::PendingKind::ControllerShutdown)
        else {
            return Ok(());
        };
        let child = self
            .mutations
            .apply(mutation::Command::ClearShutdown { token })?;
        self.process_mutation(child, now_ms, effects)
    }

    fn complete_configuration_request(
        &mut self,
        request: scheduler::ScheduledRequest,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let context = match configuration_context(&request.context) {
            Ok(context) => context,
            Err(error) => {
                push_effect(effects, Effect::Diagnostic(Diagnostic::ConfigurationStale))?;
                return Err(error);
            }
        };
        let generation = configuration::Generation(request.generation.0);
        let scheduler::Completion::Response(payload) = outcome else {
            if outcome != scheduler::Completion::Sent {
                if let Some(transition) = self.configuration.request_failed(context, generation) {
                    return self.process_configuration(transition, now_ms, effects);
                }
                push_effect(
                    effects,
                    Effect::Failure(Failure::Configuration(
                        configuration::ServiceError::Unavailable,
                    )),
                )?;
                self.fail_configuration_token(
                    mutation::FailureReason::RequestFailed,
                    now_ms,
                    effects,
                )?;
                self.publish_state(effects)?;
            }
            return Ok(());
        };
        if matches!(
            context,
            configuration::RequestContext::Values {
                defaults: false,
                ..
            }
        ) && !self.current_configuration_allowed(now_ms)
        {
            self.configuration.set_current_mode_allowed(false);
            push_effect(
                effects,
                Effect::Failure(Failure::Configuration(
                    configuration::ServiceError::InvalidState,
                )),
            )?;
            return self.publish_state(effects);
        }
        let response = match configuration_response(&payload) {
            Ok(response) => response,
            Err(_) => {
                if let Some(transition) = self.configuration.request_failed(context, generation) {
                    return self.process_configuration(transition, now_ms, effects);
                }
                push_effect(
                    effects,
                    Effect::Diagnostic(Diagnostic::MalformedResponse(
                        MalformedResponse::RefloatConfiguration,
                    )),
                )?;
                push_effect(
                    effects,
                    Effect::Failure(Failure::Configuration(
                        configuration::ServiceError::MalformedResponse,
                    )),
                )?;
                self.fail_configuration_token(
                    mutation::FailureReason::RequestFailed,
                    now_ms,
                    effects,
                )?;
                self.publish_state(effects)?;
                return Ok(());
            }
        };
        match self.configuration.accept(response, context, generation) {
            Ok(transition) => {
                self.process_configuration(transition, now_ms, effects)?;
                if self.configuration_token.is_some()
                    && self.configuration.snapshot().pending.is_none()
                {
                    self.complete_configuration_token(now_ms, effects)?;
                }
            }
            Err(error) => {
                if let Some(transition) = self.configuration.request_failed(context, generation) {
                    return self.process_configuration(transition, now_ms, effects);
                }
                push_effect(effects, Effect::Failure(Failure::Configuration(error)))?;
                self.fail_configuration_token(
                    mutation::FailureReason::RequestFailed,
                    now_ms,
                    effects,
                )?;
                self.publish_state(effects)?;
            }
        }
        Ok(())
    }

    fn complete_controller_firmware(
        &mut self,
        route: scheduler::Route,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let decode = match route {
            scheduler::Route::Direct => firmware::decode,
            scheduler::Route::Can(_) => firmware::decode_can_identity,
        };
        match outcome {
            scheduler::Completion::Response(payload) => match decode(&payload) {
                Ok(identity) => {
                    let route = discovery_route(route)?;
                    if route == discovery::Route::Direct {
                        let routed = bms::RoutedIdentity {
                            route,
                            identity: identity.clone(),
                        };
                        if bms::supports_bms(&routed) {
                            return self.start_standalone_bms(identity, now_ms, effects);
                        }
                        let transition = self.discovery.accept_transport(
                            identity,
                            self.preferred_controller_can_id,
                            self.routing_hint,
                        );
                        self.process_discovery(transition, now_ms, effects)
                    } else {
                        let discovery::Route::Can(can_id) = route else {
                            unreachable!();
                        };
                        if identity.hardware_type == firmware::MOTOR_HARDWARE_TYPE {
                            self.unverified_controller =
                                Some(discovery::RoutedIdentity { route, identity });
                            let facts = scheduler::RequestFacts {
                                payload: routed_payload(
                                    route,
                                    &controller_data::CONTROLLER_CAN_ID_REQUEST,
                                )?,
                                expected_response: scheduler::ExpectedResponse {
                                    command: controller_data::CONTROLLER_CAN_ID_REQUEST[0],
                                    refloat_command: None,
                                },
                                priority: scheduler::Priority::ControllerIdentification,
                                context: scheduler::RequestContext::ControllerRouteVerification(
                                    scheduler::Route::Can(can_id),
                                ),
                                timeout_ms: timeout::PROBE_MS,
                                generation: self.scheduler.snapshot().generation,
                                expects_response: true,
                            };
                            return self.enqueue(facts, now_ms, effects);
                        }
                        let transition =
                            self.discovery
                                .accept_can_identity(can_id, identity, self.continuity);
                        self.process_discovery(transition, now_ms, effects)
                    }
                }
                Err(_) => self.fail_discovery_response(
                    discovery::IssueCode::UnsupportedController,
                    MalformedResponse::Firmware,
                    now_ms,
                    effects,
                ),
            },
            scheduler::Completion::TimedOut | scheduler::Completion::QueueFull => match route {
                scheduler::Route::Direct if self.direct_firmware_attempt == 1 => {
                    self.direct_firmware_attempt = 2;
                    let facts = discovery_request_facts(
                        DiscoveryRequest::Firmware {
                            route: discovery::Route::Direct,
                            direct_attempt: 2,
                        },
                        self.scheduler.snapshot().generation,
                    )?;
                    self.enqueue(facts, now_ms, effects)
                }
                scheduler::Route::Direct => {
                    let generation = self.discovery.snapshot().identification_generation;
                    let transition = self.discovery.identification_timed_out(generation);
                    self.process_discovery(transition, now_ms, effects)
                }
                scheduler::Route::Can(can_id) => {
                    let generation = self.discovery.snapshot().probe_generation;
                    let transition = if outcome == scheduler::Completion::TimedOut {
                        self.discovery.can_probe_timed_out(can_id, generation)
                    } else {
                        self.discovery.reject_can_probe(can_id, generation)
                    };
                    self.process_discovery(transition, now_ms, effects)
                }
            },
            scheduler::Completion::Cancelled | scheduler::Completion::StaleGeneration => Ok(()),
            scheduler::Completion::Sent => {
                push_effect(effects, Effect::Diagnostic(Diagnostic::UnexpectedResponse))
            }
        }
    }

    fn complete_controller_route_verification(
        &mut self,
        route: scheduler::Route,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let Some(pending) = self.unverified_controller.take() else {
            return Ok(());
        };
        let scheduler::Route::Can(can_id) = route else {
            return Err(CoordinatorError::InvalidPayload);
        };
        if pending.route != discovery::Route::Can(can_id) {
            return Err(CoordinatorError::InvalidPayload);
        }
        match outcome {
            scheduler::Completion::Response(payload)
                if controller_data::decode_controller_can_id(&payload) == Ok(can_id) =>
            {
                let transition =
                    self.discovery
                        .accept_can_identity(can_id, pending.identity, self.continuity);
                self.process_discovery(transition, now_ms, effects)
            }
            scheduler::Completion::Cancelled | scheduler::Completion::StaleGeneration => Ok(()),
            _ => {
                // A false scan address, malformed reply or timeout cannot
                // become a candidate or overwrite a saved routing hint.
                push_effect(effects, Effect::Diagnostic(Diagnostic::UnexpectedResponse))?;
                let generation = self.discovery.snapshot().probe_generation;
                let transition = self.discovery.reject_can_probe(can_id, generation);
                self.process_discovery(transition, now_ms, effects)
            }
        }
    }

    fn complete_controller_can_ping(
        &mut self,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        match outcome {
            scheduler::Completion::Response(payload) => match can_ids(&payload) {
                Ok(can_ids) => {
                    let transition = self.discovery.accept_can_ids(&can_ids, self.continuity);
                    self.process_discovery(transition, now_ms, effects)
                }
                Err(kind) => self.fail_discovery_response(
                    discovery::IssueCode::TooManyCanDevices,
                    kind,
                    now_ms,
                    effects,
                ),
            },
            scheduler::Completion::TimedOut | scheduler::Completion::QueueFull => {
                let generation = self.discovery.snapshot().identification_generation;
                let transition = self.discovery.identification_timed_out(generation);
                self.process_discovery(transition, now_ms, effects)
            }
            scheduler::Completion::Cancelled | scheduler::Completion::StaleGeneration => Ok(()),
            scheduler::Completion::Sent => {
                push_effect(effects, Effect::Diagnostic(Diagnostic::UnexpectedResponse))
            }
        }
    }

    fn complete_refloat_info(
        &mut self,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        match outcome {
            scheduler::Completion::Response(payload) => {
                let identity = match compatibility::decode_info_identity(&payload) {
                    Ok(identity) => identity,
                    Err(_) => {
                        return self.fail_discovery_response(
                            discovery::IssueCode::RefloatInfoInvalid,
                            MalformedResponse::RefloatInfo,
                            now_ms,
                            effects,
                        );
                    }
                };
                self.refloat_git_hash = compatibility::info_git_hash(&payload);
                self.reported_refloat_version = Some(identity.to_string());
                let admitted = compatibility::decode_info(&payload)
                    .ok()
                    .and_then(|version| {
                        compatibility::compatibility(version).map(|profile| (version, profile))
                    });
                match admitted {
                    Some((version, profile)) => {
                        self.refloat_version = Some(version);
                        self.refloat_gnss = compatibility::decode_info_capabilities(&payload)
                            .is_ok_and(|capabilities| {
                                capabilities & compatibility::INFO_CAPABILITY_GNSS != 0
                            });
                        let transition = self.discovery.accept_refloat_profile(profile);
                        self.process_discovery(transition, now_ms, effects)
                    }
                    None => {
                        if let (Some(version), Some(route)) = (
                            compatibility::public_read_candidate(&payload),
                            self.discovery.snapshot().route,
                        ) {
                            self.refloat_version = Some(version);
                            return self.probe_public_read(
                                scheduler_route(route)?,
                                dynamic::PUBLIC_CORE_MASK1,
                                0,
                                now_ms,
                                effects,
                            );
                        }
                        let transition = self
                            .discovery
                            .mark_failure(discovery::IssueCode::UnsupportedRefloat);
                        self.process_discovery(transition, now_ms, effects)
                    }
                }
            }
            scheduler::Completion::TimedOut | scheduler::Completion::QueueFull => {
                let transition = self
                    .discovery
                    .mark_failure(discovery::IssueCode::IdentificationTimeout);
                self.process_discovery(transition, now_ms, effects)
            }
            scheduler::Completion::Cancelled | scheduler::Completion::StaleGeneration => Ok(()),
            scheduler::Completion::Sent => {
                push_effect(effects, Effect::Diagnostic(Diagnostic::UnexpectedResponse))
            }
        }
    }

    fn probe_public_read(
        &mut self,
        route: scheduler::Route,
        mask1: u32,
        mask2: u32,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let payload = dynamic::selectable_request(mask1, mask2);
        self.enqueue(
            scheduler::RequestFacts {
                payload: routed_scheduler_payload(route, &payload)?,
                expected_response: expected_response(&payload)?,
                priority: scheduler::Priority::ControllerIdentification,
                context: scheduler::RequestContext::RefloatPublicProbe {
                    route,
                    mask1,
                    mask2,
                },
                timeout_ms: timeout::TELEMETRY_MS,
                generation: self.scheduler.snapshot().generation,
                expects_response: true,
            },
            now_ms,
            effects,
        )
    }

    fn complete_public_probe(
        &mut self,
        route: scheduler::Route,
        mask1: u32,
        mask2: u32,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        if matches!(
            outcome,
            scheduler::Completion::Cancelled | scheduler::Completion::StaleGeneration
        ) {
            return Ok(());
        }
        let usable = matches!(outcome, scheduler::Completion::Response(payload)
            if dynamic::decode_public_selectable(mask1, mask2, &payload).is_ok());
        match mask1 {
            dynamic::PUBLIC_CORE_MASK1 if usable => {
                self.public_reads = Some(telemetry::PublicReadGroups::default());
                self.probe_public_read(route, dynamic::PUBLIC_NUMERIC_MASK1, 0, now_ms, effects)
            }
            dynamic::PUBLIC_CORE_MASK1 => {
                let transition = self
                    .discovery
                    .mark_failure(discovery::IssueCode::UnsupportedRefloat);
                self.process_discovery(transition, now_ms, effects)
            }
            dynamic::PUBLIC_NUMERIC_MASK1 => {
                if let Some(groups) = self.public_reads.as_mut() {
                    groups.numeric = usable;
                    self.probe_public_read(route, 0, dynamic::PUBLIC_SLOW_MASK2, now_ms, effects)?;
                }
                Ok(())
            }
            _ => {
                if let Some(groups) = self.public_reads.as_mut() {
                    groups.slow = usable;
                    self.prepare_activation(effects)?;
                }
                Ok(())
            }
        }
    }

    fn complete_refloat_layout(
        &mut self,
        outcome: scheduler::Completion,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let request_outcome = telemetry_outcome(&outcome);
        let child = self.telemetry.apply(telemetry::Command::RequestCompleted {
            service_generation: self.generation.0,
            kind: telemetry::RequestKind::Layout,
            outcome: request_outcome,
        })?;
        self.process_telemetry(child, now_ms, effects)?;
        let scheduler::Completion::Response(payload) = outcome else {
            return Ok(());
        };
        let layout = dynamic::decode_layout(&payload);
        let supported = layout.as_ref().is_ok_and(layout_is_admitted);
        let child = self
            .telemetry
            .apply(telemetry::Command::LayoutEstablished {
                service_generation: self.generation.0,
            })?;
        self.process_telemetry(child, now_ms, effects)?;
        if let Ok(layout) = layout {
            if supported {
                self.dynamic_layout = Some(layout);
            }
        } else {
            push_effect(
                effects,
                Effect::Diagnostic(Diagnostic::MalformedResponse(
                    MalformedResponse::RefloatLayout,
                )),
            )?;
        }
        let transition = self.discovery.accept_telemetry_layout(supported);
        self.process_discovery(transition, now_ms, effects)
    }

    fn complete_refloat_telemetry(
        &mut self,
        outcome: scheduler::Completion,
        now_ms: u64,
        observed_at_epoch_ms: i64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let pending = self.telemetry.snapshot().pending_request;
        let Some(kind) = pending else {
            return push_effect(effects, Effect::Diagnostic(Diagnostic::UnexpectedResponse));
        };
        let child = self.telemetry.apply(telemetry::Command::RequestCompleted {
            service_generation: self.generation.0,
            kind,
            outcome: telemetry_outcome(&outcome),
        })?;
        self.process_telemetry(child, now_ms, effects)?;
        let scheduler::Completion::Response(payload) = outcome else {
            return Ok(());
        };
        let decoded = match kind {
            telemetry::RequestKind::Realtime => self
                .dynamic_layout
                .as_ref()
                .and_then(|layout| dynamic::decode_realtime(layout, &payload).ok())
                .map(telemetry::DecodedTelemetry::Dynamic),
            telemetry::RequestKind::Legacy | telemetry::RequestKind::Compact => {
                legacy::decode(&payload)
                    .ok()
                    .map(telemetry::DecodedTelemetry::Legacy)
            }
            telemetry::RequestKind::SelectableSlow if self.public_reads.is_some() => {
                dynamic::decode_public_selectable(0, dynamic::PUBLIC_SLOW_MASK2, &payload)
                    .ok()
                    .map(telemetry::DecodedTelemetry::Selectable)
            }
            telemetry::RequestKind::SelectableFast => match self.public_reads {
                Some(groups) => dynamic::decode_public_selectable(groups.fast_mask1(), 0, &payload),
                None => dynamic::decode_selectable(dynamic::SELECTABLE_FAST_MASK1, 0, &payload),
            }
            .ok()
            .map(telemetry::DecodedTelemetry::Selectable),
            telemetry::RequestKind::SelectableSlow => dynamic::decode_selectable(
                dynamic::SELECTABLE_SLOW_MASK1,
                dynamic::SELECTABLE_SLOW_MASK2
                    | if self.refloat_gnss {
                        dynamic::SELECTABLE_GNSS_MASK2
                    } else {
                        0
                    },
                &payload,
            )
            .ok()
            .map(telemetry::DecodedTelemetry::Selectable),
            telemetry::RequestKind::SelectableFault => legacy::decode_fault_only(&payload)
                .ok()
                .map(telemetry::DecodedTelemetry::SelectableFault),
            telemetry::RequestKind::Alerts => {
                dynamic::alerts::decode_alerts_for_profile(&payload, self.imu_timeout_available())
                    .ok()
                    .filter(|alerts| self.public_reads.is_none() || alerts.records.is_empty())
                    .map(telemetry::DecodedTelemetry::Alerts)
            }
            telemetry::RequestKind::Layout => None,
        };
        let Some(decoded) = decoded else {
            let child = self.telemetry.apply(telemetry::Command::DecodeFailed {
                service_generation: self.generation.0,
                kind,
            })?;
            self.process_telemetry(child, now_ms, effects)?;
            return push_effect(
                effects,
                Effect::Diagnostic(Diagnostic::MalformedResponse(
                    MalformedResponse::RefloatTelemetry,
                )),
            );
        };
        let child = self.telemetry.apply(telemetry::Command::Receive {
            service_generation: self.generation.0,
            telemetry: Box::new(decoded),
            now_ms,
            observed_at_epoch_ms,
        })?;
        self.process_telemetry(child, now_ms, effects)
    }

    #[allow(clippy::too_many_arguments)]
    fn complete_bms(
        &mut self,
        _request: scheduler::ScheduledRequest,
        kind: bms::RequestKind,
        route: Option<bms::Route>,
        outcome: scheduler::Completion,
        now_ms: u64,
        observed_at_epoch_ms: i64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let snapshot = self.bms.snapshot();
        let child = self.bms.apply(bms::Command::RequestCompleted {
            service_generation: self.generation.0,
            auxiliary_generation: snapshot.auxiliary_generation,
            kind,
            route,
            outcome: bms_outcome(&outcome),
        })?;
        self.process_bms(child, now_ms, effects)?;
        let scheduler::Completion::Response(payload) = outcome else {
            return Ok(());
        };
        let snapshot = self.bms.snapshot();
        let child = match kind {
            bms::RequestKind::CanScan => match can_ids(&payload) {
                Ok(can_ids) => self.bms.apply(bms::Command::AcceptCanIds {
                    service_generation: self.generation.0,
                    auxiliary_generation: snapshot.auxiliary_generation,
                    can_ids,
                })?,
                Err(_) => self.bms.apply(bms::Command::DecodeFailed {
                    service_generation: self.generation.0,
                    auxiliary_generation: snapshot.auxiliary_generation,
                    kind,
                    route,
                })?,
            },
            bms::RequestKind::Firmware => match (route, firmware::decode_can_identity(&payload)) {
                (Some(route), Ok(identity)) => self.bms.apply(bms::Command::AcceptFirmware {
                    service_generation: self.generation.0,
                    auxiliary_generation: snapshot.auxiliary_generation,
                    identity: bms::RoutedIdentity { route, identity },
                })?,
                _ => self.bms.apply(bms::Command::DecodeFailed {
                    service_generation: self.generation.0,
                    auxiliary_generation: snapshot.auxiliary_generation,
                    kind,
                    route,
                })?,
            },
            bms::RequestKind::Values => match route {
                Some(route) => self.bms.apply(bms::Command::ReceiveValues {
                    service_generation: self.generation.0,
                    auxiliary_generation: snapshot.auxiliary_generation,
                    route,
                    payload,
                    observed_at_epoch_ms,
                })?,
                None => Vec::new(),
            },
        };
        self.process_bms(child, now_ms, effects)
    }

    fn process_mutation(
        &mut self,
        child_effects: Vec<mutation::Effect>,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        for effect in child_effects {
            match effect {
                mutation::Effect::Publish(_) => self.publish_state(effects)?,
                mutation::Effect::Submit { token, request } => {
                    self.enqueue(request, now_ms, effects)?;
                    if self.mutations.snapshot().pending == Some(token)
                        && let Some((timer, interval_ms)) = mutation_timer(token)
                    {
                        push_effect(
                            effects,
                            Effect::ReplaceTimer {
                                token: TimerToken::Mutation(timer),
                                interval_ms,
                            },
                        )?;
                    }
                }
                mutation::Effect::SubmitObservation(request) => {
                    // Periodic lighting reads are replaceable observations.
                    // A slow controller must not build a backlog of duplicates.
                    if !self.scheduler.has_pending(&request.context) {
                        self.enqueue(request, now_ms, effects)?;
                    }
                }
                mutation::Effect::Lease(token) => {
                    if token.kind == mutation::PendingKind::WheelDiameter {
                        self.motor.token = Some(token);
                    } else {
                        self.configuration_token = Some(token);
                    }
                }
                mutation::Effect::Idempotent(_) => {
                    push_effect(effects, Effect::Mutation(MutationEvent::Idempotent))?;
                    self.publish_state(effects)?;
                }
                mutation::Effect::Confirmed(token) => {
                    if let Some((timer, _)) = mutation_timer(token) {
                        push_effect(effects, Effect::CancelTimer(TimerToken::Mutation(timer)))?;
                    }
                    if self.configuration_token == Some(token) {
                        self.configuration_token = None;
                    }
                    push_effect(effects, Effect::Mutation(MutationEvent::Confirmed(token)))?;
                }
                mutation::Effect::Released(token) => {
                    if let Some((timer, _)) = mutation_timer(token) {
                        push_effect(effects, Effect::CancelTimer(TimerToken::Mutation(timer)))?;
                    }
                    if self.configuration_token == Some(token) {
                        self.configuration_token = None;
                    }
                    push_effect(effects, Effect::Mutation(MutationEvent::Released(token)))?;
                }
                mutation::Effect::Failed { token, reason } => {
                    if self.motor.token == Some(token) {
                        self.motor.token = None;
                        self.motor.snapshot.pending = false;
                        self.motor.snapshot.outcome = Some(false);
                        self.motor.written.clear();
                    }
                    if let Some((timer, _)) = mutation_timer(token) {
                        push_effect(effects, Effect::CancelTimer(TimerToken::Mutation(timer)))?;
                    }
                    if self.configuration_token == Some(token) {
                        self.configuration
                            .abort_active_operation(configuration::Generation(token.generation.0));
                        self.configuration_token = None;
                    }
                    push_effect(
                        effects,
                        Effect::Failure(Failure::Mutation { token, reason }),
                    )?;
                    push_effect(
                        effects,
                        Effect::Mutation(MutationEvent::Failed { token, reason }),
                    )?;
                }
                mutation::Effect::Diagnostic(value) => {
                    push_effect(effects, Effect::Diagnostic(Diagnostic::Mutation(value)))?;
                }
            }
        }
        Ok(())
    }

    fn enable_limited_configuration_safety(
        &mut self,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        if self.phase != Phase::Ready
            || self.public_reads.is_none()
            || !self.configuration.write_protocol_supported()
            || self
                .mutations
                .snapshot()
                .controls
                .is_some_and(|controls| controls.imu_timeout_available)
        {
            return Ok(());
        }
        let child = self
            .mutations
            .apply(mutation::Command::EnableLimitedConfigurationSafety)?;
        let writable = self.mutations.configuration_writes_permitted();
        self.configuration.set_limited_write_access(writable);
        if writable {
            self.telemetry.enable_configuration_safety_alerts(now_ms);
        }
        self.process_mutation(child, now_ms, effects)
    }

    fn process_configuration(
        &mut self,
        transition: configuration::Transition,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        self.enable_limited_configuration_safety(now_ms, effects)?;
        if let Some(cache) = transition.cache {
            push_effect(
                effects,
                Effect::ApplyConfigurationCache(ConfigurationCacheEffect(cache)),
            )?;
        }
        if let Some(request) = transition.request {
            let facts = configuration_request_facts(request, self.scheduler.snapshot().generation)?;
            self.enqueue(facts, now_ms, effects)?;
        }
        if self.remote_tilt_app_config.is_some()
            && self.remote_tilt_motor_output == remote_tilt::MotorOutput::Unchecked
            && self.refloat_uart_tilt_configured()
            && let Some(route) = self.discovery.snapshot().route
        {
            // The probe is attempted once per selected controller. Until a
            // matching reply arrives, the output state remains unverified.
            self.remote_tilt_motor_output = remote_tilt::MotorOutput::Pending;
            let generation = self.scheduler.snapshot().generation;
            self.enqueue(
                remote_tilt::read_config(scheduler_route(route)?, generation)?,
                now_ms,
                effects,
            )?;
        }
        self.publish_state(effects)
    }

    fn complete_configuration_token(
        &mut self,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let Some(token) = self.configuration_token else {
            return Ok(());
        };
        let child = self
            .mutations
            .apply(mutation::Command::CompleteConfiguration { token })?;
        self.process_mutation(child, now_ms, effects)
    }

    fn fail_configuration_token(
        &mut self,
        reason: mutation::FailureReason,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        let Some(token) = self.configuration_token else {
            return Ok(());
        };
        let child = self
            .mutations
            .apply(mutation::Command::Fail { token, reason })?;
        self.process_mutation(child, now_ms, effects)
    }

    fn process_telemetry(
        &mut self,
        child_effects: Vec<telemetry::Effect>,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        for effect in child_effects {
            match effect {
                telemetry::Effect::ReplaceTimer { token, interval_ms } => push_effect(
                    effects,
                    Effect::ReplaceTimer {
                        token: TimerToken::Refloat(token),
                        interval_ms,
                    },
                )?,
                telemetry::Effect::CancelTimer(token) => {
                    push_effect(effects, Effect::CancelTimer(TimerToken::Refloat(token)))?;
                }
                telemetry::Effect::Enqueue { facts, .. } => {
                    self.enqueue(facts, now_ms, effects)?;
                }
                telemetry::Effect::PublishFaultHistory(observation) => {
                    push_effect(effects, Effect::PublishFaultHistory(observation))?;
                }
                telemetry::Effect::Publish(sample) => {
                    if !self.current_configuration_allowed(now_ms) {
                        self.configuration.set_current_mode_allowed(false);
                    }
                    self.last_telemetry_ms = Some(now_ms);
                    self.configuration_state_known =
                        sample.package_mode.is_some() && sample.package_state.is_some();
                    self.remote_tilt_balancing = sample.package_state
                        == Some(telemetry::PackageState::Running)
                        && sample.package_mode == Some(telemetry::PackageMode::Normal);
                    if self.mutations.snapshot().configured {
                        let mutation_effects =
                            self.mutations.apply(mutation::Command::ObserveTelemetry {
                                generation: self.scheduler.snapshot().generation,
                                sample: sample.clone(),
                            })?;
                        self.process_mutation(mutation_effects, now_ms, effects)?;
                    }
                    if self.public_reads.is_some() {
                        let transition = self.configuration.set_current_mode_allowed(
                            sample.package_mode == Some(telemetry::PackageMode::Normal),
                        );
                        self.process_configuration(transition, now_ms, effects)?;
                    }
                    if let Some(mode) = sample.package_mode {
                        let flywheel = mode == telemetry::PackageMode::Flywheel;
                        if self.public_reads.is_none() {
                            let transition = self.configuration.set_flywheel(flywheel);
                            self.process_configuration(transition, now_ms, effects)?;
                        }
                        if flywheel {
                            let scheduler_effects = self.scheduler.cancel_matching(
                                &scheduler::CancellationSelector::FlywheelProhibited {
                                    preserve_refloat_control: self
                                        .mutations
                                        .snapshot()
                                        .pending
                                        .is_some_and(|token| {
                                            token.kind == mutation::PendingKind::Flywheel
                                        }),
                                },
                                true,
                                now_ms,
                            )?;
                            self.process_scheduler(scheduler_effects, now_ms, 1, effects)?;
                        }
                    }
                    push_effect(effects, Effect::PublishTelemetry(sample))?;
                }
                telemetry::Effect::Failure(failure) => {
                    push_effect(effects, Effect::Failure(Failure::Telemetry(failure)))?;
                }
                telemetry::Effect::Diagnostic(value) => {
                    push_effect(effects, Effect::Diagnostic(Diagnostic::Telemetry(value)))?;
                }
            }
        }
        Ok(())
    }

    fn process_bms(
        &mut self,
        child_effects: Vec<bms::Effect>,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        for effect in child_effects {
            match effect {
                bms::Effect::UpdateHint(hint) => {
                    push_effect(effects, Effect::UpdateBmsRoutingHint(hint))?
                }
                bms::Effect::Enqueue { facts, .. } => self.enqueue(facts, now_ms, effects)?,
                bms::Effect::ReplaceTimer { token, interval_ms } => push_effect(
                    effects,
                    Effect::ReplaceTimer {
                        token: TimerToken::Bms(token),
                        interval_ms,
                    },
                )?,
                bms::Effect::CancelTimer(token) => {
                    push_effect(effects, Effect::CancelTimer(TimerToken::Bms(token)))?;
                }
                bms::Effect::PublishState(snapshot) => {
                    push_effect(effects, Effect::PublishBmsState(snapshot))?;
                }
                bms::Effect::PublishObservation(observation) => {
                    push_effect(
                        effects,
                        Effect::PublishBmsObservation(Box::new(observation)),
                    )?;
                }
                bms::Effect::Diagnostic(value) => {
                    push_effect(effects, Effect::Diagnostic(Diagnostic::Bms(value)))?;
                }
            }
        }
        Ok(())
    }

    fn fail_discovery_response(
        &mut self,
        code: discovery::IssueCode,
        malformed: MalformedResponse,
        now_ms: u64,
        effects: &mut Vec<Effect>,
    ) -> Result<(), CoordinatorError> {
        push_effect(
            effects,
            Effect::Diagnostic(Diagnostic::MalformedResponse(malformed)),
        )?;
        let transition = self.discovery.mark_failure(code);
        self.process_discovery(transition, now_ms, effects)
    }

    fn publish_state(&self, effects: &mut Vec<Effect>) -> Result<(), CoordinatorError> {
        push_effect(effects, Effect::PublishState(Box::new(self.snapshot())))
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum DiscoveryRequest {
    Firmware {
        route: discovery::Route,
        direct_attempt: u8,
    },
    CanPing,
    RefloatInfo {
        route: discovery::Route,
    },
}

fn discovery_request_facts(
    request: DiscoveryRequest,
    generation: scheduler::Generation,
) -> Result<scheduler::RequestFacts, CoordinatorError> {
    let (payload, expected_response, context, timeout_ms) = match request {
        DiscoveryRequest::Firmware {
            route,
            direct_attempt,
        } => {
            let timeout_ms = match (route, direct_attempt) {
                (discovery::Route::Direct, 1) => timeout::FIRST_FIRMWARE_MS,
                (discovery::Route::Direct, _) => {
                    timeout::IDENTIFICATION_MS - timeout::FIRST_FIRMWARE_MS
                }
                (discovery::Route::Can(_), _) => timeout::PROBE_MS,
            };
            let scheduler_route = scheduler_route(route)?;
            (
                routed_payload(route, &[GET_FIRMWARE_VERSION_COMMAND])?,
                scheduler::ExpectedResponse {
                    command: GET_FIRMWARE_VERSION_COMMAND,
                    refloat_command: None,
                },
                scheduler::RequestContext::ControllerFirmware(scheduler_route),
                timeout_ms,
            )
        }
        DiscoveryRequest::CanPing => (
            vec![PING_CAN_COMMAND],
            scheduler::ExpectedResponse {
                command: PING_CAN_COMMAND,
                refloat_command: None,
            },
            scheduler::RequestContext::CanPing,
            timeout::CAN_SCAN_MS,
        ),
        DiscoveryRequest::RefloatInfo { route } => {
            let scheduler_route = scheduler_route(route)?;
            (
                routed_payload(route, &compatibility::info_request())?,
                scheduler::ExpectedResponse {
                    command: CUSTOM_APP_DATA_COMMAND,
                    refloat_command: Some(REFLOAT_INFO_COMMAND),
                },
                scheduler::RequestContext::RefloatInfo(scheduler_route),
                timeout::IDENTIFICATION_MS,
            )
        }
    };
    Ok(scheduler::RequestFacts {
        payload,
        expected_response,
        priority: scheduler::Priority::ControllerIdentification,
        context,
        timeout_ms,
        generation,
        expects_response: true,
    })
}

fn current_limits_request_facts(
    route: scheduler::Route,
    generation: scheduler::Generation,
) -> Result<scheduler::RequestFacts, CoordinatorError> {
    Ok(scheduler::RequestFacts {
        payload: routed_scheduler_payload(route, &[controller_data::COMM_GET_MCCONF])?,
        expected_response: scheduler::ExpectedResponse {
            command: controller_data::COMM_GET_MCCONF,
            refloat_command: None,
        },
        priority: scheduler::Priority::ControllerWork,
        context: scheduler::RequestContext::CurrentLimits(route),
        timeout_ms: timeout::PROBE_MS,
        generation,
        expects_response: true,
    })
}

fn routed_payload(route: discovery::Route, payload: &[u8]) -> Result<Vec<u8>, CoordinatorError> {
    match route {
        discovery::Route::Direct => Ok(payload.to_vec()),
        discovery::Route::Can(can_id) => {
            validate_can_id(can_id)?;
            let mut routed = Vec::with_capacity(payload.len() + 2);
            routed.extend([FORWARD_CAN_COMMAND, can_id]);
            routed.extend(payload);
            Ok(routed)
        }
    }
}

fn expected_response(payload: &[u8]) -> Result<scheduler::ExpectedResponse, CoordinatorError> {
    let Some(&command) = payload.first() else {
        return Err(CoordinatorError::InvalidPayload);
    };
    let refloat_command = (command == CUSTOM_APP_DATA_COMMAND)
        .then(|| payload.get(2).copied())
        .flatten();
    Ok(scheduler::ExpectedResponse {
        command,
        refloat_command,
    })
}

fn can_ids(payload: &[u8]) -> Result<Vec<u8>, MalformedResponse> {
    if payload.first() != Some(&PING_CAN_COMMAND) {
        return Err(MalformedResponse::CanInventory);
    }
    let mut present = [false; 254];
    for &can_id in &payload[1..] {
        if can_id > 253 {
            return Err(MalformedResponse::CanInventory);
        }
        present[usize::from(can_id)] = true;
    }
    Ok(present
        .iter()
        .enumerate()
        .filter_map(|(can_id, present)| present.then_some(can_id as u8))
        .collect())
}

fn layout_is_admitted(layout: &dynamic::DynamicLayout) -> bool {
    let fields: Vec<&[u8]> = layout
        .always_present()
        .iter()
        .map(String::as_bytes)
        .collect();
    let runtime: Vec<&[u8]> = layout.running_only().iter().map(String::as_bytes).collect();
    compatibility::admit_dynamic_layout(&fields, &runtime).is_ok()
}

fn telemetry_family(profile: compatibility::TelemetryProfile) -> telemetry::TelemetryFamily {
    match profile.family() {
        compatibility::TelemetryFamily::LegacyFixed => telemetry::TelemetryFamily::LegacyFixed,
        compatibility::TelemetryFamily::Dynamic => telemetry::TelemetryFamily::Dynamic,
        compatibility::TelemetryFamily::Selectable => telemetry::TelemetryFamily::Selectable,
    }
}

fn telemetry_outcome(outcome: &scheduler::Completion) -> telemetry::RequestOutcome {
    match outcome {
        scheduler::Completion::Response(_) => telemetry::RequestOutcome::Response,
        scheduler::Completion::Sent => telemetry::RequestOutcome::Sent,
        scheduler::Completion::TimedOut => telemetry::RequestOutcome::TimedOut,
        scheduler::Completion::QueueFull => telemetry::RequestOutcome::QueueFull,
        scheduler::Completion::Cancelled => telemetry::RequestOutcome::Cancelled,
        scheduler::Completion::StaleGeneration => telemetry::RequestOutcome::StaleGeneration,
    }
}

fn bms_outcome(outcome: &scheduler::Completion) -> bms::RequestOutcome {
    match outcome {
        scheduler::Completion::Response(_) => bms::RequestOutcome::Response,
        scheduler::Completion::Sent => bms::RequestOutcome::Sent,
        scheduler::Completion::TimedOut => bms::RequestOutcome::TimedOut,
        scheduler::Completion::QueueFull => bms::RequestOutcome::QueueFull,
        scheduler::Completion::Cancelled => bms::RequestOutcome::Cancelled,
        scheduler::Completion::StaleGeneration => bms::RequestOutcome::StaleGeneration,
    }
}

fn mutation_timer(token: mutation::MutationToken) -> Option<(MutationTimerToken, u64)> {
    match token.kind {
        mutation::PendingKind::ControllerShutdown => Some((
            MutationTimerToken::Shutdown(token),
            mutation::SHUTDOWN_TIMEOUT_MS,
        )),
        mutation::PendingKind::Package
        | mutation::PendingKind::Flywheel
        | mutation::PendingKind::Leds
        | mutation::PendingKind::Headlights
        | mutation::PendingKind::ClearFatalError => {
            Some((MutationTimerToken::Confirmation(token), timeout::CONTROL_MS))
        }
        mutation::PendingKind::WheelDiameter
        | mutation::PendingKind::ConfigurationWrite
        | mutation::PendingKind::TuneApply => None,
    }
}

fn configuration_firmware(identity: &firmware::FirmwareIdentity) -> configuration::FirmwareFacts {
    configuration::FirmwareFacts {
        major: identity.major,
        minor: identity.minor,
        hardware_name: identity.hardware_name.clone(),
        custom_configuration_count: identity.custom_configuration_count,
        hardware_configuration_crc: identity.hardware_configuration_crc,
    }
}

const fn configuration_route(route: scheduler::Route) -> configuration::Route {
    match route {
        scheduler::Route::Direct => configuration::Route(0),
        scheduler::Route::Can(can_id) => configuration::Route(can_id as u32 + 1),
    }
}

fn scheduler_configuration_route(
    route: configuration::Route,
) -> Result<scheduler::Route, CoordinatorError> {
    match route.0 {
        0 => Ok(scheduler::Route::Direct),
        1..=254 => Ok(scheduler::Route::Can((route.0 - 1) as u8)),
        _ => Err(CoordinatorError::InvalidCanId),
    }
}

fn configuration_request_facts(
    request: configuration::RequestEffect,
    generation: scheduler::Generation,
) -> Result<scheduler::RequestFacts, CoordinatorError> {
    let (route, body, expected_command, context) = match request {
        configuration::RequestEffect::SchemaChunk {
            route,
            length,
            offset,
            operation,
        } => {
            let body = custom_configuration::schema_request(
                configuration::REFLOAT_INDEX,
                i64::try_from(length).map_err(|_| CoordinatorError::InvalidPayload)?,
                i64::try_from(offset).map_err(|_| CoordinatorError::InvalidPayload)?,
            )?
            .to_vec();
            let scheduler_route = scheduler_configuration_route(route)?;
            (
                scheduler_route,
                body,
                custom_configuration::GET_SCHEMA_COMMAND,
                scheduler::RequestContext::RefloatConfigurationSchema {
                    route: scheduler_route,
                    index: configuration::REFLOAT_INDEX,
                    offset,
                    operation: operation.0,
                },
            )
        }
        configuration::RequestEffect::Values {
            route,
            defaults,
            operation,
        } => {
            let scheduler_route = scheduler_configuration_route(route)?;
            let command = if defaults {
                custom_configuration::GET_DEFAULT_COMMAND
            } else {
                custom_configuration::GET_CURRENT_COMMAND
            };
            (
                scheduler_route,
                custom_configuration::values_request(configuration::REFLOAT_INDEX, defaults)
                    .to_vec(),
                command,
                scheduler::RequestContext::RefloatConfigurationValues {
                    route: scheduler_route,
                    index: configuration::REFLOAT_INDEX,
                    defaults,
                    operation: operation.0,
                },
            )
        }
        configuration::RequestEffect::Write {
            route,
            payload,
            operation,
        } => {
            let scheduler_route = scheduler_configuration_route(route)?;
            (
                scheduler_route,
                custom_configuration::write_request(configuration::REFLOAT_INDEX, &payload)?,
                custom_configuration::SET_CONFIGURATION_COMMAND,
                scheduler::RequestContext::RefloatConfigurationWrite {
                    route: scheduler_route,
                    index: configuration::REFLOAT_INDEX,
                    operation: operation.0,
                },
            )
        }
        configuration::RequestEffect::Verification { route, operation } => {
            let scheduler_route = scheduler_configuration_route(route)?;
            (
                scheduler_route,
                custom_configuration::values_request(configuration::REFLOAT_INDEX, false).to_vec(),
                custom_configuration::GET_CURRENT_COMMAND,
                scheduler::RequestContext::RefloatConfigurationVerification {
                    route: scheduler_route,
                    index: configuration::REFLOAT_INDEX,
                    operation: operation.0,
                },
            )
        }
    };
    Ok(scheduler::RequestFacts {
        payload: routed_scheduler_payload(route, &body)?,
        expected_response: scheduler::ExpectedResponse {
            command: expected_command,
            refloat_command: None,
        },
        priority: scheduler::Priority::ControllerWork,
        context,
        timeout_ms: timeout::CONFIGURATION_MS,
        generation,
        expects_response: true,
    })
}

fn configuration_context(
    context: &scheduler::RequestContext,
) -> Result<configuration::RequestContext, CoordinatorError> {
    Ok(match *context {
        scheduler::RequestContext::RefloatConfigurationSchema {
            route,
            index,
            offset,
            operation,
        } => configuration::RequestContext::Schema {
            route: configuration_route(route),
            index,
            offset,
            operation: configuration::Operation(operation),
        },
        scheduler::RequestContext::RefloatConfigurationValues {
            route,
            index,
            defaults,
            operation,
        } => configuration::RequestContext::Values {
            route: configuration_route(route),
            index,
            defaults,
            operation: configuration::Operation(operation),
        },
        scheduler::RequestContext::RefloatConfigurationWrite {
            route,
            index,
            operation,
        } => configuration::RequestContext::Write {
            route: configuration_route(route),
            index,
            operation: configuration::Operation(operation),
        },
        scheduler::RequestContext::RefloatConfigurationVerification {
            route,
            index,
            operation,
        } => configuration::RequestContext::Verification {
            route: configuration_route(route),
            index,
            operation: configuration::Operation(operation),
        },
        _ => return Err(CoordinatorError::InvalidPayload),
    })
}

fn configuration_response(
    payload: &[u8],
) -> Result<configuration::Response, custom_configuration::CustomConfigurationError> {
    Ok(match custom_configuration::decode_response(payload)? {
        custom_configuration::CustomConfigurationResponse::SchemaChunk {
            index,
            total_length,
            offset,
            bytes,
        } => configuration::Response::SchemaChunk {
            index,
            total: total_length,
            offset,
            bytes: bytes.to_vec(),
        },
        custom_configuration::CustomConfigurationResponse::Values {
            command,
            index,
            bytes,
        } => configuration::Response::Values {
            command: match command {
                custom_configuration::ValuesCommand::Current => {
                    configuration::ValuesCommand::Current
                }
                custom_configuration::ValuesCommand::Default => {
                    configuration::ValuesCommand::Default
                }
            },
            index,
            bytes: bytes.to_vec(),
        },
        custom_configuration::CustomConfigurationResponse::WriteAcknowledgement => {
            configuration::Response::WriteAcknowledgement
        }
    })
}

fn routed_scheduler_payload(
    route: scheduler::Route,
    payload: &[u8],
) -> Result<Vec<u8>, CoordinatorError> {
    routed_payload(discovery_route(route)?, payload)
}

fn scheduler_route(route: discovery::Route) -> Result<scheduler::Route, CoordinatorError> {
    match route {
        discovery::Route::Direct => Ok(scheduler::Route::Direct),
        discovery::Route::Can(can_id) => {
            validate_can_id(can_id)?;
            Ok(scheduler::Route::Can(can_id))
        }
    }
}

fn discovery_route(route: scheduler::Route) -> Result<discovery::Route, CoordinatorError> {
    match route {
        scheduler::Route::Direct => Ok(discovery::Route::Direct),
        scheduler::Route::Can(can_id) => {
            validate_can_id(can_id)?;
            Ok(discovery::Route::Can(can_id))
        }
    }
}

fn bms_route(route: scheduler::Route) -> Result<bms::Route, CoordinatorError> {
    discovery_route(route)
}

fn validate_optional_route(route: Option<discovery::Route>) -> Result<(), CoordinatorError> {
    match route {
        None | Some(discovery::Route::Direct) => Ok(()),
        Some(discovery::Route::Can(can_id)) => validate_can_id(can_id),
    }
}

fn validate_optional_can_id(can_id: Option<u8>) -> Result<(), CoordinatorError> {
    can_id.map_or(Ok(()), validate_can_id)
}

fn validate_can_id(can_id: u8) -> Result<(), CoordinatorError> {
    if can_id <= 253 {
        Ok(())
    } else {
        Err(CoordinatorError::InvalidCanId)
    }
}

fn validate_now(now_ms: u64) -> Result<(), CoordinatorError> {
    if now_ms <= u64::MAX - timeout::IDENTIFICATION_MS {
        Ok(())
    } else {
        Err(CoordinatorError::InvalidMonotonicTime)
    }
}

fn push_effect(effects: &mut Vec<Effect>, effect: Effect) -> Result<(), CoordinatorError> {
    if effects.len() >= MAX_TRANSITION_EFFECTS {
        return Err(CoordinatorError::EffectLimit);
    }
    effects.push(effect);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn begin_facts() -> BeginFacts {
        BeginFacts {
            now_ms: 10,
            settings: telemetry::Settings::new(1_000, 5_000).unwrap(),
            preferred_controller_can_id: None,
            routing_hint: None,
            continuity: discovery::Continuity::default(),
        }
    }

    #[test]
    fn queue_rejection_recovers_on_the_next_telemetry_tick_without_reconnect() {
        for route in [scheduler::Route::Direct, scheduler::Route::Can(1)] {
            let mut coordinator = ConnectionApplicationCoordinator::default();
            let scheduler_generation = coordinator.scheduler.snapshot().generation;
            // Saturate the real scheduler independently of the periodic poll
            // deduplication, so rejection recovery remains covered on its own.
            let lighting = scheduler::RequestFacts {
                payload: vec![36, 101, 20, 0, 0, 0, 0, 0],
                expected_response: scheduler::ExpectedResponse {
                    command: 36,
                    refloat_command: Some(20),
                },
                priority: scheduler::Priority::Auxiliary,
                context: scheduler::RequestContext::RefloatLighting(route),
                timeout_ms: 1_000,
                generation: scheduler_generation,
                expects_response: true,
            };
            for _ in 0..=scheduler::MAX_QUEUED_REQUESTS {
                coordinator.scheduler.enqueue(lighting.clone(), 0).unwrap();
            }
            let child = coordinator
                .telemetry
                .apply(telemetry::Command::Start {
                    configuration: telemetry::Configuration {
                        service_generation: coordinator.generation.0,
                        scheduler_generation,
                        route,
                        family: telemetry::TelemetryFamily::Selectable,
                        selectable_gnss: false,
                        public_reads: None,
                        alerts_available: false,
                        imu_timeout_available: false,
                        settings: telemetry::Settings::new(500, 5_000).unwrap(),
                    },
                    now_ms: 10,
                })
                .unwrap();
            let mut effects = Vec::new();
            coordinator
                .process_telemetry(child, 10, &mut effects)
                .unwrap();
            assert!(
                coordinator
                    .take_request_timings()
                    .iter()
                    .any(|timing| timing.kind == "fast" && timing.outcome == "queue_full")
            );
            assert_eq!(coordinator.snapshot().telemetry.pending_request, None);
            let poll = effects
                .iter()
                .find_map(|effect| match effect {
                    Effect::ReplaceTimer {
                        token: token @ TimerToken::Refloat(_),
                        ..
                    } => Some(*token),
                    _ => None,
                })
                .unwrap();

            let cancelled = coordinator
                .scheduler
                .cancel_matching(
                    &scheduler::CancellationSelector::Exact(lighting.context),
                    false,
                    20,
                )
                .unwrap();
            coordinator
                .process_scheduler(cancelled, 20, 20, &mut Vec::new())
                .unwrap();
            let retry = coordinator
                .timer_fired(coordinator.generation, poll, 510)
                .unwrap();
            assert!(
                retry
                    .iter()
                    .any(|effect| matches!(effect, Effect::Write(request)
                if request.context == scheduler::RequestContext::RefloatTelemetry(route)))
            );
            assert_eq!(
                coordinator.snapshot().telemetry.pending_request,
                Some(telemetry::RequestKind::SelectableFast)
            );
        }
    }

    #[test]
    fn selectable_mismatches_preserve_direct_and_can_requests_until_deadline() {
        for route in [scheduler::Route::Direct, scheduler::Route::Can(42)] {
            for slow in [false, true] {
                let mut coordinator = ConnectionApplicationCoordinator::default();
                let request = if slow {
                    dynamic::selectable_slow_request(false)
                } else {
                    dynamic::selectable_fast_request()
                };
                let other = if slow {
                    dynamic::selectable_fast_request()
                } else {
                    dynamic::selectable_slow_request(false)
                };
                let effects = coordinator
                    .scheduler
                    .enqueue(
                        scheduler::RequestFacts {
                            payload: routed_scheduler_payload(route, &request).unwrap(),
                            expected_response: expected_response(&request).unwrap(),
                            priority: scheduler::Priority::RidingTelemetry,
                            context: scheduler::RequestContext::RefloatTelemetry(route),
                            timeout_ms: 900,
                            generation: coordinator.scheduler.snapshot().generation,
                            expects_response: true,
                        },
                        10,
                    )
                    .unwrap();
                let token = effects
                    .iter()
                    .find_map(|effect| match effect {
                        scheduler::Effect::ArmDeadline { token, .. } => Some(*token),
                        _ => None,
                    })
                    .unwrap();
                let pending = coordinator.scheduler.snapshot().in_flight;
                let effects = coordinator
                    .receive(coordinator.generation, other.to_vec(), 20, 20)
                    .unwrap();
                assert_eq!(
                    effects,
                    [Effect::Diagnostic(Diagnostic::UnexpectedResponse)]
                );
                assert_eq!(coordinator.scheduler.snapshot().in_flight, pending);
                coordinator
                    .deadline_fired(coordinator.generation, token, 910)
                    .unwrap();
                assert!(coordinator.scheduler.snapshot().in_flight.is_empty());
            }
        }
    }

    #[test]
    fn begin_emits_exact_direct_firmware_request() {
        let mut coordinator = ConnectionApplicationCoordinator::default();
        let effects = coordinator.apply(Command::Begin(begin_facts())).unwrap();
        let write = effects.iter().find_map(|effect| match effect {
            Effect::Write(request) => Some(request),
            _ => None,
        });
        let write = write.expect("direct firmware write");
        assert_eq!(write.payload, [GET_FIRMWARE_VERSION_COMMAND]);
        assert_eq!(
            write.context,
            scheduler::RequestContext::ControllerFirmware(scheduler::Route::Direct)
        );
        assert_eq!(write.deadline_monotonic_ms, 2_010);
        assert_eq!(coordinator.snapshot().phase, Phase::Identifying);
    }

    #[test]
    fn invalid_begin_is_atomic() {
        let mut coordinator = ConnectionApplicationCoordinator::default();
        let before = coordinator.snapshot();
        let mut facts = begin_facts();
        facts.preferred_controller_can_id = Some(254);
        assert_eq!(
            coordinator.apply(Command::Begin(facts)),
            Err(CoordinatorError::InvalidCanId)
        );
        assert_eq!(coordinator.snapshot(), before);
    }

    #[test]
    fn route_translation_is_exact_and_checked() {
        let generation = scheduler::Generation(7);
        let direct = discovery_request_facts(
            DiscoveryRequest::RefloatInfo {
                route: discovery::Route::Direct,
            },
            generation,
        )
        .unwrap();
        assert_eq!(direct.payload, compatibility::info_request());
        let can = discovery_request_facts(
            DiscoveryRequest::RefloatInfo {
                route: discovery::Route::Can(253),
            },
            generation,
        )
        .unwrap();
        assert_eq!(&can.payload[..2], &[FORWARD_CAN_COMMAND, 253]);
        assert_eq!(&can.payload[2..], compatibility::info_request());
        assert_eq!(
            routed_payload(discovery::Route::Can(254), &[0]),
            Err(CoordinatorError::InvalidCanId)
        );
    }

    #[test]
    fn stale_public_events_do_not_mutate() {
        let mut coordinator = ConnectionApplicationCoordinator::default();
        coordinator.apply(Command::Begin(begin_facts())).unwrap();
        let before = coordinator.snapshot();
        let effects = coordinator
            .apply(Command::SelectController {
                generation: Generation(before.generation.0.wrapping_sub(1)),
                can_id: 1,
                now_ms: 20,
            })
            .unwrap();
        assert_eq!(effects, [Effect::Diagnostic(Diagnostic::StaleEvent)]);
        assert_eq!(coordinator.snapshot(), before);
    }

    #[test]
    fn composition_effect_bound_is_exact() {
        let mut effects = vec![Effect::Diagnostic(Diagnostic::StaleEvent); MAX_TRANSITION_EFFECTS];
        assert_eq!(
            push_effect(&mut effects, Effect::Diagnostic(Diagnostic::StaleEvent)),
            Err(CoordinatorError::EffectLimit)
        );
        assert_eq!(effects.len(), MAX_TRANSITION_EFFECTS);
    }

    #[test]
    fn configuration_request_adapters_are_exact_and_once_routed() {
        let generation = scheduler::Generation(9);
        let direct = configuration_request_facts(
            configuration::RequestEffect::SchemaChunk {
                route: configuration::Route(0),
                length: 400,
                offset: 12,
                operation: configuration::Operation(7),
            },
            generation,
        )
        .unwrap();
        assert_eq!(direct.payload, [92, 0, 0, 0, 1, 144, 0, 0, 0, 12]);
        assert_eq!(direct.generation, generation);
        assert_eq!(direct.priority, scheduler::Priority::ControllerWork);

        let can = configuration_request_facts(
            configuration::RequestEffect::Values {
                route: configuration::Route(254),
                defaults: true,
                operation: configuration::Operation(8),
            },
            generation,
        )
        .unwrap();
        assert_eq!(can.payload, [34, 253, 94, 0]);
        assert_eq!(
            scheduler_configuration_route(configuration::Route(255)),
            Err(CoordinatorError::InvalidCanId)
        );
    }
}
