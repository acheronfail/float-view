//! Unpackaged desktop toasts. Keep shell calls off the Bluetooth driver and
//! coalesce updates independently, including explicit warning withdrawals.
use crate::winrt::Apartment;
use float_view_backend_service::{
    os::Permission,
    permissions::{Grant, Observation},
};
use std::{
    sync::{
        Arc, Mutex,
        mpsc::{SyncSender, sync_channel},
    },
    thread::{self, JoinHandle},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use windows::{
    Data::Xml::Dom::XmlDocument,
    Foundation::{DateTime, IReference, PropertyValue},
    UI::Notifications::{
        NotificationSetting, ToastNotification, ToastNotificationManager as Manager, ToastNotifier,
    },
    Win32::{
        System::Registry::{HKEY_CURRENT_USER, REG_SZ, RegSetKeyValueW},
        UI::Shell::SetCurrentProcessExplicitAppUserModelID,
    },
    core::{HSTRING, Interface, Result, h, w},
};

pub const APP_ID: &str = "fail.acheron.floatview";
const GROUP: &str = "ride";
const TAGS: [&str; 3] = ["event", "battery", "temperature"];

pub fn identify() {
    // SAFETY: Windows copies this app-owned ID before the first window opens.
    let _ = unsafe { SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_ID)) };
}

fn register(id: &HSTRING) -> Result<()> {
    let key = HSTRING::from(format!(r"Software\Classes\AppUserModelId\{id}"));
    let set = |name, value: HSTRING| {
        // SAFETY: the supplied count includes the HSTRING's terminating NUL.
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                &key,
                name,
                REG_SZ.0,
                Some(value.as_ptr().cast()),
                ((value.len() + 1) * 2) as u32,
            )
            .ok()
        }
    };
    set(w!("DisplayName"), HSTRING::from("Float View"))?;
    // Refresh the path after moving an extracted distribution.
    if let Ok(app) = std::env::current_exe() {
        let icon = app.with_file_name("FloatView.png");
        if icon.is_file() {
            set(w!("IconUri"), HSTRING::from(icon.as_os_str()))?;
        }
    }
    Ok(())
}

#[derive(Clone, Copy)]
pub enum Channel {
    Ride,
    Battery,
    Temperature,
}

#[derive(Default)]
struct State {
    updates: [Option<Option<String>>; 3],
    permission: Option<Permission>,
}

#[derive(Default)]
pub struct Notifications {
    state: Arc<Mutex<State>>,
    worker: Option<(SyncSender<()>, JoinHandle<()>)>,
}

impl Notifications {
    pub fn new() -> Self {
        let state = Arc::new(Mutex::new(State::default()));
        let queue = state.clone();
        let (tx, rx) = sync_channel(1);
        let worker = thread::spawn(move || {
            let Ok(_apartment) = Apartment::enter(false) else {
                return;
            };
            let id = HSTRING::from(APP_ID);
            if register(&id).is_err() {
                return;
            }
            let clear = || {
                let _ = Manager::History()
                    .and_then(|h| h.RemoveGroupWithId(&HSTRING::from(GROUP), &id));
            };
            clear();
            loop {
                let notifier = Manager::CreateToastNotifierWithId(&id);
                let access = notifier
                    .as_ref()
                    .ok()
                    .and_then(|n| n.Setting().ok())
                    .map(permission);
                let updates = {
                    let mut state = queue.lock().unwrap();
                    state.permission = access;
                    std::mem::take(&mut state.updates)
                };
                for (tag, update) in TAGS.into_iter().zip(updates) {
                    match (update, &notifier) {
                        (Some(Some(body)), Ok(notifier)) => {
                            let _ = show(notifier, tag, &body);
                        }
                        (Some(None), _) => {
                            let _ = Manager::History().and_then(|h| {
                                h.RemoveGroupedTagWithId(
                                    &HSTRING::from(tag),
                                    &HSTRING::from(GROUP),
                                    &id,
                                )
                            });
                        }
                        _ => {}
                    }
                }
                if matches!(
                    rx.recv_timeout(Duration::from_secs(2)),
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected)
                ) {
                    break;
                }
            }
            clear();
        });
        Self {
            state,
            worker: Some((tx, worker)),
        }
    }
    pub fn merge(&self, observation: &mut Observation) {
        observation.notifications = self.state.lock().unwrap().permission.map(|access| Grant {
            access,
            requestable: false,
            rationale: false,
        });
    }
    pub fn update(&self, channel: Channel, body: Option<String>) {
        if let Some((tx, _)) = &self.worker {
            self.state.lock().unwrap().updates[channel as usize] = Some(body);
            let _ = tx.try_send(());
        }
    }
}

impl Drop for Notifications {
    fn drop(&mut self) {
        if let Some((tx, thread)) = self.worker.take() {
            drop(tx);
            let _ = thread.join();
        }
    }
}

fn permission(setting: NotificationSetting) -> Permission {
    match setting {
        NotificationSetting::Enabled => Permission::Granted,
        NotificationSetting::DisabledForUser | NotificationSetting::DisabledForApplication => {
            Permission::Denied
        }
        _ => Permission::Restricted,
    }
}

fn content(body: &str) -> Result<XmlDocument> {
    let document = XmlDocument::new()?;
    document.LoadXml(h!(
        r#"<toast><visual><binding template="ToastGeneric"><text/></binding></visual></toast>"#
    ))?;
    document
        .GetElementsByTagName(h!("text"))?
        .Item(0)?
        .SetInnerText(&HSTRING::from(body))?;
    Ok(document)
}

fn show(notifier: &ToastNotifier, tag: &str, body: &str) -> Result<()> {
    let toast = ToastNotification::CreateToastNotification(&content(body)?)?;
    toast.SetTag(&HSTRING::from(tag))?;
    toast.SetGroup(&HSTRING::from(GROUP))?;
    if tag == TAGS[Channel::Ride as usize] {
        let until = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            + Duration::from_secs(10);
        let time = DateTime {
            UniversalTime: (until.as_nanos() / 100) as i64 + 116_444_736_000_000_000,
        };
        toast.SetExpirationTime(
            &PropertyValue::CreateDateTime(time)?.cast::<IReference<DateTime>>()?,
        )?;
    }
    notifier.Show(&toast)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn desktop_text_is_literal_and_policy_is_distinct_from_user_settings() {
        let _apartment = Apartment::enter(false).unwrap();
        let body = "Battery < 20% & > 10%";
        let doc = content(body).unwrap();
        assert_eq!(
            doc.GetElementsByTagName(h!("text"))
                .unwrap()
                .Item(0)
                .unwrap()
                .InnerText()
                .unwrap(),
            body
        );
        assert_eq!(
            permission(NotificationSetting::Enabled),
            Permission::Granted
        );
        assert_eq!(
            permission(NotificationSetting::DisabledForUser),
            Permission::Denied
        );
        assert_eq!(
            permission(NotificationSetting::DisabledByGroupPolicy),
            Permission::Restricted
        );
    }
}
