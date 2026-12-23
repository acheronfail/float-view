//! Discovers auxiliary VESC BMS nodes from decoded CAN and firmware observations.
//!
//! Each transition returns ordered probes and value requests. The caller
//! schedules those requests and decodes the responses.

#![forbid(unsafe_code)]

use std::fmt::{self, Debug, Formatter};

pub use float_view_controller_discovery::{Generation, Route, RoutedIdentity, RoutingHint};
use float_view_controller_discovery::{MAX_CAN_ID, MAX_CAN_IDS, MAX_CANDIDATES};

pub use float_view_vesc_firmware_identity::BmsProfile;

const MAX_DISPLAY_CHARACTERS: usize = 80;

/// Largest accepted normalized CAN inventory.
pub const MAX_AUXILIARY_CAN_IDS: usize = MAX_CAN_IDS;
/// Largest publishable BMS candidate set.
pub const MAX_BMS_CANDIDATES: usize = MAX_CANDIDATES;
/// Highest accepted VESC CAN route.
pub const MAX_AUXILIARY_CAN_ID: u8 = MAX_CAN_ID;

/// Public auxiliary BMS lifecycle state.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Status {
    #[default]
    Discovering,
    NotFound,
    Unsupported,
    Attached,
    Unavailable,
    Ambiguous,
}

impl Status {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Discovering => "discovering",
            Self::NotFound => "not_found",
            Self::Unsupported => "unsupported",
            Self::Attached => "attached",
            Self::Unavailable => "unavailable",
            Self::Ambiguous => "ambiguous",
        }
    }
}

/// One display-safe BMS candidate.
#[derive(Clone, Eq, PartialEq)]
pub struct Candidate {
    pub route: Route,
    pub hardware_name: String,
    pub vesc_version: String,
}

impl Debug for Candidate {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("Candidate")
            .field("route", &self.route)
            .field("hardware_name", &"[redacted]")
            .field("vesc_version", &self.vesc_version)
            .finish()
    }
}

/// Stable auxiliary discovery and liveness failures.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum IssueCode {
    TooManyCanDevices,
    TooManyBmsCandidates,
    PreferredBmsUnavailable,
    DiscoveryUnavailable,
}

impl IssueCode {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::TooManyCanDevices => "too_many_can_devices",
            Self::TooManyBmsCandidates => "too_many_bms_candidates",
            Self::PreferredBmsUnavailable => "preferred_bms_unavailable",
            Self::DiscoveryUnavailable => "bms_unavailable",
        }
    }
}

/// Payload-free issue suitable for future application mapping.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Issue {
    pub code: IssueCode,
    pub message: &'static str,
}

/// An explicit preference is authoritative. A learned route is only a shortcut.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Routing {
    #[default]
    Automatic,
    Preferred(u8),
    Learned(RoutingHint),
}

/// Ordered work for the future runtime to execute.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Effect {
    UpdateHint(Option<RoutingHint>),
    PingCan {
        generation: Generation,
    },
    ProbeFirmware {
        route: Route,
        generation: Generation,
    },
    RequestValues {
        route: Route,
        generation: Generation,
    },
}

/// Atomic ordered output of one state transition.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Transition {
    pub effects: Vec<Effect>,
}

impl Transition {
    fn one(effect: Effect) -> Self {
        Self {
            effects: vec![effect],
        }
    }

    /// Return whether the transition performs no runtime work.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.effects.is_empty()
    }
}

/// Deterministic public state with an opaque owned last observation.
#[derive(Clone, Eq, PartialEq)]
pub struct State<O> {
    pub status: Status,
    pub connection: Option<Route>,
    pub candidates: Vec<Candidate>,
    pub latest_observation: Option<O>,
    pub issue: Option<Issue>,
}

impl<O> Default for State<O> {
    fn default() -> Self {
        Self {
            status: Status::Discovering,
            connection: None,
            candidates: Vec::new(),
            latest_observation: None,
            issue: None,
        }
    }
}

impl<O> Debug for State<O> {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("State")
            .field("status", &self.status)
            .field("connection", &self.connection)
            .field("candidates", &self.candidates)
            .field(
                "latest_observation",
                &self.latest_observation.as_ref().map(|_| "[redacted]"),
            )
            .field("issue", &self.issue)
            .finish()
    }
}

/// Checked caller errors that do not mutate discovery state.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum InputError {
    InvalidLocalRoute,
    InvalidPreferredCanId,
    InvalidInventoryRoute,
    InvalidInventorySize,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Phase {
    Idle,
    AwaitingCan,
    ProbingAutomatic,
    ProbingPreferred,
    ProbingLearned(RoutingHint),
    VerifyingLearned,
    Learning(RoutingHint),
    Selected,
    Complete,
}

/// Complete pure auxiliary VBMS discovery and availability owner.
pub struct AuxiliaryNodeDiscovery<O> {
    generation: Generation,
    state: State<O>,
    phase: Phase,
    active_probe: Option<Route>,
    pending_can_ids: Vec<u8>,
    discovered: Vec<RoutedIdentity>,
    profile: Option<BmsProfile>,
}

impl<O> Default for AuxiliaryNodeDiscovery<O> {
    fn default() -> Self {
        Self::new()
    }
}

impl<O> Debug for AuxiliaryNodeDiscovery<O> {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("AuxiliaryNodeDiscovery")
            .field("generation", &self.generation)
            .field("state", &self.state)
            .field("phase", &self.phase)
            .field("active_probe", &self.active_probe)
            .field("pending_can_ids", &self.pending_can_ids)
            .field("discovered_count", &self.discovered.len())
            .finish()
    }
}

impl<O> AuxiliaryNodeDiscovery<O> {
    #[must_use]
    pub const fn new() -> Self {
        Self {
            generation: Generation(0),
            state: State {
                status: Status::Discovering,
                connection: None,
                candidates: Vec::new(),
                latest_observation: None,
                issue: None,
            },
            phase: Phase::Idle,
            active_probe: None,
            pending_can_ids: Vec::new(),
            discovered: Vec::new(),
            profile: None,
        }
    }

    /// Current auxiliary generation.
    #[must_use]
    pub const fn generation(&self) -> Generation {
        self.generation
    }

    /// Current public state.
    #[must_use]
    pub const fn state(&self) -> &State<O> {
        &self.state
    }

    /// Profile of the selected route for this generation only.
    #[must_use]
    pub fn profile(&self) -> Option<BmsProfile> {
        self.profile
    }

    /// Current firmware probe route, when one is pending.
    #[must_use]
    pub const fn active_probe(&self) -> Option<Route> {
        self.active_probe
    }

    /// Begin a new generation from already decoded and attributed identities.
    pub fn begin(
        &mut self,
        local_identity: RoutedIdentity,
        reusable_inventory: Option<&[RoutedIdentity]>,
        routing: Routing,
    ) -> Result<Transition, InputError> {
        validate_begin(&local_identity, reusable_inventory, routing)?;
        self.clear_next_generation();

        if let Some(profile) = local_identity.identity.bms_profile() {
            return Ok(self.select(Route::Direct, profile));
        }

        if let Routing::Preferred(can_id) = routing {
            let route = Route::Can(can_id);
            if let Some(identity) = reusable_inventory
                .into_iter()
                .flatten()
                .find(|identity| identity.route == route)
            {
                return Ok(self.preferred(identity));
            }
            self.phase = Phase::ProbingPreferred;
            return Ok(self.probe(route));
        }

        if let Some(inventory) = reusable_inventory {
            let mut transition = inventory
                .iter()
                .filter(|value| matches!(value.route, Route::Can(_)))
                .find_map(|value| self.record_bms(value))
                .unwrap_or_else(|| self.finish());
            if let Routing::Learned(hint) = routing {
                if self.phase == Phase::Learning(hint) {
                    self.phase = Phase::Selected;
                } else {
                    transition.effects.insert(0, Effect::UpdateHint(None));
                }
            }
            return Ok(transition);
        }
        if let Routing::Learned(hint) = routing {
            self.phase = Phase::ProbingLearned(hint);
            return Ok(self.probe(Route::Can(hint.can_id)));
        }
        Ok(self.scan())
    }

    fn scan(&mut self) -> Transition {
        self.phase = Phase::AwaitingCan;
        Transition::one(Effect::PingCan {
            generation: self.generation,
        })
    }

    fn discard_and_scan(&mut self) -> Transition {
        self.profile = None;
        self.state.connection = None;
        let mut transition = self.scan();
        transition.effects.insert(0, Effect::UpdateHint(None));
        transition
    }

    /// Only the first values request on a verified shortcut can restart discovery.
    pub fn learned_values_failed(
        &mut self,
        route: Route,
        generation: Generation,
    ) -> Option<Transition> {
        (self.generation == generation
            && self.state.connection == Some(route)
            && self.phase == Phase::VerifyingLearned)
            .then(|| self.discard_and_scan())
    }

    /// Normalize one CAN ping result and begin sequential probing.
    pub fn accept_can_ids(&mut self, raw_can_ids: &[u8], generation: Generation) -> Transition {
        if generation != self.generation || self.phase != Phase::AwaitingCan {
            return Transition::default();
        }
        let mut present = [false; MAX_CAN_ID as usize + 1];
        for &can_id in raw_can_ids {
            if can_id <= MAX_CAN_ID {
                present[can_id as usize] = true;
            }
        }
        if present.iter().filter(|value| **value).count() > MAX_CAN_IDS {
            return self.fail(
                IssueCode::TooManyCanDevices,
                "The CAN network reported more than 64 devices.",
            );
        }
        self.pending_can_ids.clear();
        self.pending_can_ids.extend(
            present
                .iter()
                .enumerate()
                .filter_map(|(can_id, is_present)| is_present.then_some(can_id as u8)),
        );
        self.phase = Phase::ProbingAutomatic;
        self.next_probe()
    }

    /// Accept one decoded identity only for the current attributed probe.
    pub fn accept_firmware(&mut self, value: RoutedIdentity, generation: Generation) -> Transition {
        if generation != self.generation
            || self.active_probe != Some(value.route)
            || !valid_can_route(value.route)
        {
            return Transition::default();
        }
        self.active_probe = None;
        match self.phase {
            Phase::ProbingPreferred => self.preferred(&value),
            Phase::ProbingLearned(hint) => {
                if let Some(profile) = value.identity.bms_profile()
                    && value.identity.controller_uuid == hint.firmware_uuid()
                {
                    let transition = self.select(value.route, profile);
                    self.phase = Phase::VerifyingLearned;
                    transition
                } else {
                    self.discard_and_scan()
                }
            }
            Phase::ProbingAutomatic => self.record_bms(&value).unwrap_or_else(|| self.next_probe()),
            _ => Transition::default(),
        }
    }

    /// Resolve one current firmware-probe timeout.
    pub fn probe_timed_out(&mut self, route: Route, generation: Generation) -> Transition {
        if generation != self.generation || self.active_probe != Some(route) {
            return Transition::default();
        }
        self.active_probe = None;
        match self.phase {
            Phase::ProbingLearned(_) => self.discard_and_scan(),
            Phase::ProbingPreferred => self.fail(
                IssueCode::PreferredBmsUnavailable,
                "The configured BMS route did not respond.",
            ),
            Phase::ProbingAutomatic => self.next_probe(),
            _ => Transition::default(),
        }
    }

    /// Resolve one current CAN-scan timeout or scheduling failure.
    pub fn scan_failed(&mut self, generation: Generation) -> Transition {
        if generation != self.generation || self.phase != Phase::AwaitingCan {
            return Transition::default();
        }
        self.fail(
            IssueCode::DiscoveryUnavailable,
            "BMS discovery is unavailable.",
        )
    }

    /// Attach a current observation to the selected route.
    pub fn accept_observation(
        &mut self,
        route: Route,
        generation: Generation,
        observation: O,
    ) -> Transition {
        if generation != self.generation || self.state.connection != Some(route) {
            return Transition::default();
        }
        self.state.status = Status::Attached;
        self.state.latest_observation = Some(observation);
        self.state.issue = None;
        let prior = std::mem::replace(&mut self.phase, Phase::Selected);
        if let Phase::Learning(hint) = prior {
            return Transition::one(Effect::UpdateHint(Some(hint)));
        }
        Transition::default()
    }

    /// Mark only the current selected route unavailable while retaining its observation.
    pub fn mark_unavailable(&mut self, route: Route, generation: Generation) -> Transition {
        if generation != self.generation || self.state.connection != Some(route) {
            return Transition::default();
        }
        self.state.status = Status::Unavailable;
        self.state.issue = Some(issue(
            IssueCode::DiscoveryUnavailable,
            "BMS values are unavailable.",
        ));
        Transition::default()
    }

    /// Clear all state and invalidate work from the prior generation.
    pub fn reset(&mut self) {
        self.clear_next_generation();
        self.phase = Phase::Idle;
    }

    fn clear_next_generation(&mut self) {
        self.generation = Generation(self.generation.0.wrapping_add(1));
        self.state = State::default();
        self.profile = None;
        self.phase = Phase::Idle;
        self.active_probe = None;
        self.pending_can_ids.clear();
        self.discovered.clear();
    }

    fn probe(&mut self, route: Route) -> Transition {
        self.active_probe = Some(route);
        Transition::one(Effect::ProbeFirmware {
            route,
            generation: self.generation,
        })
    }

    fn next_probe(&mut self) -> Transition {
        if self.pending_can_ids.is_empty() {
            return self.finish();
        }
        let can_id = self.pending_can_ids.remove(0);
        self.probe(Route::Can(can_id))
    }

    fn record_bms(&mut self, value: &RoutedIdentity) -> Option<Transition> {
        if !value.identity.is_bms() {
            return None;
        }
        if self.discovered.len() == MAX_BMS_CANDIDATES {
            return Some(self.fail(
                IssueCode::TooManyBmsCandidates,
                "More than 16 BMS nodes were found.",
            ));
        }
        self.discovered.push(value.clone());
        None
    }

    fn preferred(&mut self, value: &RoutedIdentity) -> Transition {
        if let Some(profile) = value.identity.bms_profile() {
            self.select(value.route, profile)
        } else if value.identity.is_bms() {
            self.discovered.push(value.clone());
            self.finish()
        } else {
            self.fail(
                IssueCode::PreferredBmsUnavailable,
                "The configured BMS route is unavailable.",
            )
        }
    }

    fn finish(&mut self) -> Transition {
        // A display-only identity can never displace a supported route.
        let first_supported = self
            .discovered
            .iter()
            .find_map(|node| node.identity.bms_profile());
        if let Some(profile) = first_supported {
            self.discovered.retain(supports_bms);
            if let [node] = self.discovered.as_slice() {
                let hint = node
                    .route
                    .can_id()
                    .and_then(|id| RoutingHint::new(id, node.identity.controller_uuid).ok());
                let transition = self.select(node.route, profile);
                if let Some(hint) = hint {
                    self.phase = Phase::Learning(hint);
                }
                return transition;
            }
        }
        self.discovered.sort_by_key(|value| route_key(value.route));
        self.state.candidates = self.discovered.iter().map(candidate).collect();
        if first_supported.is_none() && !self.discovered.is_empty() {
            self.phase = Phase::Complete;
            self.state.status = Status::Unsupported;
            return Transition::default();
        }
        match self.discovered.len() {
            0 => {
                self.phase = Phase::Complete;
                self.state.status = Status::NotFound;
                Transition::default()
            }
            _ => {
                self.phase = Phase::Complete;
                self.state.status = Status::Ambiguous;
                Transition::default()
            }
        }
    }

    fn select(&mut self, route: Route, profile: BmsProfile) -> Transition {
        self.profile = Some(profile);
        self.phase = Phase::Selected;
        self.active_probe = None;
        self.pending_can_ids.clear();
        self.state.status = Status::Discovering;
        self.state.connection = Some(route);
        self.state.candidates.clear();
        self.state.issue = None;
        Transition::one(Effect::RequestValues {
            route,
            generation: self.generation,
        })
    }

    fn fail(&mut self, code: IssueCode, message: &'static str) -> Transition {
        self.phase = Phase::Complete;
        self.active_probe = None;
        self.pending_can_ids.clear();
        self.discovered.clear();
        self.state.status = Status::Unavailable;
        self.state.connection = None;
        self.state.candidates.clear();
        self.state.issue = Some(issue(code, message));
        Transition::default()
    }
}

fn validate_begin(
    local_identity: &RoutedIdentity,
    reusable_inventory: Option<&[RoutedIdentity]>,
    routing: Routing,
) -> Result<(), InputError> {
    if local_identity.route != Route::Direct {
        return Err(InputError::InvalidLocalRoute);
    }
    if matches!(routing, Routing::Preferred(id) | Routing::Learned(RoutingHint {can_id: id, ..}) if id > MAX_CAN_ID)
    {
        return Err(InputError::InvalidPreferredCanId);
    }
    if let Some(inventory) = reusable_inventory {
        let mut direct_seen = false;
        let mut can_seen = [false; MAX_CAN_ID as usize + 1];
        let mut can_count = 0_usize;
        for value in inventory {
            match value.route {
                Route::Direct if !direct_seen => direct_seen = true,
                Route::Direct => return Err(InputError::InvalidInventoryRoute),
                Route::Can(can_id) if can_id <= MAX_CAN_ID && !can_seen[can_id as usize] => {
                    can_seen[can_id as usize] = true;
                    can_count += 1;
                    if can_count > MAX_CAN_IDS {
                        return Err(InputError::InvalidInventorySize);
                    }
                }
                Route::Can(_) => return Err(InputError::InvalidInventoryRoute),
            }
        }
    }
    Ok(())
}

fn valid_can_route(route: Route) -> bool {
    matches!(route, Route::Can(can_id) if can_id <= MAX_CAN_ID)
}

/// Whether this identity has an audited values decoder.
#[must_use]
pub fn supports_bms(value: &RoutedIdentity) -> bool {
    value.identity.bms_profile().is_some()
}

fn candidate(value: &RoutedIdentity) -> Candidate {
    Candidate {
        route: value.route,
        hardware_name: value
            .identity
            .hardware_name
            .chars()
            .filter(|c| {
                !c.is_control() && !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
            })
            .take(MAX_DISPLAY_CHARACTERS)
            .collect(),
        vesc_version: format!("{}.{:02}", value.identity.major, value.identity.minor),
    }
}

fn route_key(route: Route) -> i16 {
    match route {
        Route::Direct => -1,
        Route::Can(can_id) => i16::from(can_id),
    }
}

const fn issue(code: IssueCode, message: &'static str) -> Issue {
    Issue { code, message }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generation_wrap_and_reset_are_explicit() {
        let mut discovery = AuxiliaryNodeDiscovery::<u8>::new();
        discovery.generation = Generation(u64::MAX);
        discovery.reset();
        assert_eq!(discovery.generation(), Generation(0));
        assert_eq!(discovery.state(), &State::default());
        assert_eq!(discovery.phase, Phase::Idle);
    }
}
