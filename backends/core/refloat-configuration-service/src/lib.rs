//! Coordinates configuration reads, writes and readback for Refloat and
//! VESC BMS devices within a connection.
//!
//! The service tracks schema identity and pending operations. It returns
//! request and cache effects for the caller to execute.

#![forbid(unsafe_code)]

mod catalog;

use float_view_refloat_compatibility as compatibility;
use float_view_refloat_configuration_codec::{
    ConfigurationError, ConfigurationSchema, ConfigurationValue, ConfigurationValues, FieldType,
    MAX_COMPRESSED_BYTES, decode_schema_profile, decode_values, encode_configuration,
    encode_values,
};

pub use float_view_refloat_compatibility::AUDITED_SCHEMAS;

/// VESC custom-configuration package index used by Refloat.
pub const REFLOAT_INDEX: u8 = 0;
/// Maximum bytes requested in one command-92 schema page.
pub const MAX_SCHEMA_CHUNK_BYTES: usize = 400;

/// Audited standalone BMS firmware layouts.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BmsProfile {
    Stock600,
    Vbms32606,
    Ennoid600,
    Ennoid602,
    Ennoid605,
    Ennoid606,
}

impl BmsProfile {
    fn identity(self) -> (&'static str, &'static str, u32) {
        match self {
            Self::Ennoid600 => (
                "6.00",
                "c9bc4f209584606a78f2581cea99b255bbfacb35952f30946accd0968c9551c1",
                0xd3b66cb0,
            ),
            Self::Ennoid602 => (
                "6.02",
                "5fddb0e22225170ce0f41f879226feb21ca99d76f7f4b628b0cb63dbcf5d2b1f",
                0x46b2a150,
            ),
            Self::Ennoid605 => (
                "6.05",
                "f389f1e484032e46f7102d438e4576bd200c6366c2051fb0f5e27eddd4b3e73d",
                0x765bf4e4,
            ),
            Self::Ennoid606 => (
                "6.06",
                "f31523d08a98211a22c39225352c72f763868072b4ddb76d9c8bd30bc6d40aa9",
                0x825d4ac0,
            ),
            Self::Stock600 => (
                "6.00",
                "e1cf50141d5c74812d0534d404e1b00d7d5fce488d0c729a58aa44b657b71765",
                0x6d9cb93c,
            ),
            Self::Vbms32606 => (
                "6.06",
                "80d185cada7718a6689ef050a4bf8b066674a1baab4ccc2663d46743244f6151",
                0x3102e6f7,
            ),
        }
    }

    /// Source schema maxLen and matching firmware storage, excluding the terminator.
    pub fn string_limit(self, name: &str) -> Option<usize> {
        match (self, name) {
            (Self::Vbms32606, "wifi_sta_ssid" | "wifi_ap_ssid" | "tcp_hub_url") => Some(35),
            (Self::Vbms32606, "wifi_sta_key" | "wifi_ap_key" | "tcp_hub_id" | "tcp_hub_pass") => {
                Some(25)
            }
            (Self::Vbms32606, "ble_name") => Some(8),
            _ => None,
        }
    }

    fn validate_strings(self, values: &ConfigurationValues) -> Result<(), ServiceError> {
        for (name, value) in values {
            if let ConfigurationValue::String(value) = value
                && self
                    .string_limit(name)
                    .is_none_or(|limit| value.len() > limit)
            {
                return Err(ConfigurationError::InvalidValue.into());
            }
        }
        Ok(())
    }
}

/// An opaque host route identity. Rust compares it but does not interpret it.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct Route(pub u32);

/// A connection generation assigned by the host.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct Generation(pub u64);

/// One state-machine operation identity.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct Operation(pub u64);

/// Firmware facts relevant to Refloat configuration admission and caching.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FirmwareFacts {
    pub major: u8,
    pub minor: u8,
    pub hardware_name: String,
    pub custom_configuration_count: u8,
    pub hardware_configuration_crc: Option<u32>,
}

/// Exact host-owned cache key.
#[derive(Clone, Eq, Hash, PartialEq)]
pub struct CacheIdentity {
    pub firmware_version: String,
    pub hardware_name: String,
    pub package_version: String,
    pub custom_index: u8,
    pub hardware_configuration_crc: u32,
}

impl std::fmt::Debug for CacheIdentity {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("CacheIdentity")
            .field("firmware_version", &self.firmware_version)
            .field("hardware_name", &"[redacted]")
            .field("package_version", &self.package_version)
            .field("custom_index", &self.custom_index)
            .field("hardware_configuration_crc", &"[redacted]")
            .finish()
    }
}

/// Immutable facts used to start one connection generation.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BeginFacts {
    pub route: Route,
    pub generation: Generation,
    pub firmware: FirmwareFacts,
    pub reported_version: String,
    pub writable: bool,
    pub defer_schema: bool,
    pub limited: bool,
    pub flywheel: bool,
    /// Host-loaded bytes for the exact derived cache identity, if present.
    pub cached_schema: Option<Vec<u8>>,
}

/// Derive the exact host-owned schema cache identity, when firmware supplies
/// the nonzero hardware-configuration CRC required to make it stable.
#[must_use]
pub fn cache_identity(firmware: &FirmwareFacts, reported_version: &str) -> Option<CacheIdentity> {
    firmware
        .hardware_configuration_crc
        .filter(|crc| *crc != 0)
        .map(|crc| CacheIdentity {
            firmware_version: format!("{}.{}", firmware.major, firmware.minor),
            hardware_name: firmware.hardware_name.clone(),
            package_version: reported_version.to_owned(),
            custom_index: REFLOAT_INDEX,
            hardware_configuration_crc: crc,
        })
}

/// Exact package identity selected from the complete schema.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SchemaIdentity {
    pub package_name: &'static str,
    pub package_version: String,
    pub fingerprint: String,
    pub wire_signature: u32,
}

/// Published configuration availability.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Availability {
    Unavailable,
    Loading,
    Deferred,
    Ready,
}

/// Active lifecycle operation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PendingOperation {
    Schema,
    ReadCurrent,
    ReadDefault,
    Write,
}

/// One complete decoded value revision.
#[derive(Clone, Debug, PartialEq)]
pub struct LoadedValues {
    pub revision: u64,
    pub source: ValueSource,
    pub values: ConfigurationValues,
}

/// Authoritative source of a decoded value set.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ValueSource {
    Current,
    Default,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SchemaSource {
    Board,
    Cache,
    Bundle,
}

/// Validated schema structure observed before audited write admission.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ObservedSchema {
    pub fingerprint: String,
    pub wire_signature: u32,
    pub source: SchemaSource,
    pub known_profile: bool,
    pub field_count: usize,
    /// Only unknown identities need a structural comparison. Share this
    /// immutable projection across frequent snapshots, even after rejection.
    pub layout: std::sync::Arc<[ObservedField]>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ObservedField {
    pub name: String,
    pub kind: FieldType,
    pub encoding: Option<float_view_refloat_configuration_codec::WireType>,
    pub scale: Option<u64>,
}

impl ObservedSchema {
    fn new(schema: &ConfigurationSchema, profile: &str, source: SchemaSource) -> Self {
        let known = AUDITED_SCHEMAS.iter().any(|e| {
            e.fingerprint == schema.fingerprint && e.wire_signature == schema.wire_signature
        });
        Self {
            fingerprint: schema.fingerprint.clone(),
            wire_signature: schema.wire_signature,
            source,
            known_profile: compatibility::known_schema_profile(profile),
            field_count: schema.fields.len(),
            layout: if known {
                Default::default()
            } else {
                schema
                    .fields
                    .iter()
                    .map(|f| ObservedField {
                        name: f.name.clone(),
                        kind: f.field_type,
                        encoding: f.wire_type,
                        scale: f.scale.map(f64::to_bits),
                    })
                    .collect()
            },
        }
    }
}

/// Deterministic publishable state.
#[derive(Clone, Debug, PartialEq)]
pub struct Snapshot {
    pub availability: Availability,
    pub writable: bool,
    pub current_mode_allowed: bool,
    pub tune_apply_supported: bool,
    pub identity: Option<SchemaIdentity>,
    pub observed_schema: Option<ObservedSchema>,
    /// Normalized INFO version for Live consumers without editor identity.
    pub observation_version: Option<compatibility::WireVersion>,
    pub current: Option<LoadedValues>,
    pub defaults: Option<LoadedValues>,
    pub pending: Option<PendingOperation>,
    /// Bytes accepted and expected during a full Refloat download.
    pub download_progress: Option<(usize, usize)>,
    pub bms_readback_differences: Option<Vec<String>>,
}

/// Work the host must submit through its existing scheduler and transport.
#[derive(Clone, Debug, PartialEq)]
pub enum RequestEffect {
    SchemaChunk {
        route: Route,
        length: usize,
        offset: usize,
        operation: Operation,
    },
    Values {
        route: Route,
        defaults: bool,
        operation: Operation,
    },
    Write {
        route: Route,
        payload: Vec<u8>,
        operation: Operation,
    },
    Verification {
        route: Route,
        operation: Operation,
    },
}

/// Cache work the host applies before the request from the same transition.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CacheEffect {
    Store {
        identity: CacheIdentity,
        bytes: Vec<u8>,
    },
    Remove {
        identity: CacheIdentity,
    },
}

/// Atomic bounded result of one state transition.
#[derive(Clone, Debug, PartialEq)]
pub struct Transition {
    pub request: Option<RequestEffect>,
    pub cache: Option<CacheEffect>,
}

impl Transition {
    const NONE: Self = Self {
        request: None,
        cache: None,
    };

    fn request(request: RequestEffect) -> Self {
        Self {
            request: Some(request),
            cache: None,
        }
    }
}

/// Stable, payload-free lifecycle failure.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ServiceError {
    Unavailable,
    InvalidState,
    StaleResponse,
    UnauditedSchema,
    MalformedResponse,
    Conflict,
    Codec(ConfigurationError),
}

impl From<ConfigurationError> for ServiceError {
    fn from(value: ConfigurationError) -> Self {
        Self::Codec(value)
    }
}

/// Command represented by a values response.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ValuesCommand {
    Current,
    Default,
}

/// Decoded command-92–95 response facts supplied by the host.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Response {
    SchemaChunk {
        index: u8,
        total: usize,
        offset: usize,
        bytes: Vec<u8>,
    },
    Values {
        command: ValuesCommand,
        index: u8,
        bytes: Vec<u8>,
    },
    WriteAcknowledgement,
}

/// Scheduler context returned alongside a response or failure.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RequestContext {
    Schema {
        route: Route,
        index: u8,
        offset: usize,
        operation: Operation,
    },
    Values {
        route: Route,
        index: u8,
        defaults: bool,
        operation: Operation,
    },
    Write {
        route: Route,
        index: u8,
        operation: Operation,
    },
    Verification {
        route: Route,
        index: u8,
        operation: Operation,
    },
}

impl RequestContext {
    fn operation(self) -> Operation {
        match self {
            Self::Schema { operation, .. }
            | Self::Values { operation, .. }
            | Self::Write { operation, .. }
            | Self::Verification { operation, .. } => operation,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum WritePath {
    Blocked,
    Audited,
    Runtime,
}

// The service has one immutable schema and route per generation. Keeping the
// comparison with the revision drops both together on any invalidation.
#[derive(Debug)]
struct Current {
    loaded: LoadedValues,
    exact: bool,
}

#[derive(Clone, Copy, Debug)]
enum Probe {
    Header,
    Trailer([u8; 4]),
}

/// Stateful, connection-scoped configuration decision owner.
#[derive(Debug)]
pub struct ConfigurationService {
    bms: Option<BmsProfile>,
    bms_readback_differences: Option<Vec<String>>,
    route: Option<Route>,
    generation: Generation,
    reported_version: Option<String>,
    can_write: bool,
    current_mode_allowed: bool,
    limited: bool,
    write_path: WritePath,
    next_operation: u64,
    operation: Option<Operation>,
    assembly: Vec<u8>,
    probe: Option<Probe>,
    deferred_open: bool,
    total_length: Option<usize>,
    requested_offset: usize,
    schema: Option<ConfigurationSchema>,
    live_schema: Option<ConfigurationSchema>,
    identity: Option<SchemaIdentity>,
    observed_schema: Option<ObservedSchema>,
    current: Option<Current>,
    defaults: Option<LoadedValues>,
    expected_readback: Option<ConfigurationValues>,
    revision: u64,
    availability: Availability,
    pending: Option<PendingOperation>,
    cache_identity: Option<CacheIdentity>,
}

impl Default for ConfigurationService {
    fn default() -> Self {
        Self::new()
    }
}

impl ConfigurationService {
    #[must_use]
    pub const fn new() -> Self {
        Self {
            bms: None,
            bms_readback_differences: None,
            route: None,
            generation: Generation(0),
            reported_version: None,
            can_write: false,
            current_mode_allowed: true,
            limited: false,
            write_path: WritePath::Blocked,
            next_operation: 0,
            operation: None,
            assembly: Vec::new(),
            probe: None,
            deferred_open: false,
            total_length: None,
            requested_offset: 0,
            schema: None,
            live_schema: None,
            identity: None,
            observed_schema: None,
            current: None,
            defaults: None,
            expected_readback: None,
            revision: 0,
            availability: Availability::Unavailable,
            pending: None,
            cache_identity: None,
        }
    }

    pub fn begin_bms(&mut self, profile: BmsProfile, generation: Generation) -> Transition {
        self.reset_connection();
        self.bms = Some(profile);
        self.generation = generation;
        self.route = Some(Route(0));
        self.can_write = true;
        self.availability = Availability::Loading;
        self.pending = Some(PendingOperation::Schema);
        let operation = self.start_operation();
        Transition::request(RequestEffect::SchemaChunk {
            route: Route(0),
            length: MAX_SCHEMA_CHUNK_BYTES,
            offset: 0,
            operation,
        })
    }

    /// Start a new generation and return its first bounded host action.
    pub fn begin(&mut self, facts: BeginFacts) -> Transition {
        self.reset_connection();
        self.route = Some(facts.route);
        self.generation = facts.generation;
        self.reported_version = Some(facts.reported_version.clone());
        self.limited = facts.limited;
        self.can_write = facts.writable && !facts.limited;
        self.current_mode_allowed = !facts.flywheel && !facts.limited;
        if facts.firmware.custom_configuration_count == REFLOAT_INDEX {
            return Transition::NONE;
        }
        self.availability = Availability::Loading;

        let cache_identity = cache_identity(&facts.firmware, &facts.reported_version);
        self.cache_identity = cache_identity.clone();
        let mut cache = None;
        if let (Some(identity), Some(bytes)) = (cache_identity, facts.cached_schema) {
            if let Ok((decoded, profile)) = decode_schema_profile(&bytes)
                && let Some(schema_identity) = self.admit_schema(&decoded, &profile)
            {
                self.observed_schema =
                    Some(ObservedSchema::new(&decoded, &profile, SchemaSource::Cache));
                self.schema = Some(decoded);
                self.identity = Some(schema_identity);
                self.availability = Availability::Ready;
                if !self.current_mode_allowed {
                    return Transition::NONE;
                }
                self.pending = Some(PendingOperation::ReadCurrent);
                let operation = self.start_operation();
                return Transition::request(RequestEffect::Values {
                    route: facts.route,
                    defaults: false,
                    operation,
                });
            }
            cache = Some(CacheEffect::Remove { identity });
        }
        let mut transition = if facts.defer_schema {
            self.deferred_open = true;
            self.availability = Availability::Deferred;
            if self.current_mode_allowed && catalog::supports(&facts.reported_version) {
                self.read_observation(facts.route)
            } else {
                Transition::NONE
            }
        } else {
            self.start_schema(facts.route)
        };
        transition.cache = cache;
        transition
    }

    fn read_observation(&mut self, route: Route) -> Transition {
        self.availability = Availability::Loading;
        self.pending = Some(PendingOperation::ReadCurrent);
        let operation = self.start_operation();
        Transition::request(RequestEffect::Values {
            route,
            defaults: false,
            operation,
        })
    }

    fn start_schema(&mut self, route: Route) -> Transition {
        self.probe = None;
        self.assembly.clear();
        self.total_length = None;
        self.requested_offset = 0;
        self.availability = Availability::Loading;
        self.pending = Some(PendingOperation::Schema);
        let operation = self.start_operation();
        Transition::request(RequestEffect::SchemaChunk {
            route,
            length: MAX_SCHEMA_CHUNK_BYTES,
            offset: 0,
            operation,
        })
    }

    pub fn open(&mut self) -> Result<Transition, ServiceError> {
        if self.availability != Availability::Deferred || self.pending.is_some() {
            return Err(ServiceError::InvalidState);
        }
        let route = self.route.ok_or(ServiceError::InvalidState)?;
        if self.live_schema.is_none() || self.current.is_none() {
            return Ok(self.start_schema(route));
        }
        self.total_length = None;
        self.requested_offset = 0;
        self.probe = Some(Probe::Header);
        self.availability = Availability::Loading;
        self.pending = Some(PendingOperation::Schema);
        Ok(Transition::request(RequestEffect::SchemaChunk {
            route,
            offset: 0,
            length: 4,
            operation: self.start_operation(),
        }))
    }

    /// Only for recording and comparing observed settings. Does not establish editor identity.
    pub fn observation_schema(&self) -> Option<&ConfigurationSchema> {
        self.schema.as_ref().or(self.live_schema.as_ref())
    }

    fn admit_schema(
        &mut self,
        schema: &ConfigurationSchema,
        profile: &str,
    ) -> Option<SchemaIdentity> {
        if let Some(bms) = self.bms {
            let (version, fingerprint, wire_signature) = bms.identity();
            if schema.fingerprint != fingerprint || schema.wire_signature != wire_signature {
                return None;
            }
            self.write_path = WritePath::Audited;
            return Some(SchemaIdentity {
                package_name: "bms",
                package_version: version.into(),
                fingerprint: fingerprint.into(),
                wire_signature,
            });
        }
        let reported = self.reported_version.as_deref()?;
        let audited_version = compatibility::audited_configuration_version(
            reported,
            profile,
            &schema.fingerprint,
            schema.wire_signature,
        );
        let package_version =
            audited_version.or_else(|| compatibility::runtime_configuration_version(reported))?;
        let protocol = if self.limited {
            compatibility::parse_observed_version(reported)
                .is_some_and(compatibility::supports_limited_configuration_safety)
        } else {
            compatibility::parse_wire_version(reported).is_some()
        };
        let known = compatibility::known_schema_profile(profile);
        self.write_path = if !protocol {
            WritePath::Blocked
        } else if audited_version.is_some()
            || (self.limited
                && known
                && compatibility::supports_limited_configuration_writes(schema.wire_signature))
        {
            WritePath::Audited
        } else if known
            || schema.fields.is_empty()
            || schema
                .fields
                .iter()
                .any(|f| f.field_type == FieldType::String)
        {
            // Runtime XML does not provide a validated firmware string storage bound.
            WritePath::Blocked
        } else {
            WritePath::Runtime
        };
        Some(SchemaIdentity {
            package_name: "refloat",
            package_version: package_version.to_owned(),
            fingerprint: schema.fingerprint.clone(),
            wire_signature: schema.wire_signature,
        })
    }

    pub fn write_protocol_supported(&self) -> bool {
        self.write_path != WritePath::Blocked
    }

    pub fn runtime_schema(&self) -> bool {
        self.write_path == WritePath::Runtime
    }

    pub fn current_write_supported(&self) -> bool {
        self.current
            .as_ref()
            .is_some_and(|current| match self.write_path {
                WritePath::Blocked => false,
                WritePath::Audited => true,
                WritePath::Runtime => current.exact,
            })
    }

    pub fn tune_apply_supported(&self) -> bool {
        self.bms.is_none()
            && self.can_write
            && self.write_protocol_supported()
            && (self.write_path == WritePath::Audited
                || (self.limited
                    && self.identity.as_ref().is_some_and(|id| {
                        compatibility::supports_limited_configuration_writes(id.wire_signature)
                    })))
    }

    pub fn set_limited_write_access(&mut self, writable: bool) {
        self.can_write = writable;
    }

    /// A queued write must still belong to this exact operation and its current base.
    pub fn pending_write_valid(&self, generation: Generation, context: RequestContext) -> bool {
        matches!(context, RequestContext::Write { route, index: REFLOAT_INDEX, operation }
            if generation == self.generation && Some(route) == self.route && Some(operation) == self.operation)
            && self.pending == Some(PendingOperation::Write)
            && self.current_mode_allowed
            && self.can_write
            && self.current_write_supported()
    }

    /// Retain counters so an old operation or draft cannot alias a new connection.
    pub fn reset(&mut self) {
        self.reset_connection();
    }

    #[must_use]
    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            availability: self.availability,
            writable: self.availability == Availability::Ready
                && self.can_write
                && self.current_mode_allowed
                && self.current_write_supported(),
            current_mode_allowed: self.current_mode_allowed,
            tune_apply_supported: self.tune_apply_supported(),
            identity: self.identity.clone(),
            observed_schema: self.observed_schema.clone(),
            observation_version: self
                .live_schema
                .as_ref()
                .and_then(|_| compatibility::parse_wire_version(self.reported_version.as_deref()?)),
            current: if !self.current_mode_allowed {
                None
            } else {
                self.current.as_ref().map(|c| c.loaded.clone())
            },
            defaults: self.defaults.clone(),
            pending: self.pending,
            download_progress: self
                .total_length
                .filter(|_| {
                    self.bms.is_none()
                        && self.probe.is_none()
                        && self.pending == Some(PendingOperation::Schema)
                })
                .map(|total| (self.assembly.len(), total)),
            bms_readback_differences: self.bms_readback_differences.clone(),
        }
    }

    #[must_use]
    pub fn settled_current(&self) -> Option<&LoadedValues> {
        if !self.current_mode_allowed || self.pending.is_some() {
            return None;
        }
        self.current.as_ref().map(|c| &c.loaded)
    }

    #[must_use]
    pub fn loaded_schema(&self) -> Option<&ConfigurationSchema> {
        self.schema.as_ref()
    }

    #[must_use]
    pub fn current_mode_allowed(&self) -> bool {
        self.current_mode_allowed
    }

    /// Enter or leave flywheel mode and emit at most one refresh request.
    pub fn set_flywheel(&mut self, active: bool) -> Transition {
        self.set_current_mode_allowed(!active)
    }

    /// Require confirmed normal mode on limited support before reading current values.
    pub fn set_current_mode_allowed(&mut self, allowed: bool) -> Transition {
        let was_allowed = self.current_mode_allowed;
        self.current_mode_allowed = allowed;
        if !allowed {
            self.current = None;
            if self.pending == Some(PendingOperation::ReadCurrent) {
                if self.schema.is_none() {
                    self.availability = Availability::Deferred;
                }
                self.pending = None;
                self.operation = None;
            }
            return Transition::NONE;
        }
        let Some(route) = self.route else {
            return Transition::NONE;
        };
        if !was_allowed
            && self.availability == Availability::Deferred
            && self
                .reported_version
                .as_deref()
                .is_some_and(catalog::supports)
        {
            return self.read_observation(route);
        }
        if was_allowed || self.schema.is_none() || self.pending.is_some() {
            return Transition::NONE;
        }
        self.pending = Some(PendingOperation::ReadCurrent);
        let operation = self.start_operation();
        Transition::request(RequestEffect::Values {
            route,
            defaults: false,
            operation,
        })
    }

    pub fn invalidate_current(&mut self) {
        self.current = None;
    }

    /// Refresh the Tune observation without admitting an editor or probing for XML.
    pub fn refresh_observation(&mut self) -> Result<Transition, ServiceError> {
        let route = self.route.ok_or(ServiceError::InvalidState)?;
        if self.bms.is_some() || !self.current_mode_allowed || self.pending.is_some() {
            return Err(ServiceError::InvalidState);
        }
        let transition = match self.availability {
            Availability::Deferred
                if self
                    .reported_version
                    .as_deref()
                    .is_some_and(catalog::supports) =>
            {
                self.read_observation(route)
            }
            Availability::Ready => self.request_values(false)?,
            _ => return Err(ServiceError::InvalidState),
        };
        // A failed decoder or cancelled read must not settle against the previous observation.
        self.invalidate_current();
        Ok(transition)
    }

    pub fn request_values(&mut self, defaults: bool) -> Result<Transition, ServiceError> {
        let route = self.route.ok_or(ServiceError::InvalidState)?;
        if self.schema.is_none()
            || self.pending.is_some()
            || (!defaults && !self.current_mode_allowed)
        {
            return Err(ServiceError::InvalidState);
        }
        self.pending = Some(if defaults {
            PendingOperation::ReadDefault
        } else {
            PendingOperation::ReadCurrent
        });
        let operation = self.start_operation();
        Ok(Transition::request(RequestEffect::Values {
            route,
            defaults,
            operation,
        }))
    }

    pub fn request_write(
        &mut self,
        package_version: &str,
        fingerprint: &str,
        wire_signature: u32,
        base_revision: u64,
        values: &ConfigurationValues,
    ) -> Result<Transition, ServiceError> {
        let route = self.route.ok_or(ServiceError::InvalidState)?;
        let schema = self.schema.as_ref().ok_or(ServiceError::InvalidState)?;
        let identity = self.identity.as_ref().ok_or(ServiceError::InvalidState)?;
        let current = self.settled_current().ok_or(ServiceError::InvalidState)?;
        if self.availability != Availability::Ready
            || !self.can_write
            || !self.current_write_supported()
            || identity.package_version != package_version
            || identity.fingerprint != fingerprint
            || identity.wire_signature != wire_signature
            || current.revision != base_revision
        {
            return Err(ServiceError::InvalidState);
        }
        let payload = if let Some(bms) = self.bms {
            bms.validate_strings(values)?;
            let mut observed = current.values.clone();
            if let Some(defaults) = &self.defaults {
                observed.extend(defaults.values.iter().cloned());
            }
            encode_configuration(values, schema, &observed)?
        } else {
            encode_values(values, schema)?
        };
        let canonical = decode_values(&payload, schema)?;
        self.expected_readback = Some(if self.bms.is_some() {
            canonical
        } else {
            normalized(&canonical, &identity.package_version)
        });
        self.bms_readback_differences = None;
        self.pending = Some(PendingOperation::Write);
        let operation = self.start_operation();
        Ok(Transition::request(RequestEffect::Write {
            route,
            payload,
            operation,
        }))
    }

    pub fn accept(
        &mut self,
        response: Response,
        context: RequestContext,
        generation: Generation,
    ) -> Result<Transition, ServiceError> {
        if generation != self.generation || self.route.is_none() || self.operation.is_none() {
            return Err(ServiceError::StaleResponse);
        }
        match (response, context) {
            (
                Response::SchemaChunk {
                    index,
                    total,
                    offset,
                    bytes,
                },
                RequestContext::Schema {
                    route,
                    index: expected_index,
                    offset: expected_offset,
                    operation,
                },
            ) => self.accept_schema(
                route,
                index,
                expected_index,
                total,
                offset,
                expected_offset,
                operation,
                bytes,
            ),
            (
                Response::Values {
                    command,
                    index,
                    bytes,
                },
                RequestContext::Values {
                    route,
                    index: expected_index,
                    defaults,
                    operation,
                },
            ) => self.accept_values(
                route,
                index,
                expected_index,
                command,
                defaults,
                operation,
                bytes,
            ),
            (
                Response::WriteAcknowledgement,
                RequestContext::Write {
                    route,
                    index,
                    operation,
                },
            ) => {
                if Some(route) != self.route
                    || index != REFLOAT_INDEX
                    || Some(operation) != self.operation
                    || self.pending != Some(PendingOperation::Write)
                    || self.expected_readback.is_none()
                {
                    return Err(ServiceError::StaleResponse);
                }
                Ok(Transition::request(RequestEffect::Verification {
                    route,
                    operation,
                }))
            }
            (
                Response::Values {
                    command,
                    index,
                    bytes,
                },
                RequestContext::Verification {
                    route,
                    index: expected_index,
                    operation,
                },
            ) => self.accept_verification(route, index, expected_index, command, operation, bytes),
            _ => Err(ServiceError::StaleResponse),
        }
    }

    pub fn request_failed(
        &mut self,
        context: RequestContext,
        generation: Generation,
    ) -> Option<Transition> {
        if generation == self.generation && Some(context.operation()) == self.operation {
            if self.pending == Some(PendingOperation::ReadCurrent) && self.schema.is_none() {
                self.fail_active();
                return Some(Transition::NONE);
            }
            self.fail_active();
        }
        None
    }

    pub fn abort_active_operation(&mut self, generation: Generation) {
        if generation == self.generation && self.pending.is_some() {
            self.fail_active();
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn accept_schema(
        &mut self,
        route: Route,
        index: u8,
        expected_index: u8,
        total: usize,
        offset: usize,
        expected_offset: usize,
        operation: Operation,
        bytes: Vec<u8>,
    ) -> Result<Transition, ServiceError> {
        if self.pending != Some(PendingOperation::Schema)
            || Some(route) != self.route
            || index != expected_index
            || index != REFLOAT_INDEX
            || offset != expected_offset
            || offset != self.requested_offset
            || Some(operation) != self.operation
            || bytes.is_empty()
            || total > MAX_COMPRESSED_BYTES
            || self.total_length.is_some_and(|known| known != total)
            || (self.bms.is_some()
                && bytes.len() != total.saturating_sub(offset).min(MAX_SCHEMA_CHUNK_BYTES))
        {
            return Err(ServiceError::StaleResponse);
        }
        if let Some(probe) = self.probe {
            let part: [u8; 4] = bytes
                .try_into()
                .map_err(|_| ServiceError::MalformedResponse)?;
            if total < 8 {
                return Err(ServiceError::MalformedResponse);
            }
            match probe {
                Probe::Header => {
                    self.total_length = Some(total);
                    self.requested_offset = total - 4;
                    self.probe = Some(Probe::Trailer(part));
                    return Ok(Transition::request(RequestEffect::SchemaChunk {
                        route,
                        length: 4,
                        offset: self.requested_offset,
                        operation,
                    }));
                }
                Probe::Trailer(header) => {
                    let version = self
                        .reported_version
                        .as_deref()
                        .ok_or(ServiceError::InvalidState)?;
                    let live = self
                        .live_schema
                        .as_ref()
                        .ok_or(ServiceError::InvalidState)?;
                    if let Some((data, fingerprint)) =
                        catalog::identify(version, live.wire_signature, total, &header, &part)
                        && let Ok((schema, profile)) = decode_schema_profile(data)
                        && schema.fingerprint == fingerprint
                        && schema.wire_signature == live.wire_signature
                    {
                        self.probe = None;
                        return self.finish_schema(route, schema, profile, SchemaSource::Bundle);
                    }
                    return Ok(self.start_schema(route));
                }
            }
        }
        self.total_length = Some(total);
        self.assembly.extend_from_slice(&bytes);
        if self.assembly.len() > total {
            return Err(ServiceError::MalformedResponse);
        }
        self.requested_offset = self.assembly.len();
        if self.assembly.len() < total {
            return Ok(Transition::request(RequestEffect::SchemaChunk {
                route,
                length: MAX_SCHEMA_CHUNK_BYTES.min(total - self.assembly.len()),
                offset: self.assembly.len(),
                operation,
            }));
        }
        let (decoded, profile) = decode_schema_profile(&self.assembly)?;
        self.finish_schema(route, decoded, profile, SchemaSource::Board)
    }

    fn finish_schema(
        &mut self,
        route: Route,
        decoded: ConfigurationSchema,
        profile: String,
        source: SchemaSource,
    ) -> Result<Transition, ServiceError> {
        self.observed_schema = Some(ObservedSchema::new(&decoded, &profile, source));
        let Some(identity) = self.admit_schema(&decoded, &profile) else {
            self.fail_active();
            return Err(ServiceError::UnauditedSchema);
        };
        self.live_schema = None;
        self.current = None;
        self.schema = Some(decoded);
        self.identity = Some(identity);
        self.pending = None;
        self.operation = None;
        self.availability = Availability::Ready;
        let cache = self
            .cache_identity
            .clone()
            .filter(|_| source == SchemaSource::Board)
            .map(|identity| CacheEffect::Store {
                identity,
                bytes: self.assembly.clone(),
            });
        let request = if !self.current_mode_allowed {
            None
        } else {
            self.pending = Some(PendingOperation::ReadCurrent);
            let next = self.start_operation();
            Some(RequestEffect::Values {
                route,
                defaults: false,
                operation: next,
            })
        };
        Ok(Transition { request, cache })
    }

    #[allow(clippy::too_many_arguments)]
    fn accept_values(
        &mut self,
        route: Route,
        index: u8,
        expected_index: u8,
        command: ValuesCommand,
        defaults: bool,
        operation: Operation,
        bytes: Vec<u8>,
    ) -> Result<Transition, ServiceError> {
        let expected_command = if defaults {
            ValuesCommand::Default
        } else {
            ValuesCommand::Current
        };
        let expected_pending = if defaults {
            PendingOperation::ReadDefault
        } else {
            PendingOperation::ReadCurrent
        };
        if Some(route) != self.route
            || index != expected_index
            || index != REFLOAT_INDEX
            || Some(operation) != self.operation
            || command != expected_command
            || self.pending != Some(expected_pending)
        {
            return Err(ServiceError::StaleResponse);
        }
        if !defaults && !self.current_mode_allowed {
            return Err(ServiceError::InvalidState);
        }
        let decoded = if let Some(schema) = &self.schema {
            decode_values(&bytes, schema)?
        } else {
            let version = self
                .reported_version
                .as_deref()
                .ok_or(ServiceError::InvalidState)?;
            let Some((schema, values)) = catalog::observe(version, &bytes) else {
                self.fail_active();
                return Ok(Transition::NONE);
            };
            self.live_schema = Some(schema);
            self.availability = Availability::Deferred;
            values
        };
        if let Some(bms) = self.bms {
            bms.validate_strings(&decoded)?;
        }
        self.revision = self.revision.wrapping_add(1);
        let loaded = LoadedValues {
            revision: self.revision,
            source: if defaults {
                ValueSource::Default
            } else {
                ValueSource::Current
            },
            values: decoded,
        };
        if defaults {
            self.defaults = Some(loaded)
        } else {
            self.install_current(loaded, &bytes);
        }
        self.pending = None;
        self.operation = None;
        Ok(Transition::NONE)
    }

    fn install_current(&mut self, loaded: LoadedValues, bytes: &[u8]) {
        let exact = self.runtime_schema()
            && self.schema.as_ref().is_some_and(|schema| {
                encode_values(&loaded.values, schema).is_ok_and(|encoded| encoded == bytes)
            });
        self.current = Some(Current { loaded, exact });
    }

    fn accept_verification(
        &mut self,
        route: Route,
        index: u8,
        expected_index: u8,
        command: ValuesCommand,
        operation: Operation,
        bytes: Vec<u8>,
    ) -> Result<Transition, ServiceError> {
        if Some(route) != self.route
            || index != expected_index
            || index != REFLOAT_INDEX
            || Some(operation) != self.operation
            || self.pending != Some(PendingOperation::Write)
            || command != ValuesCommand::Current
            || !self.current_mode_allowed
            || self.schema.is_none()
            || self.expected_readback.is_none()
        {
            return Err(ServiceError::StaleResponse);
        }
        let decoded = decode_values(&bytes, self.schema.as_ref().expect("checked schema"))?;
        if let Some(bms) = self.bms {
            bms.validate_strings(&decoded)?;
        }
        self.revision = self.revision.wrapping_add(1);
        self.install_current(
            LoadedValues {
                revision: self.revision,
                source: ValueSource::Current,
                values: decoded.clone(),
            },
            &bytes,
        );
        self.pending = None;
        self.operation = None;
        let expected = self.expected_readback.take().expect("checked readback");
        if self.bms.is_some() {
            self.bms_readback_differences = Some(
                decoded
                    .iter()
                    .zip(expected)
                    .filter(|((_, actual), (_, expected))| *actual != *expected)
                    .map(|((name, _), _)| name.clone())
                    .collect(),
            );
            return Ok(Transition::NONE);
        }
        if decoded != expected || !self.current_write_supported() {
            return Err(ServiceError::Conflict);
        }
        Ok(Transition::NONE)
    }

    fn start_operation(&mut self) -> Operation {
        self.next_operation = self.next_operation.wrapping_add(1);
        let operation = Operation(self.next_operation);
        self.operation = Some(operation);
        operation
    }

    fn fail_active(&mut self) {
        self.pending = None;
        self.operation = None;
        self.expected_readback = None;
        self.probe = None;
        self.total_length = None;
        self.assembly.clear();
        if self.deferred_open && self.schema.is_none() {
            self.availability = Availability::Deferred;
            return;
        }
        self.cache_identity = None;
        self.current = None;
        self.availability = if self.schema.is_some() {
            Availability::Ready
        } else {
            Availability::Unavailable
        };
    }

    fn reset_connection(&mut self) {
        self.probe = None;
        self.deferred_open = false;
        self.bms = None;
        self.bms_readback_differences = None;
        self.route = None;
        self.reported_version = None;
        self.can_write = false;
        self.current_mode_allowed = true;
        self.limited = false;
        self.write_path = WritePath::Blocked;
        self.operation = None;
        self.assembly.clear();
        self.total_length = None;
        self.requested_offset = 0;
        self.schema = None;
        self.live_schema = None;
        self.identity = None;
        self.observed_schema = None;
        self.current = None;
        self.defaults = None;
        self.expected_readback = None;
        self.availability = Availability::Unavailable;
        self.pending = None;
        self.cache_identity = None;
    }
}

fn normalized(values: &ConfigurationValues, version: &str) -> ConfigurationValues {
    let mut result = values.clone();
    if !version.starts_with("1.0.")
        && let Some((_, value)) = result
            .iter_mut()
            .find(|(name, _)| name == "meta.is_default")
    {
        *value = ConfigurationValue::Boolean(false);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn runtime_service() -> ConfigurationService {
        // Negative zero decodes successfully but VESC float32_auto writes positive zero.
        let schema = float_view_refloat_configuration_codec::parse_schema(
            b"<ConfigParams><Params><gain><type>1</type><vTx>9</vTx>
              <valDouble>0</valDouble><minDouble>-1</minDouble><maxDouble>1</maxDouble>
              <description>Gain</description></gain></Params>
              <SerOrder><ser>gain</ser></SerOrder><Grouping/></ConfigParams>",
        )
        .unwrap();
        let mut service = ConfigurationService::new();
        service.reported_version = Some("1.3.2".into());
        service.route = Some(Route(42));
        service.can_write = true;
        service.availability = Availability::Ready;
        service.identity = service.admit_schema(&schema, "unfamiliar");
        service.schema = Some(schema);
        service
    }

    fn payload(service: &ConfigurationService, value: f32) -> Vec<u8> {
        let signature = service.identity.as_ref().unwrap().wire_signature;
        [signature.to_be_bytes(), value.to_be_bytes()].concat()
    }

    fn read(service: &mut ConfigurationService, defaults: bool, value: f32) {
        let Some(RequestEffect::Values {
            operation, route, ..
        }) = service.request_values(defaults).unwrap().request
        else {
            panic!("read")
        };
        let command = if defaults {
            ValuesCommand::Default
        } else {
            ValuesCommand::Current
        };
        service
            .accept(
                Response::Values {
                    command,
                    index: 0,
                    bytes: payload(service, value),
                },
                RequestContext::Values {
                    route,
                    index: 0,
                    defaults,
                    operation,
                },
                service.generation,
            )
            .unwrap();
    }

    fn write(
        service: &mut ConfigurationService,
        revision: u64,
        value: f64,
    ) -> Result<Transition, ServiceError> {
        let id = service.identity.clone().unwrap();
        service.request_write(
            &id.package_version,
            &id.fingerprint,
            id.wire_signature,
            revision,
            &vec![("gain".into(), ConfigurationValue::Decimal(value))],
        )
    }

    #[test]
    fn runtime_evidence_belongs_only_to_the_exact_current_read() {
        let mut service = runtime_service();
        read(&mut service, true, 0.0);
        assert!(!service.snapshot().writable);
        read(&mut service, false, 0.0);
        assert!(service.snapshot().writable);
        assert!(!service.snapshot().tune_apply_supported);
        assert_eq!(write(&mut service, 1, 0.5), Err(ServiceError::InvalidState));
        assert_eq!(
            write(&mut service, 2, 2.0),
            Err(ServiceError::Codec(ConfigurationError::InvalidValue))
        );
        read(&mut service, false, -0.0);
        assert!(service.settled_current().is_some());
        assert!(!service.snapshot().writable);
        read(&mut service, true, 0.0);
        assert_eq!(write(&mut service, 3, 0.5), Err(ServiceError::InvalidState));
        read(&mut service, false, 0.5);
        assert!(service.snapshot().writable);
        service.set_flywheel(true);
        assert!(!service.current_write_supported());
        service.set_flywheel(false);
        assert_eq!(write(&mut service, 5, 0.0), Err(ServiceError::InvalidState));
        service.reset();
        assert!(!service.current_write_supported());
    }

    #[test]
    fn noncanonical_readback_cannot_succeed_or_authorize_the_next_write() {
        let mut service = runtime_service();
        read(&mut service, false, 0.5);
        let Some(RequestEffect::Write {
            operation, route, ..
        }) = write(&mut service, 1, 0.0).unwrap().request
        else {
            panic!("write")
        };
        assert_eq!(write(&mut service, 1, 0.0), Err(ServiceError::InvalidState));
        let context = RequestContext::Write {
            route,
            index: 0,
            operation,
        };
        assert!(service.pending_write_valid(service.generation, context));
        assert!(!service.pending_write_valid(Generation(1), context));
        service
            .accept(Response::WriteAcknowledgement, context, service.generation)
            .unwrap();
        assert_eq!(
            service.accept(
                Response::Values {
                    command: ValuesCommand::Current,
                    index: 0,
                    bytes: payload(&service, -0.0)
                },
                RequestContext::Verification {
                    route,
                    index: 0,
                    operation
                },
                service.generation
            ),
            Err(ServiceError::Conflict)
        );
        assert!(!service.pending_write_valid(service.generation, context));
        assert_eq!(write(&mut service, 2, 0.5), Err(ServiceError::InvalidState));
    }

    #[test]
    fn operation_and_revision_counters_wrap_exactly() {
        let mut service = ConfigurationService::new();
        service.next_operation = u64::MAX;
        assert_eq!(service.start_operation(), Operation(0));
        service.revision = u64::MAX;
        let schema = ConfigurationSchema {
            fingerprint: String::new(),
            wire_signature: 0,
            fields: vec![],
            groups: vec![],
        };
        let payload = encode_values(&[], &schema).expect("empty schema payload");
        service.schema = Some(schema);
        service.route = Some(Route(1));
        service.operation = Some(Operation(0));
        service.pending = Some(PendingOperation::ReadCurrent);
        service.generation = Generation(1);
        let result = service.accept_values(
            Route(1),
            0,
            0,
            ValuesCommand::Current,
            false,
            Operation(0),
            payload,
        );
        assert_eq!(result, Ok(Transition::NONE));
        assert_eq!(service.current.expect("current").loaded.revision, 0);
    }
}
