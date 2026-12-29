//! Passive permission checks never start the location provider. Each capture
//! owns its subscriptions and a fresh queue, so late events have no recipient.
use float_view_backend_service::{
    os::{Fact, Permission},
    permissions::{Observation, Scope},
};
use std::{
    sync::mpsc::{self, Receiver},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows::{
    Devices::Geolocation::{
        Geocoordinate, GeolocationAccessStatus, Geolocator, PositionAccuracy,
        PositionChangedEventArgs, PositionSource, PositionStatus, StatusChangedEventArgs,
    },
    Foundation::TypedEventHandler,
    Security::Authorization::AppCapabilityAccess::{
        AppCapability, AppCapabilityAccessStatus as Status,
    },
    core::{Result, h},
};

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
enum Access {
    #[default]
    Ask,
    Granted,
    Denied,
    Disabled,
    Unavailable,
}

impl Access {
    fn probe(self) -> Self {
        match AppCapability::Create(h!("location")).and_then(|cap| cap.CheckAccess()) {
            Ok(Status::Allowed) => Self::Granted,
            Ok(Status::UserPromptRequired) => Self::Ask,
            Ok(Status::DeniedByUser) => Self::Denied,
            Ok(Status::DeniedBySystem) => Self::Disabled,
            // Older Windows builds may not implement the capability query.
            // Keep an explicit Geolocator grant until a provider reports loss.
            _ => self,
        }
    }
}

#[derive(Default)]
pub struct Location {
    access: Access,
    capture: Option<Capture>,
    retry: Option<Instant>,
}

impl Location {
    pub fn observe(&mut self) {
        if self.retry.is_some_and(|deadline| deadline > Instant::now()) {
            return;
        }
        self.retry = None;
        self.update(self.access.probe());
    }
    pub fn merge(&self, observation: &mut Observation) {
        observation.location.access = match self.access {
            Access::Ask => Permission::NotDetermined,
            Access::Granted => Permission::Granted,
            Access::Denied | Access::Disabled => Permission::Denied,
            Access::Unavailable => Permission::Unknown,
        };
        observation.location.requestable = self.access == Access::Ask;
        observation.location_services = Some(!matches!(
            self.access,
            Access::Disabled | Access::Unavailable
        ));
        // An unpackaged desktop process keeps its grant when its window closes.
        observation.background_location.access = Permission::NotRequired;
        observation.scope = if self.access == Access::Granted {
            Scope::Always
        } else {
            Scope::Unknown
        };
    }
    pub fn requested(&mut self, status: Option<GeolocationAccessStatus>) -> bool {
        let access = match status {
            Some(GeolocationAccessStatus::Allowed) => Access::Granted,
            Some(GeolocationAccessStatus::Denied) => Access::Denied,
            _ => return false,
        };
        self.update(access);
        true
    }
    fn update(&mut self, access: Access) {
        if access != Access::Granted {
            self.stop();
        }
        self.access = access;
    }
    fn unavailable(&mut self) {
        self.update(Access::Unavailable);
        self.retry = Some(Instant::now() + Duration::from_secs(30));
    }
    pub fn start(&mut self, id: u64, high: bool) {
        self.stop();
        if self.access == Access::Granted {
            match Capture::new(id, high) {
                Ok(capture) => self.capture = Some(capture),
                Err(e) if e.code() == windows::Win32::Foundation::E_ACCESSDENIED => {
                    self.update(Access::Denied)
                }
                Err(_) => self.unavailable(),
            }
        }
    }
    pub fn stop(&mut self) {
        self.capture = None;
    }
    pub fn drain(&mut self, facts: &mut Vec<Fact>) {
        let Some(capture) = &self.capture else { return };
        if let Ok(status) = capture.revoked.try_recv() {
            if status == PositionStatus::Disabled {
                self.update(Access::Denied)
            } else {
                self.unavailable()
            }
            return;
        }
        for fix in capture.fixes.try_iter().take(32) {
            fix.append(facts, capture.id, capture.high);
        }
    }
}

struct Capture {
    id: u64,
    high: bool,
    locator: Geolocator,
    position: i64,
    status: i64,
    fixes: Receiver<Fix>,
    revoked: Receiver<PositionStatus>,
}
impl Drop for Capture {
    fn drop(&mut self) {
        let _ = self.locator.RemovePositionChanged(self.position);
        let _ = self.locator.RemoveStatusChanged(self.status);
    }
}
impl Capture {
    fn new(id: u64, high: bool) -> Result<Self> {
        let locator = Geolocator::new()?;
        locator.SetDesiredAccuracy(if high {
            PositionAccuracy::High
        } else {
            PositionAccuracy::Default
        })?;
        locator.SetReportInterval(1000)?;
        let (tx, fixes) = mpsc::sync_channel(32);
        let (loss, revoked) = mpsc::sync_channel(1);
        let status = locator.StatusChanged(&TypedEventHandler::<
            Geolocator,
            StatusChangedEventArgs,
        >::new(move |_, args| {
            if let Ok(status @ (PositionStatus::Disabled | PositionStatus::NotAvailable)) =
                args.ok().and_then(StatusChangedEventArgs::Status)
            {
                let _ = loss.try_send(status);
            }
            Ok(())
        }))?;
        let position = locator
            .PositionChanged(
                &TypedEventHandler::<Geolocator, PositionChangedEventArgs>::new(move |_, args| {
                    if let Ok(fix) = args
                        .ok()
                        .and_then(|args| Fix::read(&args.Position()?.Coordinate()?))
                    {
                        let _ = tx.try_send(fix);
                    }
                    Ok(())
                }),
            )
            .inspect_err(|_| {
                let _ = locator.RemoveStatusChanged(status);
            })?;
        Ok(Self {
            id,
            high,
            locator,
            position,
            status,
            fixes,
            revoked,
        })
    }
}

struct Fix {
    source: PositionSource,
    ticks: i64,
    latitude: f64,
    longitude: f64,
    accuracy: Option<f64>,
    altitude: Option<f64>,
    speed: Option<f64>,
}
impl Fix {
    fn read(point: &Geocoordinate) -> Result<Self> {
        Ok(Self {
            source: point.PositionSource()?,
            ticks: point.Timestamp()?.UniversalTime,
            latitude: point.Latitude()?,
            longitude: point.Longitude()?,
            accuracy: point.Accuracy().ok(),
            altitude: point.Altitude().and_then(|value| value.Value()).ok(),
            speed: point.Speed().and_then(|value| value.Value()).ok(),
        })
    }

    fn append(self, facts: &mut Vec<Fact>, capture_id: u64, high: bool) {
        // A manually pinned Windows default can generate periodic, freshly
        // timestamped events even when no sensor is available.
        if self.source == PositionSource::Default {
            return;
        }
        // WinRT DateTime uses 100 ns intervals since 1601-01-01 UTC.
        let observed_at_ms = self.ticks / 10_000 - 11_644_473_600_000;
        if observed_at_ms <= 0
            || !(-90.0..=90.0).contains(&self.latitude)
            || !(-180.0..=180.0).contains(&self.longitude)
        {
            return;
        }
        if high {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            facts.push(Fact::LocationSpeed {
                capture_id,
                speed_mps: self.speed.filter(|s| s.is_finite() && *s >= 0.0),
                // Horizontal uncertainty is not the uncertainty of the speed.
                accuracy_mps: None,
                age_ms: now.saturating_sub(observed_at_ms as u64),
            });
        }
        facts.push(Fact::Location {
            capture_id,
            latitude: self.latitude,
            longitude: self.longitude,
            accuracy_m: self.accuracy.filter(|a| a.is_finite() && *a >= 0.0),
            altitude_m: self.altitude.filter(|a| a.is_finite()),
            observed_at_ms,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use float_view_backend_service::{
        os::LocationAuthorization,
        permissions::{Action, Id, Platform},
    };

    #[test]
    fn prompt_and_settings_recovery_are_independent_of_bluetooth() {
        let mut location = Location::default();
        let mut observation = Observation::unknown(Platform::Windows);
        let row = |o: &Observation| {
            o.rows(None)
                .into_iter()
                .find(|r| r.permission == Id::Location)
                .unwrap()
        };
        location.merge(&mut observation);
        assert_eq!(row(&observation).action, Some(Action::RequestPermission));
        assert!(location.requested(Some(GeolocationAccessStatus::Denied)));
        location.merge(&mut observation);
        assert_eq!(row(&observation).action, Some(Action::OpenSettings));
        assert!(location.requested(Some(GeolocationAccessStatus::Allowed)));
        location.merge(&mut observation);
        assert_eq!(
            observation.location_capability(),
            (LocationAuthorization::Authorized, true)
        );
        location.update(Access::Disabled);
        location.merge(&mut observation);
        assert_eq!(
            observation.location_capability(),
            (LocationAuthorization::Unavailable, false)
        );
        assert_eq!(observation.bluetooth_scan.access, Permission::Unknown);
    }

    #[test]
    fn fixes_use_provider_time_and_reject_invalid_coordinates() {
        let fix = || Fix {
            source: PositionSource::Satellite,
            ticks: 133_444_736_001_234_567,
            latitude: 1.0,
            longitude: 2.0,
            accuracy: Some(4.0),
            altitude: Some(-8.0),
            speed: Some(3.0),
        };
        let mut facts = Vec::new();
        Fix {
            source: PositionSource::Default,
            ..fix()
        }
        .append(&mut facts, 3, true);
        Fix {
            latitude: f64::NAN,
            ..fix()
        }
        .append(&mut facts, 3, true);
        assert!(facts.is_empty());
        fix().append(&mut facts, 4, true);
        assert!(matches!(
            facts.as_slice(),
            [
                Fact::LocationSpeed {
                    capture_id: 4,
                    speed_mps: Some(3.0),
                    accuracy_mps: None,
                    ..
                },
                Fact::Location {
                    capture_id: 4,
                    observed_at_ms: 1_700_000_000_123,
                    accuracy_m: Some(4.0),
                    altitude_m: Some(-8.0),
                    ..
                }
            ]
        ));
    }
}
