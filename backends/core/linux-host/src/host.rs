use crate::{bluez::Bluez, location::Location, speech::Dispatcher};
use float_view_backend_service::{
    Process,
    os::{Effect, Envelope, Fact},
    permissions::{Action, Id},
};
use float_view_loopback_server::backend::Backend;
#[cfg(not(feature = "desktop"))]
use float_view_loopback_server::{protocol::Platform, server::Server};
use std::{
    collections::BTreeMap,
    env, fs,
    os::unix::fs::DirBuilderExt,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn data_root() -> Result<PathBuf> {
    let absolute = |key| {
        env::var_os(key)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
    };
    let parent = absolute("XDG_DATA_HOME")
        .or_else(|| absolute("HOME").map(|p| p.join(".local/share")))
        .ok_or("Set XDG_DATA_HOME or HOME to an absolute path")?
        .join("float-view");
    fs::DirBuilder::new()
        .mode(0o700)
        .recursive(true)
        .create(&parent)?;
    Ok(parent.join("Sessions"))
}

// Release packages carry exactly the shared, self-contained frontend prepared by CI.
#[cfg(not(debug_assertions))]
fn frontend() -> Result<Vec<u8>> {
    Ok(include_bytes!("../../../../frontend/build/index.html").to_vec())
}

// Keep ordinary cargo check/test independent of generated files and let developers
// replace the frontend without recompiling the host.
#[cfg(debug_assertions)]
fn frontend() -> Result<Vec<u8>> {
    use std::io::Read;
    let mut html = Vec::new();
    fs::File::open(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../frontend/build/index.html"
    ))
    .map_err(|_| "Build the frontend with npm --prefix frontend run build")?
    .take(8 * 1024 * 1024 + 1)
    .read_to_end(&mut html)?;
    Ok(html)
}

pub fn run() -> Result<()> {
    #[cfg(feature = "desktop")]
    let Some(application) = crate::desktop::application()? else {
        return Ok(());
    };
    let html = frontend()?;
    let stop = Arc::new(AtomicBool::new(false));
    let signal = stop.clone();
    ctrlc::set_handler(move || signal.store(true, Ordering::Release))?;
    let root = data_root()?;
    let process = Process::open(&root).map_err(|e| {
        format!("Cannot open Float View data ({e}). Check storage and whether another instance is running.")
    })?;
    let mut host = Host {
        process: &process,
        start: Instant::now(),
        sequence: 0,
        timers: BTreeMap::new(),
        speech: Dispatcher::new(),
        bluez: Bluez::default(),
        location: Location::default(),
        #[cfg(feature = "desktop")]
        ui: Default::default(),
        #[cfg(feature = "desktop")]
        notifications: Default::default(),
    };
    host.observe(&root)?;
    host.send(Fact::Foreground { foreground: true })?;
    let backend = Backend::with_service(process.service.clone());
    #[cfg(not(feature = "desktop"))]
    let result = {
        let server = Server::with_backend(Platform::Web, &html, Arc::new(backend))
            .map_err(|e| format!("Cannot initialize server: {e:?}"))?;
        let port = server
            .start(0)
            .map_err(|e| format!("Cannot start server: {e:?}"))?;
        println!("http://127.0.0.1:{port}");
        let result = host.drive(&stop, &root);
        server.stop().map_err(|_| "Listener shutdown failed")?;
        result
    };
    #[cfg(feature = "desktop")]
    let result = std::thread::scope(|scope| -> Result<()> {
        let ui = host.ui.clone();
        let (running, done) = std::sync::mpsc::channel::<()>();
        let worker = scope.spawn(|| {
            let _running = running;
            host.drive(&stop, &root).map_err(|e| e.to_string())
        });
        let result = ui.run(application, html, Arc::new(backend), move || {
            done.try_recv()
                .is_err_and(|e| e == std::sync::mpsc::TryRecvError::Disconnected)
        });
        stop.store(true, Ordering::Release);
        worker.join().map_err(|_| "Linux host worker stopped")??;
        Ok(result?)
    });
    drop(host);
    let shutdown = process.shutdown();
    result?;
    shutdown.map_err(|_| "Service shutdown failed")?;
    Ok(())
}

struct Host<'a> {
    process: &'a Process,
    start: Instant,
    sequence: u64,
    timers: BTreeMap<u64, (Instant, bool)>,
    speech: Dispatcher,
    bluez: Bluez,
    location: Location,
    #[cfg(feature = "desktop")]
    ui: crate::desktop::Ui,
    #[cfg(feature = "desktop")]
    notifications: crate::notifications::Notifications,
}

impl Host<'_> {
    fn send(&mut self, mut fact: Fact) -> Result<()> {
        if matches!(fact, Fact::Foreground { foreground: true }) {
            self.speech.refresh();
        }
        if let Fact::Permissions { observation } = &mut fact {
            self.location.merge(observation);
        }
        let mut service = self
            .process
            .service
            .lock()
            .map_err(|_| "Service lock failed")?;
        self.sequence += 1;
        let lifetime = service.lifetime();
        service
            .apply_os(Envelope {
                lifetime,
                sequence: self.sequence,
                monotonic_ms: self.start.elapsed().as_millis() as u64,
                epoch_ms: SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as i64,
                fact,
            })
            .map_err(|e| format!("OS observation failed: {e:?}").into())
    }

    fn observe(&mut self, root: &Path) -> Result<()> {
        let available_bytes =
            rustix::fs::statvfs(root).map_or(0, |s| s.f_bavail.saturating_mul(s.f_frsize));
        self.send(Fact::Storage { available_bytes })?;
        for fact in self.bluez.observe() {
            self.send(fact)?;
        }
        Ok(())
    }

    fn drive(&mut self, stop: &AtomicBool, root: &Path) -> Result<()> {
        let mut observed = Instant::now();
        let mut tick = Instant::now();
        while !stop.load(Ordering::Acquire) {
            for fact in self.speech.drain() {
                self.send(fact)?;
            }
            for fact in self.location.drain() {
                self.send(fact)?;
            }
            #[cfg(feature = "desktop")]
            for fact in self.ui.drain() {
                self.send(fact)?;
            }
            if observed.elapsed() >= Duration::from_secs(2) {
                self.observe(root)?;
                observed = Instant::now();
            }
            if tick.elapsed() >= Duration::from_millis(50) {
                self.send(Fact::Clock {})?;
                tick = Instant::now();
            }
            let effects = self
                .process
                .service
                .lock()
                .map_err(|_| "Service lock failed")?
                .drain_os()
                .effects;
            let busy = !effects.is_empty();
            for effect in effects {
                match effect {
                    Effect::ArmTimer {
                        id,
                        delay_ms,
                        connection,
                    } => {
                        if self.timers.len() >= 2048 {
                            return Err("Timer capacity exceeded".into());
                        }
                        self.timers.insert(
                            id,
                            (Instant::now() + Duration::from_millis(delay_ms), connection),
                        );
                    }
                    Effect::CancelTimer { id } => {
                        self.timers.remove(&id);
                    }
                    Effect::CancelConnectionTimers => {
                        self.timers.retain(|_, (_, connection)| !*connection)
                    }
                    Effect::StartLocation {
                        capture_id,
                        high_accuracy,
                    } => self.location.start(capture_id, high_accuracy),
                    Effect::StopLocation => self.location.stop(),
                    Effect::RecoverPermission {
                        id,
                        permission: Id::Location,
                        action: Action::RequestPermission,
                    } => self.location.request(id),
                    Effect::RecoverPermission { id, .. } => {
                        self.send(Fact::UiCompleted { id, success: false })?
                    }
                    #[cfg(feature = "desktop")]
                    Effect::PresentFile {
                        id,
                        path,
                        file_name,
                    } => {
                        let accepted = self.ui.present(id, path, file_name);
                        self.send(Fact::PresentationStarted { id, accepted })?;
                    }
                    #[cfg(not(feature = "desktop"))]
                    Effect::PresentFile { id, .. } => self.send(Fact::PresentationStarted {
                        id,
                        accepted: false,
                    })?,
                    Effect::Speak { speech } => {
                        if let Some(fact) = self.speech.speak(speech, self.start) {
                            self.send(fact)?;
                        }
                    }
                    Effect::CancelSpeech { id } => self.speech.cancel(id),
                    Effect::OpenVoiceSettings { id, .. } => {
                        self.send(Fact::VoiceSettingsOpened { id, success: false })?
                    }
                    Effect::RefreshSpeech => self.speech.refresh(),
                    #[cfg(feature = "desktop")]
                    Effect::HostState {
                        theme_preference,
                        connected,
                        recording,
                        ..
                    } => self.ui.status(theme_preference, connected, recording),
                    #[cfg(feature = "desktop")]
                    Effect::RideAnnouncement { body } => self.notifications.ride(body),
                    #[cfg(feature = "desktop")]
                    Effect::BatteryWarning { body } => self.notifications.battery(body),
                    #[cfg(feature = "desktop")]
                    Effect::TemperatureWarning { body } => self.notifications.temperature(body),
                    #[cfg(not(feature = "desktop"))]
                    Effect::HostState { .. }
                    | Effect::BatteryWarning { .. }
                    | Effect::TemperatureWarning { .. }
                    | Effect::RideAnnouncement { .. } => {}
                    Effect::LiveActivity { .. } | Effect::RequestAnnouncementAccess => {}
                    ble => {
                        for fact in self.bluez.execute(ble) {
                            self.send(fact)?;
                        }
                    }
                }
            }
            let now = Instant::now();
            let mut wait = if busy {
                Duration::ZERO
            } else {
                Duration::from_millis(10)
            };
            let mut due = Vec::new();
            self.timers.retain(|&id, (deadline, _)| {
                if *deadline <= now {
                    due.push(id);
                    wait = Duration::ZERO;
                    false
                } else {
                    wait = wait.min(*deadline - now);
                    true
                }
            });
            for id in due {
                self.send(Fact::Timer { id })?;
            }
            for fact in self.bluez.poll(wait) {
                self.send(fact)?;
            }
        }
        Ok(())
    }
}
