//! Automatic ride announcements, history and one bounded speech slot, independent of views.
use crate::{
    BackendService, Dispatch,
    facts::Completion,
    operations::Failure,
    os::{Effect, Fact},
    policy::Timer,
};
use float_view_application_runtime::{
    load::{self, Source, Winner},
    telemetry::{FootpadState, NormalizedSample, PackageMode, RideState},
};
use float_view_product_store::{AnnouncementSettings, UnitPreference};
use serde::{Deserialize, Serialize};

mod battery;
mod notifications;
mod phrase;

const SPEECH_TIMEOUT_MS: u64 = 10_000;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Battery {
    Low,
    OverVoltage,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TestKind {
    Speed,
    Load,
    Combined,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Finished,
    Interrupted,
    Unavailable,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Readiness {
    Initializing,
    Ready,
    Unavailable,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    NoOfflineVoice,
    EngineUnavailable,
    AudioUnavailable,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Lowering {
    Adjustable,
    Automatic,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AudioState {
    pub status: Readiness,
    pub reason: Option<Reason>,
    pub lowering_control: Lowering,
    pub voice_settings_available: bool,
}
impl Default for AudioState {
    fn default() -> Self {
        Self {
            status: Readiness::Unavailable,
            reason: Some(Reason::EngineUnavailable),
            lowering_control: Lowering::Automatic,
            voice_settings_available: false,
        }
    }
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Footpad {
    Left,
    Right,
    Both,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Speech {
    pub id: u64,
    pub expires_at_ms: u64,
    pub footpad: Option<Footpad>,
    pub battery: Option<Battery>,
    pub temperatures: Option<SpokenTemperatures>,
    pub load: Option<SpokenLoad>,
    pub speed: Option<u64>,
    pub imperial: bool,
    pub volume: u64,
    pub lower_other_audio: bool,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SpokenLoad {
    pub source: Source,
    pub percent: u64,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TemperatureSource {
    Controller,
    Motor,
    BmsCircuitry,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SpokenTemperature {
    pub source: TemperatureSource,
    pub degrees: u64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SpokenTemperatures {
    pub battery_cells: Option<u64>,
    pub component: Option<SpokenTemperature>,
}

struct Observation {
    generation: u64,
    at: u64,
    riding: bool,
    load: load::Load,
    speed: Option<f64>,
    controller_temp_c: Option<f64>,
    motor_temp_c: Option<f64>,
}

#[derive(Default)]
struct RideSpeech {
    load: Option<Winner>,
    speed: Option<f64>,
    temperatures: Option<SpokenTemperatures>,
}

struct Active {
    id: u64,
    deadline: u64,
    generation: Option<u64>,
    test: bool,
    battery: bool,
}
#[derive(Default)]
pub(crate) struct State {
    pub audio: AudioState,
    pub last_published_battery_warning: Option<Battery>,
    last_attempt: Option<u64>,
    last_temperature_at: Option<u64>,
    last_temperature_alert: Option<u64>,
    pub(crate) sequence: u64,
    history: std::collections::VecDeque<crate::facts::AnnouncementEntry>,
    history_session: Option<String>,
    active: Option<Active>,
    observation: Option<Observation>,
    flywheel: bool,
    released_at: [Option<u64>; 2],
    battery: battery::State,
    visual_battery: battery::VisualState,
    warning: notifications::Warning,
}
impl State {
    fn can_speak(&self, settings: &AnnouncementSettings) -> bool {
        settings.speech_enabled
            && settings.volume_percent > 0
            && self.audio.status == Readiness::Ready
    }
    fn temperature_ready(&self, now: u64, repeat_seconds: u64) -> bool {
        self.last_temperature_at
            .is_none_or(|last| now.saturating_sub(last) >= repeat_seconds.max(60) * 1000)
    }
    pub(crate) fn reset_footpads(&mut self) {
        self.released_at = [None; 2];
    }
    pub(crate) fn invalidate(&mut self) {
        self.history.clear();
        self.observation = None;
        self.flywheel = false;
        self.reset_footpads();
        self.battery.reset();
        self.visual_battery.reset();
    }
}
impl BackendService {
    pub(crate) fn observe_announcement(&mut self, sample: &NormalizedSample) {
        if self.policy.active.as_ref().map(|a| a.generation)
            != self
                .policy
                .announcements
                .observation
                .as_ref()
                .map(|o| o.generation)
        {
            self.policy.announcements.flywheel = false;
        }
        match sample.package_mode {
            Some(PackageMode::Flywheel) => self.policy.announcements.flywheel = true,
            Some(PackageMode::Normal | PackageMode::HandTest) => {
                self.policy.announcements.flywheel = false;
            }
            // Missing mode is not confirmation that flywheel has ended.
            None | Some(PackageMode::Unknown) => {}
        }
        self.refresh_battery_context(Some(sample));
        // Check the previous sample before replacing its freshness evidence.
        if self.speech_values().2.is_none() {
            self.policy.announcements.reset_footpads();
            if self
                .policy
                .announcements
                .active
                .as_ref()
                .is_some_and(|a| !a.test)
            {
                self.cancel_speech(Outcome::Interrupted);
            }
        }
        if let Some(a) = &self.policy.active {
            self.policy.announcements.observation = Some(Observation {
                generation: a.generation,
                at: self.policy.exchange.now,
                riding: sample.ride_state == RideState::Riding,
                load: load::calculate(
                    sample,
                    self.runtime.snapshot().application.current_limits.as_ref(),
                ),
                speed: sample.speed_kph,
                controller_temp_c: sample.controller_temp_c,
                motor_temp_c: sample.motor_temp_c,
            });
            if sample
                .pack_voltage_v
                .is_none_or(|v| !v.is_finite() || v <= 0.)
                || matches!(
                    sample.package_state,
                    None | Some(float_view_application_runtime::telemetry::PackageState::Unknown)
                )
            {
                self.reset_battery_announcements();
            }
            self.policy.announcements.battery.observe(
                self.policy.exchange.now,
                !self.policy.announcements.flywheel
                    && sample.package_state
                        == Some(float_view_application_runtime::telemetry::PackageState::Running),
                sample.pack_voltage_v,
                sample.battery_current_a,
            );
            let released = match sample.footpad_state {
                Some(FootpadState::Left) => Some([false, true]),
                Some(FootpadState::Right) => Some([true, false]),
                Some(FootpadState::None) => Some([true, true]),
                Some(FootpadState::Both) => Some([false, false]),
                _ => None,
            };
            if !self.policy.announcements.flywheel
                && self.policy.settings.announcements.footpad_enabled
                && self.speech_values().2.is_some()
                && sample
                    .speed_kph
                    .is_some_and(|v| v.is_finite() && v.abs() > 5. && v.abs() <= 200.)
                && let Some(released) = released
            {
                for (start, released) in self
                    .policy
                    .announcements
                    .released_at
                    .iter_mut()
                    .zip(released)
                {
                    if released {
                        start.get_or_insert(self.policy.exchange.now);
                    } else {
                        *start = None;
                    }
                }
            } else {
                self.policy.announcements.reset_footpads();
            }
        }
    }
    pub(crate) fn cancel_speech(&mut self, outcome: Outcome) {
        if let Some(a) = self.policy.announcements.active.take() {
            self.policy.exchange.cancel_speech(a.id);
            if a.test {
                self.finish_pending(a.id, Ok(Completion::Announcement { outcome }));
            }
        }
    }
    pub(crate) fn complete_speech(&mut self, id: u64, outcome: Outcome) {
        if self
            .policy
            .announcements
            .active
            .as_ref()
            .is_some_and(|a| a.id == id)
        {
            if self
                .policy
                .announcements
                .active
                .as_ref()
                .is_some_and(|a| self.policy.exchange.now >= a.deadline)
            {
                self.cancel_speech(Outcome::Unavailable);
            } else {
                self.policy.announcements.active = None;
                self.finish_pending(id, Ok(Completion::Announcement { outcome }));
            }
        }
    }
    pub(crate) fn speech_client_disconnected(&mut self, owner: u64) {
        if self
            .policy
            .announcements
            .active
            .as_ref()
            .is_some_and(|a| self.pending.get(&a.id).is_some_and(|p| p.owner == owner))
        {
            self.cancel_speech(Outcome::Interrupted);
        }
    }
    fn speech_ready(&self) -> bool {
        self.policy.announcements.last_attempt.is_none_or(|last| {
            self.policy.exchange.now.saturating_sub(last)
                >= self.policy.settings.announcements.repeat_interval_seconds * 1000
        })
    }
    fn speech_values(&self) -> (Option<Winner>, Option<f64>, Option<u64>) {
        let Some(observation) = &self.policy.announcements.observation else {
            return (None, None, None);
        };
        let runtime = self.runtime.snapshot().application;
        if self.policy.active.as_ref().is_none_or(|a| {
            a.generation != observation.generation
                || a.state != crate::os::LinkState::Ready
                || a.reconnect_started.is_some()
        }) || runtime.phase != float_view_application_runtime::coordinator::Phase::Ready
            || runtime.standalone_bms
            || self.policy.exchange.now.saturating_sub(observation.at) >= 2000
        {
            return (None, None, None);
        }
        let settings = &self.policy.settings.announcements;
        let winner = observation.load.winner.filter(|w| {
            settings.load_enabled && w.fraction * 100. > settings.load_threshold_percent
        });
        let speed = observation
            .speed
            .filter(|v| {
                v.is_finite()
                    && v.abs() <= 200.
                    && settings.speed_enabled
                    && v.abs() > settings.speed_threshold_kph
            })
            .map(f64::abs);
        (winner, speed, Some(observation.generation))
    }
    fn qualified_temperatures(&self, generation: Option<u64>) -> Option<SpokenTemperatures> {
        generation?;
        let settings = &self.policy.settings.announcements;
        let observation = self.policy.announcements.observation.as_ref()?;
        if !settings.temperature_enabled || !observation.riding {
            return None;
        }
        let active = self.policy.active.as_ref()?;
        let runtime = self.runtime.snapshot().application;
        let bms = active.fresh_bms(&runtime.bms, self.policy.exchange.epoch, 2_000);
        spoken_temperatures(
            settings,
            bms.map(|bms| bms.highest_cell_temperature_c),
            [
                observation.controller_temp_c,
                observation.motor_temp_c,
                bms.map(|bms| bms.highest_circuitry_temperature_c()),
            ],
            self.policy.settings.unit_preferences.temperature,
        )
    }
    fn emit_speech(
        &mut self,
        id: u64,
        ride: RideSpeech,
        generation: Option<u64>,
        test: bool,
        battery: Option<Battery>,
    ) -> Result<(), Failure> {
        let settings = &self.policy.settings.announcements;
        let imperial = self.policy.settings.unit_preferences.speed == UnitPreference::Imperial;
        let includes_temperature = ride.temperatures.is_some();
        self.policy.announcements.last_attempt = Some(self.policy.exchange.now);
        self.policy.exchange.push(Effect::Speak {
            speech: Speech {
                id,
                expires_at_ms: self.policy.exchange.now.saturating_add(SPEECH_TIMEOUT_MS),
                footpad: if test || battery.is_some() {
                    None
                } else {
                    self.qualified_footpad()
                },
                battery,
                temperatures: ride.temperatures,
                load: ride.load.map(rounded_load),
                speed: ride.speed.map(|v| rounded_speed(v, imperial)),
                imperial,
                volume: settings.volume_percent,
                lower_other_audio: settings.lower_other_audio,
            },
        })?;
        if includes_temperature {
            self.policy.announcements.last_temperature_at = Some(self.policy.exchange.now);
        }
        self.policy.announcements.active = Some(Active {
            id,
            deadline: self.policy.exchange.now.saturating_add(SPEECH_TIMEOUT_MS),
            generation,
            test,
            battery: battery.is_some(),
        });
        Ok(())
    }
    pub(crate) fn test_announcement(
        &mut self,
        owner: u64,
        kind: TestKind,
    ) -> Result<Dispatch, Failure> {
        self.step_announcements()?;
        if !self.policy.settings.announcements.speech_enabled {
            return Err(Failure::InvalidState);
        }
        // Manual previews wait only for the speech slot, not the automatic repeat interval.
        if self.policy.announcements.active.is_some() {
            return Err(Failure::InvalidState);
        }
        self.policy.announcements.last_attempt = Some(self.policy.exchange.now);
        if self.policy.settings.announcements.volume_percent == 0 {
            return Ok(Dispatch::Complete(Box::new(Completion::Announcement {
                outcome: Outcome::Finished,
            })));
        }
        if self.policy.announcements.audio.status != Readiness::Ready {
            self.policy.exchange.push(Effect::RefreshSpeech)?;
            return Ok(Dispatch::Complete(Box::new(Completion::Announcement {
                outcome: Outcome::Unavailable,
            })));
        }
        let id = self.policy.exchange.id()?;
        let (sender, receiver) = tokio::sync::oneshot::channel();
        self.pending.insert(
            id,
            crate::dispatch::Pending {
                owner,
                kind: crate::dispatch::PendingKind::Speech,
                diagnostic_kind: None,
                started_ms: self.policy.exchange.now,
                application_generation: self.runtime.snapshot().application.generation.0,
                deadline: self.policy.exchange.now.saturating_add(SPEECH_TIMEOUT_MS),
                sender,
            },
        );
        let admitted = self
            .emit_speech(
                id,
                RideSpeech {
                    load: (!matches!(kind, TestKind::Speed)).then_some(Winner {
                        source: Source::Motor,
                        fraction: 0.72,
                    }),
                    speed: (!matches!(kind, TestKind::Load)).then_some(25.),
                    temperatures: None,
                },
                None,
                true,
                None,
            )
            .and_then(|()| self.arm_timer(Timer::Speech, 100, None));
        if let Err(error) = admitted {
            self.cancel_timer(Timer::Speech);
            self.cancel_speech(Outcome::Unavailable);
            self.finish_pending(id, Err(error.clone()));
            return Err(error);
        }
        Ok(Dispatch::Pending(receiver, SPEECH_TIMEOUT_MS))
    }
    fn qualified_footpad(&self) -> Option<Footpad> {
        let settings = &self.policy.settings.announcements;
        if !settings.footpad_enabled {
            return None;
        }
        let qualified = self.policy.announcements.released_at.map(|start| {
            start.is_some_and(|at| {
                self.policy.exchange.now.saturating_sub(at) >= settings.footpad_delay_seconds * 1000
            })
        });
        match qualified {
            [true, true] => Some(Footpad::Both),
            [true, false] => Some(Footpad::Left),
            [false, true] => Some(Footpad::Right),
            _ => None,
        }
    }
    pub(crate) fn refresh_battery_context(&mut self, sample: Option<&NormalizedSample>) {
        let snapshot = self.runtime.snapshot().application;
        let context = battery::resolve(&snapshot)
            .map(|(revision, limits)| (snapshot.generation.0, revision, limits));
        let visual_context = self.policy.active.as_ref().map(|active| {
            (
                active.generation,
                context.map(|(_, _, limits)| limits),
                active.battery.full_charge_voltage(),
            )
        });
        let visual = &mut self.policy.announcements.visual_battery;
        visual.context(visual_context);
        if let Some(sample) = sample {
            let bms = self.policy.active.as_ref().and_then(|active| {
                active.fresh_bms(&snapshot.bms, self.policy.exchange.epoch, 5_000)
            });
            visual.observe(
                self.policy.exchange.now,
                sample.pack_voltage_v,
                battery::ChargeEvidence::from_sample(sample, bms),
            );
        }
        if self.policy.announcements.battery.context(context)
            && self
                .policy
                .announcements
                .active
                .as_ref()
                .is_some_and(|a| a.battery)
        {
            self.cancel_speech(Outcome::Interrupted);
        }
    }
    pub(crate) fn battery_warning(&self) -> Option<Battery> {
        self.speech_values().2?;
        self.policy
            .announcements
            .visual_battery
            .warning(self.policy.exchange.now)
    }
    pub(crate) fn reset_battery_announcements(&mut self) {
        self.policy.announcements.battery.reset();
        if self
            .policy
            .announcements
            .active
            .as_ref()
            .is_some_and(|a| a.battery)
        {
            self.cancel_speech(Outcome::Interrupted);
        }
    }
    pub(crate) fn step_announcements(&mut self) -> Result<(), Failure> {
        self.refresh_battery_context(None);
        let (winner, speed, generation) = self.speech_values();
        let now = self.policy.exchange.now;
        if generation.is_none() {
            self.policy.announcements.visual_battery.reset();
        }
        // Flywheel excludes automatic speech, not valid electrical observations.
        let (winner, speed, generation) = if self.policy.announcements.flywheel {
            (None, None, None)
        } else {
            (winner, speed, generation)
        };
        if generation.is_none() {
            self.policy.announcements.reset_footpads();
            self.policy.announcements.battery.reset();
        }
        let footpad = self.qualified_footpad();
        let temperatures = self.qualified_temperatures(generation);
        let temperature_qualified = temperatures.is_some();
        let temperatures_due = temperatures.as_ref().filter(|_| {
            self.policy.announcements.temperature_ready(
                now,
                self.policy.settings.announcements.repeat_interval_seconds,
            )
        });
        // Threshold crossings stop future attempts, not an admitted phrase.
        // Invalid or stale board context still interrupts automatic speech.
        if let Some(a) = &self.policy.announcements.active {
            if now >= a.deadline {
                self.cancel_speech(Outcome::Unavailable);
            } else if !a.test && a.generation != generation {
                self.cancel_speech(Outcome::Interrupted);
            }
        }
        let battery = if self.policy.settings.announcements.battery_charge_enabled {
            self.policy.announcements.battery.due(now)
        } else {
            None
        };
        let battery = battery.filter(|_| self.policy.announcements.active.is_none());
        let ordinary_due =
            battery.is_none() && self.speech_ready() && self.policy.announcements.active.is_none();
        self.publish_announcements(
            generation,
            battery,
            temperatures.as_ref(),
            ordinary_due && temperatures_due.is_some(),
            (ordinary_due && (footpad.is_some() || winner.is_some() || speed.is_some()))
                .then_some((footpad, winner, speed)),
        );
        if let Some(battery) = battery {
            self.policy.announcements.battery.attempted(battery, now);
            self.policy.announcements.last_attempt = Some(now);
            if self
                .policy
                .announcements
                .can_speak(&self.policy.settings.announcements)
                && let Ok(id) = self.policy.exchange.id()
            {
                let _ =
                    self.emit_speech(id, RideSpeech::default(), generation, false, Some(battery));
            }
        }
        if (temperatures_due.is_some() || footpad.is_some() || winner.is_some() || speed.is_some())
            && self.speech_ready()
        {
            self.policy.announcements.last_attempt = Some(now);
            if self.policy.announcements.active.is_none()
                && self
                    .policy
                    .announcements
                    .can_speak(&self.policy.settings.announcements)
                && let Ok(id) = self.policy.exchange.id()
            {
                let ride = RideSpeech {
                    load: winner,
                    speed,
                    temperatures: temperatures_due.cloned(),
                };
                let _ = self.emit_speech(id, ride, generation, false, None);
            }
        }
        let needed = self.policy.announcements.visual_battery.pending()
            || self.policy.announcements.battery.pending()
            || self.policy.announcements.active.is_some()
            || winner.is_some()
            || speed.is_some()
            || temperature_qualified
            || self
                .policy
                .announcements
                .released_at
                .iter()
                .any(Option::is_some);
        if needed
            && !self.policy.timers.values().any(|t| t.kind == Timer::Speech)
            && self.arm_timer(Timer::Speech, 100, None).is_err()
        {
            self.cancel_timer(Timer::Speech);
            self.cancel_speech(Outcome::Unavailable);
        }
        Ok(())
    }
    pub(crate) fn apply_speech_fact(&mut self, fact: Fact) {
        match fact {
            Fact::SpeechReady { state } => self.policy.announcements.audio = state,
            Fact::SpeechFinished { id, outcome } => self.complete_speech(id, outcome),
            _ => {}
        }
    }
}

fn rounded_load(w: Winner) -> SpokenLoad {
    SpokenLoad {
        source: w.source,
        percent: (w.fraction * 100.).round() as u64,
    }
}

fn rounded_speed(v: f64, imperial: bool) -> u64 {
    (v * if imperial { 0.621371192237334 } else { 1. }).round() as u64
}

fn spoken_temperatures(
    settings: &AnnouncementSettings,
    cells: Option<f64>,
    components: [Option<f64>; 3],
    units: UnitPreference,
) -> Option<SpokenTemperatures> {
    let degrees = |celsius: f64| {
        (match units {
            UnitPreference::Imperial => celsius * 1.8 + 32.,
            UnitPreference::Metric => celsius,
        })
        .round() as u64
    };
    // Bound spoken readings and compare in Celsius before rounding.
    let qualifies = |value: f64, threshold: u64| value > threshold as f64 && value <= 300.;
    let battery_cells = cells
        .filter(|v| qualifies(*v, settings.battery_temperature_threshold_c))
        .map(degrees);
    let mut hottest = None;
    for (source, value) in [
        TemperatureSource::Controller,
        TemperatureSource::Motor,
        TemperatureSource::BmsCircuitry,
    ]
    .into_iter()
    .zip(components)
    {
        if let Some(value) =
            value.filter(|v| qualifies(*v, settings.component_temperature_threshold_c))
            && hottest.is_none_or(|(_, previous)| value > previous)
        {
            hottest = Some((source, value));
        }
    }
    let component = hottest.map(|(source, value)| SpokenTemperature {
        source,
        degrees: degrees(value),
    });
    (battery_cells.is_some() || component.is_some()).then_some(SpokenTemperatures {
        battery_cells,
        component,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn temperature_gap_honours_a_longer_repeat_interval() {
        let state = State {
            last_temperature_at: Some(100),
            ..State::default()
        };
        assert!(!state.temperature_ready(90_099, 90));
        assert!(state.temperature_ready(90_100, 90));
    }

    #[test]
    fn temperature_groups_qualify_independently_and_round_after_selection() {
        let settings = AnnouncementSettings::default();
        assert!(
            spoken_temperatures(
                &settings,
                Some(45.),
                [Some(75.), None, Some(f64::INFINITY)],
                UnitPreference::Metric,
            )
            .is_none()
        );

        let cells = spoken_temperatures(
            &settings,
            Some(45.1),
            [Some(74.), None, None],
            UnitPreference::Metric,
        )
        .unwrap();
        assert_eq!(cells.battery_cells, Some(45));
        assert!(cells.component.is_none());

        let both = spoken_temperatures(
            &settings,
            Some(47.),
            [Some(86.), Some(87.), Some(88.)],
            UnitPreference::Imperial,
        )
        .unwrap();
        assert_eq!(both.battery_cells, Some(117));
        let component = both.component.unwrap();
        assert_eq!(component.source, TemperatureSource::BmsCircuitry);
        assert_eq!(component.degrees, 190);
    }
}
