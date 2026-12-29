//! Keep the machine awake for recording without inhibiting display idle or lock.
use dbus::{
    Error, Path,
    arg::{OwnedFd, PropMap, Variant},
    blocking::Connection,
};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::{SyncSender, sync_channel},
    },
    thread::{self, JoinHandle},
    time::Duration,
};

const TIMEOUT: Duration = Duration::from_millis(1200);
const PORTAL: &str = "org.freedesktop.portal.Desktop";
const REASON: &str = "Recording a Float View ride";
const SUSPEND: u32 = 4;

pub(super) struct Power {
    desired: Arc<AtomicBool>,
    wake: Option<SyncSender<()>>,
    worker: Option<JoinHandle<()>>,
}

impl Power {
    pub(super) fn new() -> Self {
        Self::start(acquire)
    }

    fn start<T: 'static>(mut request: impl FnMut() -> Option<T> + Send + 'static) -> Self {
        // At most one call and one coalesced transition, including slow portal replies.
        let (wake, rx) = sync_channel(1);
        let desired = Arc::new(AtomicBool::new(false));
        let active = desired.clone();
        let worker = thread::Builder::new()
            .name("linux-suspend".into())
            .spawn(move || {
                let mut lease = None;
                while rx.recv().is_ok() {
                    if !active.load(Ordering::Acquire) {
                        lease = None;
                    } else if lease.is_none() {
                        lease = request();
                    }
                }
            })
            .ok();
        Self {
            desired,
            wake: Some(wake),
            worker,
        }
    }

    pub(super) fn recording(&self, active: bool) {
        if self.desired.swap(active, Ordering::AcqRel) != active
            && let Some(tx) = &self.wake
        {
            let _ = tx.try_send(());
        }
    }
}

impl Drop for Power {
    fn drop(&mut self) {
        self.desired.store(false, Ordering::Release);
        self.wake.take();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

enum Lease {
    Portal {
        bus: Connection,
        handle: Path<'static>,
    },
    Logind {
        _fd: OwnedFd,
    },
}

impl Drop for Lease {
    fn drop(&mut self) {
        if let Self::Portal { bus, handle } = self {
            // The private connection also releases the request if Close fails.
            let proxy = bus.with_proxy(PORTAL, &*handle, Duration::from_millis(300));
            let _ = proxy.method_call::<(), _, _, _>("org.freedesktop.portal.Request", "Close", ());
        }
    }
}

fn portal() -> Result<Lease, Error> {
    let bus = Connection::new_session()?;
    let mut options = PropMap::new();
    options.insert("reason".into(), Variant(Box::new(REASON.to_owned())));
    let (handle,): (Path<'static>,) = bus
        .with_proxy(PORTAL, "/org/freedesktop/portal/desktop", TIMEOUT)
        .method_call(
            "org.freedesktop.portal.Inhibit",
            "Inhibit",
            ("", SUSPEND, options),
        )?;
    Ok(Lease::Portal { bus, handle })
}

fn missing(name: Option<&str>) -> bool {
    matches!(
        name,
        Some(
            "org.freedesktop.DBus.Error.ServiceUnknown"
                | "org.freedesktop.DBus.Error.NameHasNoOwner"
                | "org.freedesktop.DBus.Error.UnknownInterface"
                | "org.freedesktop.DBus.Error.UnknownMethod"
                | "org.freedesktop.DBus.Error.UnknownObject"
                | "org.freedesktop.portal.Error.NotSupported"
        )
    )
}

fn acquire() -> Option<Lease> {
    match portal() {
        Ok(lease) => Some(lease),
        Err(error) if missing(error.name()) => {
            let bus = Connection::new_system().ok()?;
            let (fd,): (OwnedFd,) = bus
                .with_proxy("org.freedesktop.login1", "/org/freedesktop/login1", TIMEOUT)
                .method_call(
                    "org.freedesktop.login1.Manager",
                    "Inhibit",
                    ("sleep", "Float View", REASON, "block"),
                )
                .ok()?;
            Some(Lease::Logind { _fd: fd })
        }
        Err(_) => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{Sender, channel};

    struct Mock(Sender<&'static str>);
    impl Drop for Mock {
        fn drop(&mut self) {
            self.0.send("released").unwrap();
        }
    }

    #[test]
    fn stop_during_request_and_quit_release_lease() {
        let (events, rx) = channel();
        let (reply, wait) = channel();
        let power = Power::start(move || {
            events.send("request").unwrap();
            wait.recv_timeout(TIMEOUT).unwrap();
            Some(Mock(events.clone()))
        });
        power.recording(true);
        assert_eq!(rx.recv_timeout(TIMEOUT).unwrap(), "request");
        power.recording(true);
        power.recording(false);
        reply.send(()).unwrap();
        assert_eq!(rx.recv_timeout(TIMEOUT).unwrap(), "released");
        power.recording(true);
        assert_eq!(rx.recv_timeout(TIMEOUT).unwrap(), "request");
        reply.send(()).unwrap();
        drop(power);
        assert_eq!(rx.recv_timeout(TIMEOUT).unwrap(), "released");
    }

    #[test]
    fn never_fall_back_on_denial_or_ambiguous_error() {
        assert!(missing(Some("org.freedesktop.DBus.Error.UnknownMethod")));
        assert!(!missing(Some("org.freedesktop.portal.Error.NotAllowed")));
        assert!(!missing(Some("org.freedesktop.DBus.Error.AccessDenied")));
        assert!(!missing(None));
    }
}
