//! Local announcements only. A stalled session bus must never stall BlueZ.
//! Keep one pending update per channel, including explicit withdrawals.
use dbus::{Error, arg::PropMap, blocking::Connection};
use std::{
    sync::{
        Arc, Mutex,
        mpsc::{SyncSender, sync_channel},
    },
    thread::{self, JoinHandle},
    time::Duration,
};

const SERVICE: &str = "org.freedesktop.Notifications";
const PATH: &str = "/org/freedesktop/Notifications";
const TIMEOUT: Duration = Duration::from_millis(500);

#[derive(Clone, Copy)]
enum Channel {
    Ride,
    Battery,
    Temperature,
}

type Updates = [Option<Option<String>>; 3];

pub struct Notifications {
    pending: Arc<Mutex<Updates>>,
    worker: Option<(SyncSender<()>, JoinHandle<()>)>,
}

impl Default for Notifications {
    fn default() -> Self {
        let pending = Arc::new(Mutex::new(Updates::default()));
        let queue = pending.clone();
        let (tx, rx) = sync_channel(1);
        let worker = thread::spawn(move || {
            let mut desktop = Desktop::default();
            while rx.recv().is_ok() {
                let updates = std::mem::take(&mut *queue.lock().unwrap());
                for (channel, update) in updates.into_iter().enumerate() {
                    if let Some(body) = update {
                        let _ = desktop.deliver(channel, body.as_deref());
                    }
                }
            }
            for channel in 0..3 {
                let _ = desktop.deliver(channel, None);
            }
        });
        Self {
            pending,
            worker: Some((tx, worker)),
        }
    }
}

impl Drop for Notifications {
    fn drop(&mut self) {
        if let Some((tx, worker)) = self.worker.take() {
            drop(tx);
            let _ = worker.join();
        }
    }
}

impl Notifications {
    pub fn ride(&self, body: String) {
        self.update(Channel::Ride, Some(body));
    }
    pub fn battery(&self, body: Option<String>) {
        self.update(Channel::Battery, body);
    }
    pub fn temperature(&self, body: Option<String>) {
        self.update(Channel::Temperature, body);
    }
    fn update(&self, channel: Channel, body: Option<String>) {
        self.pending.lock().unwrap()[channel as usize] = Some(body);
        if let Some((tx, _)) = &self.worker {
            let _ = tx.try_send(());
        }
    }
}

#[derive(Default)]
struct Desktop {
    bus: Option<Connection>,
    owner: String,
    ids: [u32; 3],
}

impl Desktop {
    fn deliver(&mut self, channel: usize, body: Option<&str>) -> Result<(), Error> {
        if body.is_none() && self.ids[channel] == 0 {
            return Ok(());
        }
        if self
            .bus
            .as_ref()
            .is_none_or(|bus| !bus.channel().is_connected())
        {
            self.bus = Some(Connection::new_session()?);
            self.ids = [0; 3];
        }
        let bus = self.bus.as_ref().unwrap();
        // IDs are local to the notification daemon. Address its unique owner
        // so a restart between lookup and delivery cannot affect another app.
        let (owner,): (String,) = bus
            .with_proxy("org.freedesktop.DBus", "/org/freedesktop/DBus", TIMEOUT)
            .method_call("org.freedesktop.DBus", "GetNameOwner", (SERVICE,))?;
        if self.owner != owner {
            self.ids = [0; 3];
            self.owner = owner;
        }
        let proxy = bus.with_proxy(self.owner.as_str(), PATH, TIMEOUT);
        let id = &mut self.ids[channel];
        if let Some(body) = body {
            let timeout = if channel == Channel::Ride as usize {
                -1i32
            } else {
                0
            };
            let (new_id,): (u32,) = proxy.method_call(
                SERVICE,
                "Notify",
                (
                    "Float View",
                    *id,
                    "",
                    "Float View",
                    body,
                    Vec::<&str>::new(),
                    PropMap::new(),
                    timeout,
                ),
            )?;
            *id = new_id;
        } else if *id != 0 {
            proxy.method_call::<(), _, _, _>(
                SERVICE,
                "CloseNotification",
                (std::mem::take(id),),
            )?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use dbus::MessageType;
    use std::{
        io::{BufRead, BufReader},
        process::{Child, Command, Stdio},
    };

    struct Bus(Child);
    impl Drop for Bus {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }

    #[test]
    #[ignore = "requires dbus-daemon and Unix sockets"]
    fn independent_warnings_survive_service_changes() {
        let mut daemon = Bus(Command::new("dbus-daemon")
            .args(["--session", "--nofork", "--print-address=1"])
            .stdout(Stdio::piped())
            .spawn()
            .unwrap());
        let address = BufReader::new(daemon.0.stdout.take().unwrap())
            .lines()
            .next()
            .unwrap()
            .unwrap();
        let mut desktop = Desktop {
            bus: Some(Connection::new_address(&address).unwrap()),
            ..Desktop::default()
        };
        let ride = Channel::Ride as usize;
        let battery = Channel::Battery as usize;
        let temperature = Channel::Temperature as usize;
        assert!(desktop.deliver(ride, Some("unavailable")).is_err());

        let service = |expected: Vec<(&'static str, u32, u32)>| {
            let server = Connection::new_address(&address).unwrap();
            server.request_name(SERVICE, false, false, true).unwrap();
            thread::spawn(move || {
                let bus = server.channel();
                for (method, id, reply) in expected {
                    let message = loop {
                        let m = bus
                            .blocking_pop_message(Duration::from_secs(2))
                            .unwrap()
                            .unwrap();
                        if m.msg_type() == MessageType::MethodCall {
                            break m;
                        }
                    };
                    assert_eq!(message.member().unwrap().to_string(), method);
                    let mut response = message.method_return();
                    if method == "Notify" {
                        let (_, replaces) = message.read2::<String, u32>().unwrap();
                        assert_eq!(replaces, id);
                        response = response.append1(reply);
                    } else {
                        assert_eq!(message.read1::<u32>().unwrap(), id);
                    }
                    bus.send(response).unwrap();
                    bus.flush();
                }
            })
        };
        let first = service(vec![
            ("Notify", 0, 11),
            ("Notify", 0, 12),
            ("Notify", 0, 13),
            ("Notify", 11, 11),
            ("CloseNotification", 11, 0),
            ("Notify", 12, 12),
        ]);
        desktop.deliver(battery, Some("low")).unwrap();
        desktop.deliver(temperature, Some("hot")).unwrap();
        desktop.deliver(ride, Some("ride")).unwrap();
        desktop.deliver(battery, Some("lower")).unwrap();
        desktop.deliver(battery, None).unwrap();
        desktop.deliver(temperature, Some("hotter")).unwrap();
        first.join().unwrap();

        let second = service(vec![("Notify", 0, 21), ("CloseNotification", 21, 0)]);
        desktop.deliver(temperature, Some("hot")).unwrap();
        desktop.deliver(temperature, None).unwrap();
        second.join().unwrap();
    }
}
