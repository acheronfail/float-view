//! BlueZ system-bus adapter. Each scan and link owns a private bus connection,
//! so pending signals and replies die with that generation, even for the same peer.
use dbus::{
    Error, Message, Path,
    arg::{PropMap, Variant, prop_cast},
    blocking::{
        Connection, Proxy,
        stdintf::org_freedesktop_dbus::{
            ObjectManager, ObjectManagerInterfacesAdded, Properties,
            PropertiesPropertiesChanged as Changed,
        },
    },
    message::SignalArgs,
};
use float_view_backend_service::{
    ble::{Profile, Progress, WriteMode},
    os::{Effect, Fact, LinkState, Permission, Radio},
    permissions::{Observation, Platform},
};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

const BLUEZ: &str = "org.bluez";
const ADAPTER: &str = "org.bluez.Adapter1";
const DEVICE: &str = "org.bluez.Device1";
const SERVICE: &str = "org.bluez.GattService1";
const CHAR: &str = "org.bluez.GattCharacteristic1";
const UART: &str = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const RX: &str = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
const TX: &str = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
const TIMEOUT: Duration = Duration::from_millis(1500);
type Object = Path<'static>;
type Objects = HashMap<Object, HashMap<String, PropMap>>;
type Result<T> = std::result::Result<T, Error>;

fn text<'a>(p: &'a PropMap, key: &str) -> Option<&'a str> {
    p.get(key)?.0.as_str()
}
fn flag(p: &PropMap, key: &str) -> bool {
    prop_cast::<bool>(p, key) == Some(&true)
}
fn contains(p: &PropMap, key: &str, value: &str) -> bool {
    p.get(key)
        .and_then(|v| v.0.as_iter())
        .is_some_and(|mut a| a.any(|s| s.as_str().is_some_and(|s| s.eq_ignore_ascii_case(value))))
}

fn adapter(objects: &Objects) -> std::result::Result<Object, Radio> {
    let mut adapters = objects
        .iter()
        .filter_map(|(path, i)| Some((path, i.get(ADAPTER)?)))
        .peekable();
    if adapters.peek().is_none() {
        return Err(Radio::Unsupported);
    }
    adapters
        .filter(|(_, p)| flag(p, "Powered"))
        .map(|(path, _)| path.clone())
        .min()
        .ok_or(Radio::PoweredOff)
}

struct Bus {
    connection: Connection,
    owner: String,
}
impl Bus {
    fn open() -> Result<Self> {
        let connection = Connection::new_system()?;
        let (owner,): (String,) = connection
            .with_proxy("org.freedesktop.DBus", "/org/freedesktop/DBus", TIMEOUT)
            .method_call("org.freedesktop.DBus", "GetNameOwner", (BLUEZ,))?;
        Ok(Self { connection, owner })
    }
    fn proxy<'a>(&'a self, path: &'a str) -> Proxy<'a, &'a Connection> {
        self.connection
            .with_proxy(self.owner.as_str(), path, TIMEOUT)
    }
    fn objects(&self) -> Result<Objects> {
        self.proxy("/").get_managed_objects()
    }
    fn subscribe(&self, rule: &str) -> Result<()> {
        self.connection
            .add_match_no_cb(&format!("type='signal',sender='{}',{rule}", self.owner))
    }
    fn next(&self, wait: Duration) -> Result<Option<Message>> {
        Ok(self
            .connection
            .channel()
            .blocking_pop_message(wait)?
            .filter(|m| m.sender().as_deref() == Some(self.owner.as_str())))
    }
}

struct Scan {
    bus: Bus,
    id: u64,
    adapter: Object,
}
impl Scan {
    fn start(id: u64, adapter: Object) -> Result<Self> {
        let bus = Bus::open()?;
        bus.subscribe("interface='org.freedesktop.DBus.ObjectManager',member='InterfacesAdded'")?;
        bus.subscribe("interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',arg0='org.bluez.Device1'")?;
        let proxy = bus.proxy(&adapter);
        let mut filter = PropMap::new();
        filter.insert("Transport".into(), Variant(Box::new("le".to_owned())));
        proxy.method_call::<(), _, _, _>(ADAPTER, "SetDiscoveryFilter", (filter,))?;
        proxy.method_call::<(), _, _, _>(ADAPTER, "StartDiscovery", ())?;
        Ok(Self { bus, id, adapter })
    }
    fn poll(&self, wait: Duration) -> Result<Option<Fact>> {
        let Some(msg) = self.bus.next(wait)? else {
            return Ok(None);
        };
        // Never publish BlueZ's entire cache as nearby. Require new discovery
        // or a live advertising update before reading a device's full UUID list.
        let props = if let Some(mut added) = ObjectManagerInterfacesAdded::from_message(&msg) {
            added.interfaces.remove(DEVICE)
        } else if let Some(change) = Changed::from_message(&msg)
            && change.interface_name == DEVICE
            && ["RSSI", "UUIDs", "ManufacturerData", "ServiceData", "Name"]
                .iter()
                .any(|k| change.changed_properties.contains_key(*k))
            && let Some(path) = msg.path()
        {
            self.bus.proxy(&path).get_all(DEVICE).ok()
        } else {
            None
        };
        Ok(props.and_then(|p| self.discovered(&p)))
    }
    fn discovered(&self, p: &PropMap) -> Option<Fact> {
        if text(p, "Adapter")? != &*self.adapter {
            return None;
        }
        let device_id = text(p, "Address")?.to_ascii_uppercase();
        if device_id.len() != 17 {
            return None;
        }
        Some(Fact::Discovered {
            scan_id: self.id,
            device_id,
            name: text(p, "Name")
                .filter(|s| s.len() <= 128)
                .map(str::to_owned),
            rssi: prop_cast::<i16>(p, "RSSI").copied().map(i32::from),
            advertises_uart: contains(p, "UUIDs", UART),
        })
    }
}
impl Drop for Scan {
    fn drop(&mut self) {
        let _ =
            self.bus
                .proxy(&self.adapter)
                .method_call::<(), _, _, _>(ADAPTER, "StopDiscovery", ());
    }
}

struct Uart {
    rx: Object,
    tx: Object,
    profile: Profile,
}
impl Uart {
    fn notification(&self, generation: u64, path: &str, props: &PropMap) -> Result<Option<Fact>> {
        if path != &*self.tx {
            return Ok(None);
        }
        if prop_cast(props, "Notifying") == Some(&false) {
            return Err(Error::new_failed("Notifications stopped"));
        }
        let Some(bytes) = prop_cast::<Vec<u8>>(props, "Value") else {
            return Ok(None);
        };
        if bytes.len() > 8192 {
            return Err(Error::new_failed("Oversized notification"));
        }
        Ok(Some(Fact::Bytes {
            generation,
            bytes: bytes.clone(),
        }))
    }
}

fn uart(objects: &Objects, device: &str) -> Option<Uart> {
    let (service, _) = objects.iter().find(|(_, i)| {
        i.get(SERVICE)
            .is_some_and(|p| text(p, "Device") == Some(device) && text(p, "UUID") == Some(UART))
    })?;
    let characteristic = |uuid: &str| {
        objects.iter().find_map(|(path, i)| {
            let p = i.get(CHAR)?;
            (text(p, "Service") == Some(&**service) && text(p, "UUID") == Some(uuid))
                .then_some((path.clone(), p))
        })
    };
    let (rx, write) = characteristic(RX)?;
    let (tx, notify) = characteristic(TX)?;
    // MTU is optional on older BlueZ. Default ATT MTU is 23 with 3 bytes overhead.
    let capacity = usize::from(
        prop_cast::<u16>(write, "MTU")
            .copied()
            .unwrap_or(23)
            .saturating_sub(3),
    )
    .min(512);
    Some(Uart {
        rx,
        tx,
        profile: Profile {
            service: true,
            notify: contains(notify, "Flags", "notify"),
            with_response: if contains(write, "Flags", "write") {
                capacity
            } else {
                0
            },
            without_response: if contains(write, "Flags", "write-without-response") {
                capacity
            } else {
                0
            },
        },
    })
}

struct Link {
    bus: Bus,
    generation: u64,
    device: Object,
    pending: Option<u32>,
    uart: Option<Uart>,
    subscribed: bool,
    owned: bool,
    next_check: Instant,
}
impl Link {
    fn connect(generation: u64, adapter: &str, id: &str) -> Result<Self> {
        let bus = Bus::open()?;
        let objects = bus.objects()?;
        let (device, connected) = objects
            .iter()
            .find_map(|(path, i)| {
                let p = i.get(DEVICE)?;
                (text(p, "Adapter") == Some(adapter)
                    && text(p, "Address")?.eq_ignore_ascii_case(id))
                .then_some((path.clone(), flag(p, "Connected")))
            })
            .ok_or_else(|| Error::new_failed("Device unavailable"))?;
        bus.subscribe(&format!(
            "interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path_namespace='{device}'"
        ))?;
        // Connect may consume the entire setup deadline. Keep dispatching timers
        // and cancellation until the matching reply and ServicesResolved arrive.
        let pending = if connected {
            None
        } else {
            let msg = Message::new_method_call(bus.owner.as_str(), &*device, DEVICE, "Connect")
                .map_err(|_| Error::new_failed("Invalid device"))?;
            Some(
                bus.connection
                    .channel()
                    .send(msg)
                    .map_err(|_| Error::new_failed("Connect failed"))?,
            )
        };
        Ok(Self {
            bus,
            generation,
            device,
            pending,
            uart: None,
            subscribed: false,
            owned: !connected,
            next_check: Instant::now(),
        })
    }
    fn poll(&mut self, wait: Duration) -> Result<Option<Fact>> {
        if self.pending.is_none() && self.uart.is_none() && Instant::now() >= self.next_check {
            self.next_check = Instant::now() + Duration::from_millis(100);
            if self
                .bus
                .proxy(&self.device)
                .get::<bool>(DEVICE, "ServicesResolved")?
            {
                let profile = uart(&self.bus.objects()?, &self.device)
                    .ok_or_else(|| Error::new_failed("UART missing"))?;
                let fact = Fact::Profile {
                    generation: self.generation,
                    operation: self.generation,
                    profile: profile.profile,
                };
                self.uart = Some(profile);
                return Ok(Some(fact));
            }
        }
        let Some(mut msg) = self.bus.next(wait)? else {
            return Ok(None);
        };
        if self.pending.is_some() && self.pending == msg.get_reply_serial() {
            msg.as_result()?;
            self.pending = None;
            return Ok(Some(Fact::Link {
                generation: self.generation,
                state: LinkState::DiscoveringServices,
            }));
        }
        if let Some(change) = Changed::from_message(&msg)
            && let Some(path) = msg.path()
        {
            let props = change.changed_properties;
            if path == self.device
                && change.interface_name == DEVICE
                && (prop_cast(&props, "Connected") == Some(&false)
                    || (self.subscribed && prop_cast(&props, "ServicesResolved") == Some(&false)))
            {
                return Err(Error::new_failed("Disconnected"));
            }
            if self.subscribed
                && change.interface_name == CHAR
                && let Some(uart) = &self.uart
            {
                return uart.notification(self.generation, &path, &props);
            }
        }
        Ok(None)
    }
    fn subscribe(&mut self) -> Result<()> {
        let uart = self
            .uart
            .as_ref()
            .ok_or_else(|| Error::new_failed("No profile"))?;
        self.bus
            .proxy(&uart.tx)
            .method_call::<(), _, _, _>(CHAR, "StartNotify", ())?;
        self.subscribed = true;
        Ok(())
    }
    fn write(&self, mode: WriteMode, bytes: Vec<u8>) -> Result<()> {
        let uart = self
            .uart
            .as_ref()
            .filter(|_| self.subscribed)
            .ok_or_else(|| Error::new_failed("Not subscribed"))?;
        let kind = match mode {
            WriteMode::WithResponse => "request",
            WriteMode::WithoutResponse => "command",
        };
        let mut options = PropMap::new();
        options.insert("type".into(), Variant(Box::new(kind.to_owned())));
        self.bus
            .proxy(&uart.rx)
            .method_call(CHAR, "WriteValue", (bytes, options))
    }
}
impl Drop for Link {
    fn drop(&mut self) {
        // Keep notifications enabled until an owned link closes. A final response
        // may still be in flight. Leave pre-existing system links connected.
        if self.owned {
            let _ =
                self.bus
                    .proxy(&self.device)
                    .method_call::<(), _, _, _>(DEVICE, "Disconnect", ());
        } else if let Some(uart) = &self.uart
            && self.subscribed
        {
            let _ = self
                .bus
                .proxy(&uart.tx)
                .method_call::<(), _, _, _>(CHAR, "StopNotify", ());
        }
    }
}

#[derive(Default)]
pub struct Bluez {
    monitor: Option<Bus>,
    adapter: Option<Object>,
    scan: Option<Scan>,
    link: Option<Link>,
}
fn unavailable(e: Error) -> Radio {
    match e.name() {
        Some(
            "org.freedesktop.DBus.Error.AccessDenied"
            | "org.bluez.Error.NotAuthorized"
            | "org.bluez.Error.NotPermitted",
        ) => Radio::Unauthorized,
        Some("org.bluez.Error.NotReady") => Radio::PoweredOff,
        _ => Radio::Unsupported,
    }
}
fn capabilities(radio: Radio) -> Vec<Fact> {
    let access = if radio == Radio::Unauthorized {
        Permission::Restricted
    } else {
        Permission::NotRequired
    };
    let mut observation = Observation::unknown(Platform::Linux);
    observation.bluetooth_connect.access = access;
    observation.bluetooth_scan.access = access;
    observation.bluetooth_supported = Some(radio != Radio::Unsupported);
    observation.bluetooth_service = Some(radio == Radio::PoweredOn);
    vec![
        Fact::Permissions { observation },
        Fact::Bluetooth {
            radio,
            scan: access,
            connect: access,
        },
    ]
}
fn progress(generation: u64, operation: u64, mode: WriteMode, ok: bool) -> Vec<Fact> {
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
impl Bluez {
    fn powered_adapter(&mut self) -> std::result::Result<Object, Radio> {
        if self.monitor.is_none() {
            self.monitor = Some(Bus::open().map_err(unavailable)?);
        }
        let bus = self.monitor.as_ref().expect("monitor initialized");
        // Keep the working adapter even if a lower-numbered one comes online.
        if let Some(path) = &self.adapter
            && bus
                .proxy(path)
                .get::<bool>(ADAPTER, "Powered")
                .unwrap_or(false)
        {
            return Ok(path.clone());
        }
        match bus.objects() {
            Ok(objects) => adapter(&objects),
            Err(error) => {
                self.monitor = None;
                Err(unavailable(error))
            }
        }
    }

    pub fn observe(&mut self) -> Vec<Fact> {
        let result = self.powered_adapter();
        let radio = result.as_ref().err().copied().unwrap_or(Radio::PoweredOn);
        let next = result.ok();
        let mut facts = Vec::new();
        if self.adapter != next {
            self.adapter = next;
            if self.scan.take().is_some() && self.adapter.is_some() {
                facts.extend(capabilities(Radio::Resetting));
            }
            if let Some(link) = self.link.take() {
                facts.push(Fact::Link {
                    generation: link.generation,
                    state: LinkState::Disconnected,
                });
            }
        }
        facts.extend(capabilities(radio));
        facts
    }

    pub fn execute(&mut self, effect: Effect) -> Vec<Fact> {
        match effect {
            Effect::Scan { scan_id } => {
                self.scan = None;
                if let Some(adapter) = self.adapter.clone() {
                    match Scan::start(scan_id, adapter) {
                        Ok(scan) => self.scan = Some(scan),
                        Err(e) => return capabilities(unavailable(e)),
                    }
                }
            }
            Effect::StopScan => self.scan = None,
            Effect::Connect {
                generation,
                device_id,
            } => {
                self.link = None;
                self.link = self
                    .adapter
                    .as_ref()
                    .and_then(|a| Link::connect(generation, a, &device_id).ok());
                if self.link.is_none() {
                    return vec![Fact::Link {
                        generation,
                        state: LinkState::Failed,
                    }];
                }
            }
            Effect::Disconnect { generation } => {
                if self
                    .link
                    .as_ref()
                    .is_some_and(|l| l.generation == generation)
                {
                    self.link = None
                }
            }
            Effect::EnableNotifications {
                generation,
                operation,
                ..
            } => {
                if let Some(link) = self.link.as_mut().filter(|l| l.generation == generation) {
                    let success = link.subscribe().is_ok();
                    return vec![Fact::Notifications {
                        generation,
                        operation,
                        success,
                    }];
                }
            }
            Effect::Write {
                generation,
                operation,
                mode,
                bytes,
            } => {
                if let Some(link) = self.link.as_ref().filter(|l| l.generation == generation) {
                    return progress(generation, operation, mode, link.write(mode, bytes).is_ok());
                }
            }
            _ => unreachable!("Non-BLE effect"),
        }
        Vec::new()
    }

    pub fn poll(&mut self, wait: Duration) -> Vec<Fact> {
        let mut facts = Vec::new();
        if let Some(link) = &mut self.link {
            match link.poll(wait) {
                Ok(fact) => facts.extend(fact),
                Err(_) => {
                    facts.push(Fact::Link {
                        generation: link.generation,
                        state: LinkState::Disconnected,
                    });
                    self.link = None;
                }
            }
        } else if self.scan.is_none() {
            std::thread::sleep(wait)
        }
        if let Some(scan) = &self.scan {
            match scan.poll(if self.link.is_some() {
                Duration::ZERO
            } else {
                wait
            }) {
                Ok(fact) => facts.extend(fact),
                Err(e) => {
                    self.scan = None;
                    facts.extend(capabilities(unavailable(e)));
                }
            }
        }
        facts
    }
}

#[cfg(test)]
mod tests;
