//! XDG Location v1. A private bus connection scopes even very early signals
//! and ensures the portal releases the session if explicit Close fails.
use super::{Access, Fix, Job};
use dbus::{
    Error, Message, MessageType, Path,
    arg::{PropMap, Variant, prop_cast},
    blocking::Connection,
};
use std::time::{Duration, Instant};

const DESKTOP: &str = "org.freedesktop.portal.Desktop";
const ROOT: &str = "/org/freedesktop/portal/desktop";
const LOCATION: &str = "org.freedesktop.portal.Location";
const SESSION: &str = "org.freedesktop.portal.Session";
const REQUEST: &str = "org.freedesktop.portal.Request";
const DBUS: &str = "org.freedesktop.DBus";
const BUS_PATH: &str = "/org/freedesktop/DBus";
const GEOCLUE: &str = "org.freedesktop.GeoClue2";
const TIMEOUT: Duration = Duration::from_millis(1200);
type Object = Path<'static>;

fn failure(error: Error) -> Access {
    match error.name() {
        Some("org.freedesktop.portal.Error.NotAllowed") => Access::Disabled,
        Some("org.freedesktop.DBus.Error.AccessDenied") => Access::Denied,
        _ => Access::Unavailable,
    }
}

pub(super) fn probe(capturing: bool) -> Result<(), Access> {
    // A portal interface can exist even when its system provider is absent.
    let system = Connection::new_system().map_err(failure)?;
    let bus = system.with_proxy(DBUS, BUS_PATH, TIMEOUT);
    let (active,): (bool,) = bus
        .method_call(DBUS, "NameHasOwner", (GEOCLUE,))
        .map_err(failure)?;
    if !active && capturing {
        return Err(Access::Unavailable);
    }
    if !active {
        let (names,): (Vec<String>,) = bus
            .method_call(DBUS, "ListActivatableNames", ())
            .map_err(failure)?;
        if !names.iter().any(|name| name == GEOCLUE) {
            return Err(Access::Unavailable);
        }
    }
    // CreateSession checks the desktop privacy switch. Only Start can
    // prompt or start a provider. The inactive session closes on drop.
    Session::create(false).map(drop)
}

struct Session {
    bus: Connection,
    owner: String,
    path: Object,
    request: Option<Object>,
}

impl Drop for Session {
    fn drop(&mut self) {
        let close = |path: &Object, interface: &str| {
            let proxy = self
                .bus
                .with_proxy(self.owner.as_str(), path, Duration::from_millis(300));
            let _ = proxy.method_call::<(), _, _, _>(interface, "Close", ());
        };
        if let Some(request) = &self.request {
            close(request, REQUEST);
        }
        close(&self.path, SESSION);
    }
}

impl Session {
    fn create(high_accuracy: bool) -> Result<Self, Access> {
        let bus = Connection::new_session().map_err(failure)?;
        let mut options = PropMap::new();
        options.insert(
            "session_handle_token".into(),
            Variant(Box::new("floatview".to_owned())),
        );
        // Portal accuracy levels differ from the GeoClue enumeration.
        options.insert(
            "accuracy".into(),
            Variant(Box::new(if high_accuracy { 5u32 } else { 4u32 })),
        );
        let (path,): (Object,) = bus
            .with_proxy(DESKTOP, ROOT, TIMEOUT)
            .method_call(LOCATION, "CreateSession", (options,))
            .map_err(failure)?;
        let (owner,): (String,) = bus
            .with_proxy(DBUS, BUS_PATH, TIMEOUT)
            .method_call(DBUS, "GetNameOwner", (DESKTOP,))
            .map_err(failure)?;
        Ok(Self {
            bus,
            owner,
            path,
            request: None,
        })
    }

    fn start(&mut self) -> Result<(), Access> {
        self.bus.add_match_no_cb(&format!(
            "type='signal',sender='{DBUS}',interface='{DBUS}',member='NameOwnerChanged',arg0='{DESKTOP}'"
        )).map_err(failure)?;
        for interface in [LOCATION, SESSION, REQUEST] {
            self.bus
                .add_match_no_cb(&format!(
                    "type='signal',sender='{}',interface='{interface}'",
                    self.owner
                ))
                .map_err(failure)?;
        }
        let mut options = PropMap::new();
        options.insert("handle_token".into(), Variant(Box::new("start".to_owned())));
        let (request,): (Object,) = self
            .bus
            .with_proxy(self.owner.as_str(), ROOT, TIMEOUT)
            .method_call(LOCATION, "Start", (&self.path, "", options))
            .map_err(failure)?;
        self.request = Some(request);
        Ok(())
    }
}

fn signal(
    msg: &Message,
    owner: &str,
    path: &Object,
    request: &mut Option<Object>,
) -> Result<Option<Fix>, Access> {
    if msg.msg_type() != MessageType::Signal {
        return Ok(None);
    }
    if msg.sender().as_deref() == Some(DBUS) && msg.member().as_deref() == Some("NameOwnerChanged")
    {
        return Err(Access::Unavailable);
    }
    if msg.sender().as_deref() != Some(owner) {
        return Ok(None);
    }
    match (msg.interface().as_deref(), msg.member().as_deref()) {
        (Some(REQUEST), Some("Response"))
            if request.is_some() && msg.path().as_ref() == request.as_ref() =>
        {
            *request = None;
            match msg.read1::<u32>() {
                Ok(0) => Ok(None),
                Ok(1) => Err(Access::Denied),
                _ => Err(Access::Unavailable),
            }
        }
        (Some(SESSION), Some("Closed")) if msg.path().as_ref() == Some(path) => {
            Err(Access::Unavailable)
        }
        (Some(LOCATION), Some("LocationUpdated")) if msg.path().as_deref() == Some(ROOT) => {
            let Ok((session, fields)) = msg.read2::<Object, PropMap>() else {
                return Ok(None);
            };
            Ok(if &session == path { fix(&fields) } else { None })
        }
        _ => Ok(None),
    }
}

pub(super) fn run(job: Job, current: impl Fn() -> bool, mut emit: impl FnMut(Fix)) -> Access {
    let deadline = Instant::now() + Duration::from_secs(24);
    let high_accuracy = matches!(
        job,
        Job::Capture {
            high_accuracy: true,
            ..
        }
    );
    let mut session = match Session::create(high_accuracy) {
        Ok(session) => session,
        Err(status) => return status,
    };
    if !current() {
        return Access::Unavailable;
    }
    if let Err(status) = session.start() {
        return status;
    }
    let mut early = None;
    let mut filter = Filter::default();
    let mut checked = Instant::now();
    while current() {
        if session.request.is_some() && Instant::now() >= deadline {
            return Access::Unavailable;
        }
        // A backend can disappear without the desktop portal itself exiting.
        // Check the privacy switch as well, even on a stationary ride.
        if session.request.is_none() && checked.elapsed() >= Duration::from_secs(10) {
            if let Err(status) = probe(true) {
                return status;
            }
            checked = Instant::now();
        }
        let msg = match session
            .bus
            .channel()
            .blocking_pop_message(Duration::from_millis(100))
        {
            Ok(Some(msg)) => msg,
            Ok(None) => continue,
            Err(_) => return Access::Unavailable,
        };
        let sample = match signal(&msg, &session.owner, &session.path, &mut session.request) {
            Ok(sample) => sample,
            Err(status) => return status,
        };
        if session.request.is_some() {
            if sample.is_some() && matches!(job, Job::Capture { .. }) {
                early = sample;
            }
            continue;
        }
        if matches!(job, Job::Request(_)) {
            return Access::Granted;
        }
        if let Some(fix) = sample.or_else(|| early.take())
            && filter.accept(&fix, high_accuracy)
        {
            emit(fix);
        }
    }
    Access::Unavailable
}

// GeoClue can suppress the first stationary fix on a new session when a
// distance threshold is set. Apply the ride filter after receiving that fix.
#[derive(Default)]
struct Filter {
    time: i64,
    position: Option<(f64, f64)>,
}

impl Filter {
    fn accept(&mut self, fix: &Fix, high_accuracy: bool) -> bool {
        if fix.at_ms <= self.time {
            return false;
        }
        self.time = fix.at_ms;
        if !high_accuracy && let Some((lat, lon)) = self.position {
            let half_lat = (fix.latitude - lat).to_radians() / 2.;
            let half_lon = (fix.longitude - lon).to_radians() / 2.;
            let haversine = half_lat.sin().powi(2)
                + lat.to_radians().cos() * fix.latitude.to_radians().cos() * half_lon.sin().powi(2);
            const RADIUS_M: f64 = 6_371_000.;
            if haversine < (5.0 / (2. * RADIUS_M)).sin().powi(2) {
                return false;
            }
        }
        self.position = Some((fix.latitude, fix.longitude));
        true
    }
}

fn fix(fields: &PropMap) -> Option<Fix> {
    let number = |key| {
        prop_cast::<f64>(fields, key)
            .copied()
            .filter(|v| v.is_finite())
    };
    let latitude = number("Latitude")?;
    let longitude = number("Longitude")?;
    let timestamp = &fields.get("Timestamp")?.0;
    if latitude.abs() > 90. || longitude.abs() > 180. || timestamp.signature().as_bytes() != b"(tt)"
    {
        return None;
    }
    let mut parts = timestamp.as_iter()?;
    let seconds = parts.next()?.as_u64()?;
    let micros = parts.next()?.as_u64()?;
    if micros >= 1_000_000 || seconds > 253_402_300_799 {
        return None;
    }
    Some(Fix {
        at_ms: (seconds * 1000 + micros / 1000) as i64,
        latitude,
        longitude,
        accuracy: number("Accuracy").filter(|v| *v >= 0.),
        altitude: number("Altitude").filter(|v| *v != f64::MIN),
        speed: number("Speed").filter(|v| *v >= 0.),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use dbus::arg::RefArg;

    fn value(v: impl RefArg + 'static) -> Variant<Box<dyn RefArg>> {
        Variant(Box::new(v))
    }

    fn sample() -> PropMap {
        PropMap::from([
            ("Latitude".into(), value(42.25)),
            ("Longitude".into(), value(-131.5)),
            ("Timestamp".into(), value((1_700_000_000u64, 432_765u64))),
            ("Accuracy".into(), value(96.)),
            ("Altitude".into(), value(-2.5)),
            ("Speed".into(), value(3.0)),
        ])
    }

    #[test]
    fn only_current_portal_and_session_can_resolve_or_close() {
        let owner = ":1.41";
        let session = Path::from("/current");
        let mut request = Some(Path::from("/request"));
        let mut denied = Message::new_signal("/request", REQUEST, "Response")
            .unwrap()
            .append2(1u32, PropMap::new());
        denied.set_sender(Some(":1.42".into()));
        assert!(
            signal(&denied, owner, &session, &mut request)
                .unwrap()
                .is_none()
        );
        assert!(request.is_some());
        denied.set_sender(Some(owner.into()));
        assert!(matches!(
            signal(&denied, owner, &session, &mut request),
            Err(Access::Denied)
        ));
        assert!(request.is_none());

        let mut old = Message::new_signal(ROOT, LOCATION, "LocationUpdated")
            .unwrap()
            .append2(Path::from("/previous"), sample());
        old.set_sender(Some(owner.into()));
        assert!(
            signal(&old, owner, &session, &mut request)
                .unwrap()
                .is_none()
        );
        let mut closed = Message::new_signal("/current", SESSION, "Closed").unwrap();
        closed.set_sender(Some(owner.into()));
        assert!(matches!(
            signal(&closed, owner, &session, &mut request),
            Err(Access::Unavailable)
        ));
    }

    #[test]
    fn wire_fix_preserves_valid_fields_and_converts_microseconds() {
        let msg = Message::new_signal(ROOT, LOCATION, "LocationUpdated")
            .unwrap()
            .append2(Path::from("/session"), sample());
        let (_, values) = msg.read2::<Object, PropMap>().unwrap();
        let result = fix(&values).unwrap();
        assert_eq!(result.at_ms, 1_700_000_000_432);
        assert_eq!((result.latitude, result.longitude), (42.25, -131.5));
        assert_eq!(result.altitude, Some(-2.5));
        assert_eq!(result.accuracy, Some(96.));
        assert_eq!(result.speed, Some(3.));
    }

    #[test]
    fn first_point_and_movement_are_scoped_to_a_capture() {
        let mut filter = Filter::default();
        let mut point = fix(&sample()).unwrap();
        assert!(filter.accept(&point, false));
        point.latitude += 0.00001;
        point.at_ms += 10;
        assert!(!filter.accept(&point, false));
        point.latitude += 0.00005;
        assert!(!filter.accept(&point, false));
        point.at_ms += 10;
        assert!(filter.accept(&point, false));
        point.at_ms -= 5;
        assert!(!filter.accept(&point, true));
        point.at_ms += 10;
        assert!(filter.accept(&point, true));
        assert!(Filter::default().accept(&point, false));
    }

    #[test]
    fn invalid_coordinates_and_timestamps_are_rejected() {
        for (key, v) in [
            ("Latitude", value(91.)),
            ("Longitude", value(-181.)),
            ("Latitude", value(f64::NAN)),
            ("Longitude", value("0".to_owned())),
            ("Timestamp", value((1u64, 1_000_000u64))),
            ("Timestamp", value((u64::MAX, 0u64))),
            ("Timestamp", value((1u32, 0u32))),
        ] {
            let mut fields = sample();
            fields.insert(key.into(), v);
            assert!(fix(&fields).is_none());
        }
        assert!(fix(&PropMap::new()).is_none());
    }

    #[test]
    fn geoclue_sentinels_and_missing_optional_fields_do_not_drop_positions() {
        let mut fields = sample();
        for alt in [f64::MIN, f64::NAN] {
            fields.insert("Altitude".into(), value(alt));
            fields.insert("Speed".into(), value(-1.));
            fields.remove("Accuracy");
            let result = fix(&fields).unwrap();
            assert!(
                result.altitude.is_none() && result.accuracy.is_none() && result.speed.is_none()
            );
        }
    }
}
