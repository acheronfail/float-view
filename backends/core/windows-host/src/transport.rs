//! Values passed out of Windows callbacks. No OS objects or service locks cross threads.
use float_view_backend_service::{
    ble::{Profile, Progress, WriteMode},
    os::{Fact, Permission, Radio},
    permissions::{Observation, Platform},
};
use std::{
    collections::BTreeMap,
    pin::Pin,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, SyncSender},
    },
    task::{Context, Poll, Waker},
    time::{Duration, Instant},
};

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum AddressKind {
    Public,
    Random,
    Unspecified,
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub struct Peer {
    pub address: u64,
    pub kind: AddressKind,
}

impl Peer {
    fn id(self) -> String {
        let prefix = match self.kind {
            AddressKind::Public => "p",
            AddressKind::Random => "r",
            AddressKind::Unspecified => "u",
        };
        format!("win-{prefix}-{:012x}", self.address)
    }
    pub fn parse(id: &str) -> Option<Self> {
        let (kind, digits) = id.strip_prefix("win-")?.split_once('-')?;
        let kind = match kind {
            "p" => AddressKind::Public,
            "r" => AddressKind::Random,
            "u" => AddressKind::Unspecified,
            _ => return None,
        };
        if digits.len() != 12 || !digits.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        let address = u64::from_str_radix(digits, 16).ok()?;
        (address != 0).then_some(Self { address, kind })
    }
}

pub struct Advertisement {
    pub peer: Peer,
    pub name: Option<String>,
    pub uart: bool,
    pub rssi: i32,
}

#[derive(Default)]
pub struct Discovery(BTreeMap<Peer, (Instant, Option<String>, bool)>);

impl Discovery {
    // An active scan can return the service UUID and name in separate packets.
    // Keep this short-lived cache local to one watcher. The service alone
    // decides whether a device is eligible, including saved devices.
    pub fn receive(&mut self, scan_id: u64, ad: Advertisement, now: Instant) -> Option<Fact> {
        if ad.peer.address == 0 || ad.peer.address >= (1 << 48) {
            return None;
        }
        self.0.retain(|_, (seen, _, _)| {
            now.saturating_duration_since(*seen) < Duration::from_secs(3)
        });
        if self.0.len() >= 128
            && !self.0.contains_key(&ad.peer)
            && let Some(old) = self
                .0
                .iter()
                .min_by_key(|(_, v)| v.0)
                .map(|(peer, _)| *peer)
        {
            self.0.remove(&old);
        }
        let (_, name, uart) = self.0.entry(ad.peer).or_insert((now, None, false));
        if let Some(value) = ad
            .name
            .filter(|s| !s.is_empty() && s.len() <= 128 && !s.contains('\0'))
        {
            *name = Some(value);
        }
        *uart |= ad.uart;
        Some(Fact::Discovered {
            scan_id,
            device_id: ad.peer.id(),
            name: name.clone(),
            rssi: Some(ad.rssi),
            advertises_uart: *uart,
        })
    }
}

pub fn capabilities(radio: Radio) -> Vec<Fact> {
    let access = match radio {
        Radio::Unknown => Permission::Unknown,
        Radio::Unauthorized => Permission::Restricted,
        _ => Permission::NotRequired,
    };
    let mut observation = Observation::unknown(Platform::Windows);
    observation.bluetooth_connect.access = access;
    observation.bluetooth_scan.access = access;
    observation.bluetooth_service = (radio != Radio::Unknown).then_some(radio == Radio::PoweredOn);
    observation.bluetooth_supported =
        (radio != Radio::Unknown).then_some(radio != Radio::Unsupported);
    observation.location.access = Permission::Restricted;
    observation.location_services = Some(false);
    vec![
        Fact::Permissions { observation },
        Fact::Bluetooth {
            radio,
            scan: access,
            connect: access,
        },
    ]
}

pub fn profile(notify: bool, write: bool, command: bool, pdu: u16) -> Profile {
    let payload = usize::from(pdu.saturating_sub(3)).min(512);
    Profile {
        service: true,
        notify,
        with_response: if write { payload } else { 0 },
        without_response: if command { payload } else { 0 },
    }
}

pub fn write_result(generation: u64, operation: u64, mode: WriteMode, ok: bool) -> Vec<Fact> {
    let fact = |progress| Fact::WriteProgress {
        generation,
        operation,
        progress,
    };
    if !ok {
        return vec![fact(Progress::Failed)];
    }
    vec![
        fact(Progress::Submitted),
        fact(match mode {
            WriteMode::WithResponse => Progress::Acknowledged,
            WriteMode::WithoutResponse => Progress::Available,
        }),
    ]
}

pub struct Incoming {
    pub messages: Receiver<Vec<u8>>,
    pub failed: Arc<AtomicBool>,
}

pub struct Sender {
    messages: SyncSender<Vec<u8>>,
    failed: Arc<AtomicBool>,
}
pub fn channel() -> (Sender, Incoming) {
    let (messages, rx) = mpsc::sync_channel(128);
    let failed = Arc::new(AtomicBool::new(false));
    (
        Sender {
            messages,
            failed: failed.clone(),
        },
        Incoming {
            messages: rx,
            failed,
        },
    )
}
impl Sender {
    // Dropping even one fragment can corrupt the stream. Fail only this link.
    pub fn deliver(&self, bytes: Option<Vec<u8>>) {
        if !bytes
            .is_some_and(|v| !v.is_empty() && v.len() <= 512 && self.messages.try_send(v).is_ok())
        {
            self.failed.store(true, Ordering::Release);
        }
    }
}

pub type Task<T> = Pin<Box<dyn Future<Output = T>>>;
pub fn poll<T>(task: &mut Option<Task<T>>) -> Option<T> {
    // The driver polls again within 10 ms even without a wakeup.
    match task
        .as_mut()?
        .as_mut()
        .poll(&mut Context::from_waker(Waker::noop()))
    {
        Poll::Ready(value) => {
            *task = None;
            Some(value)
        }
        Poll::Pending => None,
    }
}

#[cfg(test)]
mod tests;
