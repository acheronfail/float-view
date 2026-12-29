//! Synchronous host pump for the Linux and Windows adapters. Never hold the
//! service lock while invoking the OS, waiting for callbacks or running UI.
use float_view_backend_service::{
    Process,
    os::{Effect, Envelope, Fact},
};
use std::{
    collections::BTreeMap,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub trait Adapter {
    fn before_send(&mut self, _fact: &mut Fact) {}
    fn drain(&mut self) -> Vec<Fact> {
        Vec::new()
    }
    fn observe(&mut self) -> Vec<Fact>;
    fn execute(&mut self, effect: Effect, start: Instant) -> Vec<Fact>;
    fn poll(&mut self, wait: Duration) -> Vec<Fact>;
}

pub struct Driver<'a, A> {
    process: &'a Process,
    root: &'a Path,
    start: Instant,
    sequence: u64,
    timers: BTreeMap<u64, (Instant, bool)>,
    pub adapter: A,
}

impl<'a, A: Adapter> Driver<'a, A> {
    pub fn start(process: &'a Process, root: &'a Path, adapter: A) -> Result<Self> {
        let mut driver = Self {
            process,
            root,
            adapter,
            start: Instant::now(),
            sequence: 0,
            timers: BTreeMap::new(),
        };
        driver.observe()?;
        driver.send(Fact::Foreground { foreground: true })?;
        Ok(driver)
    }
    fn send(&mut self, mut fact: Fact) -> Result<()> {
        self.adapter.before_send(&mut fact);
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

    fn observe(&mut self) -> Result<()> {
        let available_bytes = float_view_storage_fs::available_bytes(self.root).unwrap_or(0);
        self.send(Fact::Storage { available_bytes })?;
        for fact in self.adapter.observe() {
            self.send(fact)?;
        }
        Ok(())
    }
    pub fn drive(&mut self, stop: &AtomicBool) -> Result<()> {
        let mut observed = Instant::now();
        let mut tick = Instant::now();
        while !stop.load(Ordering::Acquire) {
            for fact in self.adapter.drain() {
                self.send(fact)?;
            }
            if observed.elapsed() >= Duration::from_secs(2) {
                self.observe()?;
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
                    other => {
                        for fact in self.adapter.execute(other, self.start) {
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
            for fact in self.adapter.poll(wait) {
                self.send(fact)?;
            }
        }
        Ok(())
    }
}
