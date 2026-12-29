//! The process owner polls WinRT completions alongside shared transport timers.
//! Never block that thread waiting for an unreachable peripheral.
mod link;
mod scan;

use crate::transport::{self, Peer, Task, poll};
use float_view_application_runtime_host::driver::Adapter;
use float_view_backend_service::{
    announcements::Outcome,
    os::{Effect, Fact, LinkState, Radio},
};
use std::time::{Duration, Instant};
use windows::{
    Devices::{Bluetooth::BluetoothAdapter, Radios::RadioState},
    Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize},
    core::{GUID, HRESULT, Result, RuntimeType},
};
use windows_future::IAsyncOperation;

pub struct Apartment(std::marker::PhantomData<*mut ()>);
impl Apartment {
    pub fn enter() -> Result<Self> {
        // SAFETY: the main thread initializes once. The !Send guard balances
        // every successful call after all Windows objects have been dropped.
        unsafe {
            RoInitialize(RO_INIT_MULTITHREADED)?;
        }
        Ok(Self(std::marker::PhantomData))
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        // SAFETY: the guard cannot leave its initializing thread.
        unsafe {
            RoUninitialize();
        }
    }
}

const UART: GUID = GUID::from_u128(0x6e400001_b5a3_f393_e0a9_e50e24dcca9e);
const ACCESS_DENIED: HRESULT = HRESULT(0x80070005_u32 as i32);

struct Pending<T: RuntimeType + 'static>(Option<IAsyncOperation<T>>);
impl<T: RuntimeType> Drop for Pending<T> {
    fn drop(&mut self) {
        if let Some(op) = self.0.take() {
            let _ = op.Cancel();
        }
    }
}
async fn complete<T: RuntimeType>(op: IAsyncOperation<T>) -> Result<T> {
    let mut pending = Pending(Some(op.clone()));
    let result = op.await;
    pending.0 = None;
    result
}

async fn probe() -> Result<Radio> {
    let adapter = complete(BluetoothAdapter::GetDefaultAsync()?).await?;
    if !adapter.IsLowEnergySupported()? || !adapter.IsCentralRoleSupported()? {
        return Ok(Radio::Unsupported);
    }
    let radio = complete(adapter.GetRadioAsync()?).await?;
    Ok(match radio.State()? {
        RadioState::On => Radio::PoweredOn,
        RadioState::Off => Radio::PoweredOff,
        RadioState::Disabled => Radio::Unauthorized,
        _ => Radio::Unknown,
    })
}

#[derive(Default)]
pub struct Bluetooth {
    initialized: bool,
    probe: Option<Task<Result<Radio>>>,
    deadline: Option<Instant>,
    scan: Option<scan::Scan>,
    link: Option<link::Link>,
}

impl Bluetooth {
    fn radio(&mut self, radio: Radio) -> Vec<Fact> {
        if radio != Radio::PoweredOn {
            self.scan = None;
            self.link = None;
        }
        transport::capabilities(radio)
    }
}

impl Adapter for Bluetooth {
    fn observe(&mut self) -> Vec<Fact> {
        if self.probe.is_none() {
            self.probe = Some(Box::pin(probe()));
            self.deadline = Some(Instant::now() + Duration::from_secs(4));
        }
        // The listener can serve its first snapshot before WinRT finishes.
        // Publish the inventory now, without resetting it on periodic probes.
        if !self.initialized {
            self.initialized = true;
            return transport::capabilities(Radio::Unknown);
        }
        Vec::new()
    }

    fn execute(&mut self, effect: Effect, _start: Instant) -> Vec<Fact> {
        match effect {
            Effect::Scan { scan_id } => {
                self.scan = None;
                match scan::Scan::start(scan_id) {
                    Ok(scan) => self.scan = Some(scan),
                    Err(e) => {
                        return self.radio(if e.code() == ACCESS_DENIED {
                            Radio::Unauthorized
                        } else {
                            Radio::Unknown
                        });
                    }
                }
            }
            Effect::StopScan => self.scan = None,
            Effect::Connect {
                generation,
                device_id,
            } => {
                self.link = None;
                let Some(peer) = Peer::parse(&device_id) else {
                    return vec![Fact::Link {
                        generation,
                        state: LinkState::Failed,
                    }];
                };
                self.link = Some(link::Link::connect(generation, peer));
                return vec![Fact::Link {
                    generation,
                    state: LinkState::DiscoveringServices,
                }];
            }
            Effect::Disconnect { generation } => {
                if self
                    .link
                    .as_ref()
                    .is_some_and(|l| l.generation == generation)
                {
                    self.link = None;
                }
            }
            Effect::EnableNotifications {
                generation,
                operation,
                ..
            } => {
                if let Some(link) = self.link.as_mut().filter(|l| l.generation == generation) {
                    return link.subscribe(operation);
                }
            }
            Effect::Write {
                generation,
                operation,
                mode,
                bytes,
            } => {
                if let Some(link) = self.link.as_mut().filter(|l| l.generation == generation) {
                    return link.write(operation, mode, bytes);
                }
            }
            Effect::RecoverPermission { id, .. } => {
                return vec![Fact::UiCompleted { id, success: false }];
            }
            Effect::PresentFile { id, .. } => {
                return vec![Fact::PresentationStarted {
                    id,
                    accepted: false,
                }];
            }
            Effect::Speak { speech } => {
                return vec![Fact::SpeechFinished {
                    id: speech.id,
                    outcome: Outcome::Unavailable,
                }];
            }
            Effect::OpenVoiceSettings { id, .. } => {
                return vec![Fact::VoiceSettingsOpened { id, success: false }];
            }
            Effect::StartLocation { .. }
            | Effect::StopLocation
            | Effect::LiveActivity { .. }
            | Effect::HostState { .. }
            | Effect::RequestAnnouncementAccess
            | Effect::RideAnnouncement { .. }
            | Effect::BatteryWarning { .. }
            | Effect::TemperatureWarning { .. }
            | Effect::CancelSpeech { .. }
            | Effect::RefreshSpeech => {}
            Effect::ArmTimer { .. }
            | Effect::CancelTimer { .. }
            | Effect::CancelConnectionTimers => unreachable!("driver handles timers"),
        }
        Vec::new()
    }

    fn poll(&mut self, wait: Duration) -> Vec<Fact> {
        let mut facts = Vec::new();
        if let Some(result) = poll(&mut self.probe) {
            self.deadline = None;
            let radio = match result {
                Ok(radio) => radio,
                Err(e) if e.code() == ACCESS_DENIED => Radio::Unauthorized,
                // A null default adapter is returned as an empty error by windows-rs.
                Err(e) if e.code() == windows::core::Error::empty().code() => Radio::Unsupported,
                Err(_) => Radio::Unknown,
            };
            facts.extend(self.radio(radio));
        } else if self.deadline.is_some_and(|end| Instant::now() >= end) {
            self.probe = None;
            self.deadline = None;
            facts.extend(self.radio(Radio::Unknown));
        }
        if let Some(scan) = &mut self.scan {
            match scan.poll() {
                Ok(ads) => facts.extend(ads),
                Err(radio) => facts.extend(self.radio(radio)),
            }
        }
        if let Some(link) = &mut self.link {
            match link.poll() {
                Ok(events) => facts.extend(events),
                Err(link::Failure::Denied) => facts.extend(self.radio(Radio::Unauthorized)),
                Err(link::Failure::Lost(state)) => {
                    facts.push(Fact::Link {
                        generation: link.generation,
                        state,
                    });
                    self.link = None;
                }
            }
        }
        if facts.is_empty() && !wait.is_zero() {
            std::thread::sleep(wait);
        }
        facts
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn startup_has_permissions_before_polling_windows() {
        let mut adapter = Bluetooth::default();
        let facts = adapter.observe();
        let [
            Fact::Permissions { observation },
            Fact::Bluetooth {
                radio: Radio::Unknown,
                ..
            },
        ] = facts.as_slice()
        else {
            panic!("missing initial inventory")
        };
        assert_eq!(observation.rows(None).len(), 2);
        assert!(adapter.observe().is_empty());
    }
}
