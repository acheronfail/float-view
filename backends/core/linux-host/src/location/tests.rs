use super::*;
use float_view_backend_service::{
    os::LocationAuthorization,
    permissions::{Action, Guidance, Id, Status},
};
use std::time::Instant;

fn isolated() -> Location {
    Location {
        worker: Arc::new(Worker::default()),
        thread: None,
        access: Access::Unavailable,
        permissions: Observation::unknown(Platform::Linux),
    }
}

fn fix() -> Fix {
    Fix {
        at_ms: 1_700_000_000_200,
        latitude: 12.,
        longitude: -22.,
        accuracy: Some(3.),
        altitude: None,
        speed: Some(4.),
    }
}

#[test]
fn desktop_switch_and_denial_leave_bluetooth_independent() {
    let mut host = isolated();
    let mut radio = Observation::unknown(Platform::Linux);
    radio.bluetooth_scan.access = Permission::NotRequired;
    radio.bluetooth_connect.access = Permission::NotRequired;
    host.merge(&mut radio);
    host.worker.state.lock().unwrap().access = Access::Disabled;
    host.drain();
    let row = host
        .permissions
        .rows(None)
        .into_iter()
        .find(|r| r.permission == Id::Location)
        .unwrap();
    assert_eq!(row.status, Status::Unavailable);
    assert_eq!(row.guidance, Guidance::ServicesDisabled);
    assert_eq!(row.action, None);
    assert!(host.permissions.scan_location_ready());

    for (id, access) in [(1, Access::Denied), (2, Access::Granted)] {
        host.request(id);
        host.stop();
        host.worker
            .state
            .lock()
            .unwrap()
            .finish(Job::Request(id), access);
        let events = host.drain();
        assert!(
            matches!(events.as_slice(), [Fact::Permissions { .. }, Fact::UiCompleted {id: completed, success:true}] if *completed==id)
        );
        host.merge(&mut radio);
        assert_eq!(radio.bluetooth_scan.access, Permission::NotRequired);
        if access == Access::Denied {
            assert_eq!(radio.location_capability().0, LocationAuthorization::Denied);
            assert_eq!(
                radio
                    .rows(None)
                    .iter()
                    .find(|r| r.permission == Id::Location)
                    .unwrap()
                    .action,
                Some(Action::RequestPermission)
            );
        } else {
            assert_eq!(
                radio.location_capability(),
                (LocationAuthorization::Authorized, true)
            );
        }
    }
}

#[test]
fn stream_replacement_stop_and_queue_capacity() {
    let mut host = isolated();
    host.start(17, false);
    let old = host.worker.state.lock().unwrap().job;
    host.worker.state.lock().unwrap().accept(old, fix());
    host.start(18, true);
    let current = host.worker.state.lock().unwrap().job;
    {
        let mut state = host.worker.state.lock().unwrap();
        state.finish(old, Access::Denied);
        state.accept(old, fix());
        state.accept(current, fix());
    }
    assert!(matches!(
        host.drain().as_slice(),
        [
            Fact::LocationSpeed {
                capture_id: 18,
                speed_mps: Some(4.),
                accuracy_mps: None,
                ..
            },
            Fact::Location { capture_id: 18, .. }
        ]
    ));
    host.stop();
    host.worker.state.lock().unwrap().accept(current, fix());
    assert!(host.drain().is_empty());
    host.start(19, false);
    let job = host.worker.state.lock().unwrap().job;
    for _ in 0..50 {
        host.worker.state.lock().unwrap().accept(job, fix());
    }
    let events = host.drain();
    assert_eq!(events.len(), 32);
    assert!(
        events
            .iter()
            .all(|e| matches!(e, Fact::Location { capture_id: 19, .. }))
    );
}

#[test]
#[ignore = "explicitly authorized live desktop location check only"]
fn live_portal() {
    if std::env::var("FLOAT_VIEW_TEST_LOCATION").as_deref() != Ok("1") {
        eprintln!("No request. Set FLOAT_VIEW_TEST_LOCATION=1 to test location.");
        return;
    }
    let mut location = Location::default();
    let wait = |location: &mut Location, seconds, done: fn(&[Fact]) -> bool| {
        let deadline = Instant::now() + Duration::from_secs(seconds);
        loop {
            let events = location.drain();
            if done(&events) {
                break;
            }
            assert!(
                Instant::now() < deadline,
                "location timeout, access = {:?}",
                location.access
            );
            thread::sleep(Duration::from_millis(25));
        }
    };
    wait(&mut location, 8, |events| !events.is_empty());
    assert_eq!(location.access, Access::Ask);
    location.request(1);
    wait(&mut location, 30, |events| {
        assert!(!events.iter().any(|f| matches!(f, Fact::Location { .. })));
        events
            .iter()
            .any(|f| matches!(f, Fact::UiCompleted { id: 1, .. }))
    });
    assert_eq!(location.access, Access::Granted);
    location.start(2, false);
    wait(&mut location, 40, |events| {
        assert!(!events.iter().any(|f| matches!(f, Fact::Permissions { observation } if observation.location.access != Permission::Granted)), "provider lost during capture");
        events
            .iter()
            .any(|f| matches!(f, Fact::Location { capture_id: 2, .. }))
    });
    location.stop();
    thread::sleep(Duration::from_millis(400));
    assert!(
        !location
            .drain()
            .iter()
            .any(|f| matches!(f, Fact::Location { .. }))
    );
}
