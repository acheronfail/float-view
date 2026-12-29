use crate::{
    desktop::{self, Ui},
    lifetime::{Instance, Power},
    location::Location,
    notifications::{self, Channel, Notifications},
    winrt::{Apartment, Bluetooth},
};
use float_view_application_runtime_host::{
    driver::{Adapter, Driver},
    speech::Dispatcher,
};
use float_view_backend_service::{
    Process,
    os::{Effect, Fact},
    permissions::{Action, Id, Observation, Platform as Os},
};
use float_view_loopback_server::{backend::Backend, protocol::Platform, server::Server};
use std::{
    env, fs,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};
use windows::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const HTML: &[u8] = include_bytes!("../../../../frontend/build/index.html");

fn flag(value: &str) -> bool {
    env::args_os().nth(1).is_some_and(|arg| arg == value)
}
pub fn browser() -> bool {
    flag("--browser") || flag("--exit-on-stdin-close")
}
pub fn testing() -> bool {
    flag("--desktop-test")
}

pub fn run() -> Result<()> {
    if testing() && !cfg!(debug_assertions) {
        return Err("Desktop conformance requires a debug build".into());
    }
    if flag("--browser") {
        // SAFETY: GUI-subsystem launches don't inherit a console by default.
        let _ = unsafe { AttachConsole(ATTACH_PARENT_PROCESS) };
    }
    let _ui_apartment = Apartment::enter(true)?;
    if !browser() {
        notifications::identify();
    }
    let parent = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or("LOCALAPPDATA must be an absolute path")?
        .join("FloatView");
    let instance = if browser() {
        None
    } else {
        let Some(instance) = Instance::start(testing().then_some(&parent))? else {
            return Ok(());
        };
        Some(instance)
    };
    fs::create_dir_all(&parent)?;
    let root = parent.join("Sessions");
    let stop = Arc::new(AtomicBool::new(false));
    if browser() {
        let signal = stop.clone();
        ctrlc::set_handler(move || signal.store(true, Ordering::Release))?;
    }
    if flag("--exit-on-stdin-close") || testing() {
        let stop = stop.clone();
        std::thread::spawn(move || {
            let _ = std::io::copy(&mut std::io::stdin(), &mut std::io::sink());
            stop.store(true, Ordering::Release);
        });
    }
    let process = Process::open(&root).map_err(|e| {
        format!("Cannot open Float View data ({e}). Check storage and whether another instance is running.")
    })?;
    let backend = Arc::new(Backend::with_service(process.service.clone()));
    let ui = Ui::default();
    // The MTA worker owns all WinRT Bluetooth objects. Never run the service
    // under a window callback or wait for OS operations with its lock held.
    let result = std::thread::scope(|scope| -> Result<()> {
        let (tx, rx) = mpsc::sync_channel(1);
        let (process, root, ui, stop) = (&process, &root, &ui, &stop);
        let worker = scope.spawn(move || {
            let result = (|| -> Result<()> {
                let _apartment = Apartment::enter(false)?;
                let adapter = Windows {
                    ui: ui.clone(),
                    ble: Bluetooth::default(),
                    location: Location::default(),
                    speech: crate::speech::new(),
                    power: Power::default(),
                    notifications: if browser() || testing() {
                        Notifications::default()
                    } else {
                        Notifications::new()
                    },
                    permissions: Observation::unknown(Os::Windows),
                };
                let mut driver = Driver::start(process, root, adapter)?;
                tx.send(())?;
                driver.drive(stop)
            })();
            stop.store(true, Ordering::Release);
            result.map_err(|e| e.to_string())
        });
        let result = (|| -> Result<()> {
            rx.recv_timeout(Duration::from_secs(10))
                .map_err(|_| "Windows service failed to start")?;
            if let Some(instance) = instance.as_ref() {
                desktop::run(instance, ui, HTML, backend, parent.join("WebView2"), stop)?;
            } else {
                let server = Server::with_backend(Platform::Web, HTML, backend)
                    .map_err(|_| "Cannot initialize server")?;
                let port = server.start(0).map_err(|_| "Cannot start server")?;
                println!("http://127.0.0.1:{port}");
                while !stop.load(Ordering::Acquire) {
                    std::thread::park_timeout(Duration::from_millis(100));
                }
                server.stop().map_err(|_| "Listener shutdown failed")?;
            }
            Ok(())
        })();
        // The staged file belongs to the service until copying finishes, even on Quit.
        ui.finish_copy(true);
        stop.store(true, Ordering::Release);
        worker.join().map_err(|_| "Windows service stopped")??;
        result
    });
    let shutdown = process.shutdown();
    result?;
    shutdown.map_err(|_| "Service shutdown failed")?;
    Ok(())
}

struct Windows {
    ui: Ui,
    ble: Bluetooth,
    location: Location,
    speech: Dispatcher,
    power: Power,
    notifications: Notifications,
    permissions: Observation,
}
impl Adapter for Windows {
    fn before_send(&mut self, fact: &mut Fact) {
        if matches!(fact, Fact::Foreground { foreground: true }) {
            self.speech.refresh();
        }
        if let Fact::Permissions { observation } = fact {
            self.location.merge(observation);
            self.notifications.merge(observation);
            self.permissions = observation.clone();
        }
    }
    fn observe(&mut self) -> Vec<Fact> {
        self.location.observe();
        self.ble.observe()
    }
    fn drain(&mut self) -> Vec<Fact> {
        let mut facts = self.ui.drain(&mut self.location);
        facts.extend(self.speech.drain());
        self.location.drain(&mut facts);
        let mut observation = self.permissions.clone();
        self.location.merge(&mut observation);
        self.notifications.merge(&mut observation);
        // An outstanding permission waiter must see the new grant before completion.
        if observation != self.permissions {
            facts.insert(0, Fact::Permissions { observation });
        }
        facts
    }
    fn poll(&mut self, wait: Duration) -> Vec<Fact> {
        self.ble.poll(wait)
    }

    fn execute(&mut self, effect: Effect, start: Instant) -> Vec<Fact> {
        match effect {
            Effect::PresentFile {
                id,
                path,
                file_name,
            } => {
                return vec![Fact::PresentationStarted {
                    id,
                    accepted: self.ui.present(id, path, file_name),
                }];
            }
            Effect::HostState {
                theme_preference,
                connected,
                recording,
                ..
            } => {
                self.power.recording(recording);
                self.ui.status(theme_preference, connected, recording)
            }
            Effect::StartLocation {
                capture_id,
                high_accuracy,
            } => self.location.start(capture_id, high_accuracy),
            Effect::StopLocation => self.location.stop(),
            Effect::RecoverPermission {
                id,
                permission,
                action,
            } => {
                let success = match (permission, action) {
                    (Id::Location, Action::RequestPermission) if self.ui.request_location(id) => {
                        return vec![];
                    }
                    (Id::Location, Action::OpenSettings) => {
                        desktop::settings("ms-settings:privacy-location")
                    }
                    (Id::Notifications, Action::OpenSettings) => {
                        desktop::settings("ms-settings:notifications")
                    }
                    _ => false,
                };
                return vec![Fact::UiCompleted { id, success }];
            }
            Effect::Speak { speech } => {
                return self.speech.speak(speech, start).into_iter().collect();
            }
            Effect::CancelSpeech { id } => self.speech.cancel(id),
            Effect::RefreshSpeech => self.speech.refresh(),
            Effect::OpenVoiceSettings { id, expires_at_ms } => {
                let success = start.elapsed().as_millis() < u128::from(expires_at_ms)
                    && desktop::settings("ms-settings:speech");
                return vec![Fact::VoiceSettingsOpened { id, success }];
            }
            Effect::RideAnnouncement { body } => {
                self.notifications.update(Channel::Ride, Some(body))
            }
            Effect::BatteryWarning { body } => self.notifications.update(Channel::Battery, body),
            Effect::TemperatureWarning { body } => {
                self.notifications.update(Channel::Temperature, body)
            }
            Effect::LiveActivity { .. } | Effect::RequestAnnouncementAccess => {}
            ble => return self.ble.execute(ble, start),
        }
        Vec::new()
    }
}
