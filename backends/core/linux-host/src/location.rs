//! One location worker for the process. A permission prompt or an unavailable
//! session bus must never block BLE. Only the service starts a real capture.
mod portal;

use float_view_backend_service::{
    os::{Fact, Permission},
    permissions::{Observation, Platform},
};
use std::{
    collections::VecDeque,
    sync::{Arc, Condvar, Mutex},
    thread::{self, JoinHandle},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
enum Access {
    #[default]
    Unavailable,
    Disabled,
    Ask,
    Denied,
    Granted,
}

impl Access {
    fn apply(self, observation: &mut Observation) {
        observation.location_services = match self {
            Self::Unavailable => None,
            Self::Disabled => Some(false),
            _ => Some(true),
        };
        observation.location.access = match self {
            Self::Disabled | Self::Unavailable => Permission::Unknown,
            Self::Ask => Permission::NotDetermined,
            Self::Granted => Permission::Granted,
            Self::Denied => Permission::Denied,
        };
        observation.location.requestable = matches!(self, Self::Ask | Self::Denied);
        // Desktop focus changes do not end the portal session. Its lifetime
        // is still bounded by the process and the service's active capture.
        observation.background_location.access = Permission::NotRequired;
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Job {
    #[default]
    Idle,
    Request(u64),
    Capture {
        id: u64,
        high_accuracy: bool,
    },
    Shutdown,
}

struct Fix {
    at_ms: i64,
    latitude: f64,
    longitude: f64,
    accuracy: Option<f64>,
    altitude: Option<f64>,
    speed: Option<f64>,
}

impl Fix {
    fn append(self, facts: &mut Vec<Fact>, capture_id: u64, high_accuracy: bool) {
        if high_accuracy {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            facts.push(Fact::LocationSpeed {
                capture_id,
                speed_mps: self.speed,
                // Portal v1 supplies horizontal accuracy, never speed uncertainty.
                accuracy_mps: None,
                age_ms: now.saturating_sub(self.at_ms as u64),
            });
        }
        facts.push(Fact::Location {
            capture_id,
            latitude: self.latitude,
            longitude: self.longitude,
            accuracy_m: self.accuracy,
            altitude_m: self.altitude,
            observed_at_ms: self.at_ms,
        });
    }
}

#[derive(Default)]
struct State {
    job: Job,
    access: Access,
    completed: Option<u64>,
    fixes: VecDeque<Fix>,
}

impl State {
    fn finish(&mut self, job: Job, access: Access) {
        if self.job != job {
            return;
        }
        if let Job::Request(id) = job {
            self.completed = Some(id);
        }
        self.access = access;
        self.job = Job::Idle;
        self.fixes.clear();
    }

    fn accept(&mut self, job: Job, fix: Fix) {
        if self.job == job && self.fixes.len() < 32 {
            self.fixes.push_back(fix);
        }
    }
}

#[derive(Default)]
struct Worker {
    state: Mutex<State>,
    changed: Condvar,
}

impl Worker {
    fn run(&self) {
        loop {
            let job = self.state.lock().unwrap().job;
            match job {
                Job::Shutdown => break,
                Job::Idle => {
                    let result = portal::probe(false);
                    let mut state = self.state.lock().unwrap();
                    if state.job != job {
                        continue;
                    }
                    if let Err(access) = result {
                        state.access = access;
                    } else if matches!(state.access, Access::Unavailable | Access::Disabled) {
                        state.access = Access::Ask;
                    }
                }
                Job::Request(_) | Job::Capture { .. } => {
                    let access = portal::run(
                        job,
                        || self.state.lock().unwrap().job == job,
                        |fix| self.state.lock().unwrap().accept(job, fix),
                    );
                    self.state.lock().unwrap().finish(job, access);
                }
            }
            let state = self.state.lock().unwrap();
            drop(
                self.changed
                    .wait_timeout_while(state, Duration::from_secs(15), |s| s.job == Job::Idle)
                    .unwrap(),
            );
        }
    }

    fn replace(&self, job: Job) {
        let mut state = self.state.lock().unwrap();
        // A connection teardown can issue StopLocation during an independent
        // user permission request. Only cancel an actual capture.
        if job == Job::Idle && !matches!(state.job, Job::Capture { .. }) {
            return;
        }
        state.job = job;
        state.fixes.clear();
        self.changed.notify_one();
    }
}

pub struct Location {
    worker: Arc<Worker>,
    thread: Option<JoinHandle<()>>,
    access: Access,
    permissions: Observation,
}

impl Default for Location {
    fn default() -> Self {
        let worker = Arc::new(Worker::default());
        let run = worker.clone();
        Self {
            worker,
            thread: Some(thread::spawn(move || run.run())),
            access: Access::Unavailable,
            permissions: Observation::unknown(Platform::Linux),
        }
    }
}

impl Drop for Location {
    fn drop(&mut self) {
        self.worker.replace(Job::Shutdown);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Location {
    pub fn request(&self, id: u64) {
        self.worker.replace(Job::Request(id));
    }
    pub fn start(&self, id: u64, high_accuracy: bool) {
        self.worker.replace(Job::Capture { id, high_accuracy });
    }
    pub fn stop(&self) {
        self.worker.replace(Job::Idle);
    }

    pub fn merge(&mut self, observation: &mut Observation) {
        self.access.apply(observation);
        self.permissions = observation.clone();
    }

    pub fn drain(&mut self) -> Vec<Fact> {
        let mut state = self.worker.state.lock().unwrap();
        let mut facts = Vec::new();
        if state.access != self.access {
            self.access = state.access;
            self.access.apply(&mut self.permissions);
            facts.push(Fact::Permissions {
                observation: self.permissions.clone(),
            });
        }
        // The shared waiter must see the new permission before completion.
        if let Some(id) = state.completed.take() {
            facts.push(Fact::UiCompleted {
                id,
                success: matches!(self.access, Access::Granted | Access::Denied),
            });
        }
        if let Job::Capture { id, high_accuracy } = state.job {
            for fix in state.fixes.drain(..) {
                fix.append(&mut facts, id, high_accuracy);
            }
        }
        facts
    }
}

#[cfg(test)]
mod tests;
