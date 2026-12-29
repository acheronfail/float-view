use crate::{bluez::Bluez, location::Location, speech};
use float_view_application_runtime_host::driver::{Adapter, Driver};
use float_view_backend_service::{
    Process,
    os::{Effect, Fact},
    permissions::{Action, Id},
};
use float_view_loopback_server::backend::Backend;
#[cfg(not(feature = "desktop"))]
use float_view_loopback_server::{protocol::Platform, server::Server};
use std::{
    env, fs,
    os::unix::fs::DirBuilderExt,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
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
    let mut host = Driver::start(
        &process,
        &root,
        Linux {
            speech: speech::new(),
            bluez: Bluez::default(),
            location: Location::default(),
            #[cfg(feature = "desktop")]
            ui: Default::default(),
            #[cfg(feature = "desktop")]
            notifications: Default::default(),
        },
    )?;
    let backend = Backend::with_service(process.service.clone());
    #[cfg(not(feature = "desktop"))]
    let result = {
        let server = Server::with_backend(Platform::Web, &html, Arc::new(backend))
            .map_err(|e| format!("Cannot initialize server: {e:?}"))?;
        let port = server
            .start(0)
            .map_err(|e| format!("Cannot start server: {e:?}"))?;
        println!("http://127.0.0.1:{port}");
        let result = host.drive(&stop);
        server.stop().map_err(|_| "Listener shutdown failed")?;
        result
    };
    #[cfg(feature = "desktop")]
    let result = std::thread::scope(|scope| -> Result<()> {
        let ui = host.adapter.ui.clone();
        let (running, done) = std::sync::mpsc::channel::<()>();
        let worker = scope.spawn(|| {
            let _running = running;
            host.drive(&stop).map_err(|e| e.to_string())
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

struct Linux {
    speech: float_view_application_runtime_host::speech::Dispatcher,
    bluez: Bluez,
    location: Location,
    #[cfg(feature = "desktop")]
    ui: crate::desktop::Ui,
    #[cfg(feature = "desktop")]
    notifications: crate::notifications::Notifications,
}

impl Adapter for Linux {
    fn before_send(&mut self, fact: &mut Fact) {
        if matches!(fact, Fact::Foreground { foreground: true }) {
            self.speech.refresh();
        }
        if let Fact::Permissions { observation } = fact {
            self.location.merge(observation);
        }
    }
    fn observe(&mut self) -> Vec<Fact> {
        self.bluez.observe()
    }
    fn drain(&mut self) -> Vec<Fact> {
        let mut facts = self.speech.drain();
        facts.extend(self.location.drain());
        #[cfg(feature = "desktop")]
        facts.extend(self.ui.drain());
        facts
    }
    fn execute(&mut self, effect: Effect, start: Instant) -> Vec<Fact> {
        let mut facts = Vec::new();
        match effect {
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
                facts.push(Fact::UiCompleted { id, success: false })
            }
            #[cfg(feature = "desktop")]
            Effect::PresentFile {
                id,
                path,
                file_name,
            } => {
                let accepted = self.ui.present(id, path, file_name);
                facts.push(Fact::PresentationStarted { id, accepted });
            }
            #[cfg(not(feature = "desktop"))]
            Effect::PresentFile { id, .. } => facts.push(Fact::PresentationStarted {
                id,
                accepted: false,
            }),
            Effect::Speak { speech } => {
                if let Some(fact) = self.speech.speak(speech, start) {
                    facts.push(fact);
                }
            }
            Effect::CancelSpeech { id } => self.speech.cancel(id),
            Effect::OpenVoiceSettings { id, .. } => {
                facts.push(Fact::VoiceSettingsOpened { id, success: false })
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
            ble => return self.bluez.execute(ble),
        }
        facts
    }
    fn poll(&mut self, wait: Duration) -> Vec<Fact> {
        self.bluez.poll(wait)
    }
}
