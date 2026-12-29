//! One process-owned Speech Dispatcher client, independent of GTK and the BLE loop.
mod ssip;
#[cfg(test)]
mod tests;

use float_view_backend_service::{
    announcements::{AudioState, Outcome, Readiness, Reason, Speech},
    os::Fact,
};
use std::{
    sync::{Arc, Mutex},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

#[derive(Default)]
struct State {
    refresh: bool,
    active: Option<u64>,
    pending: Option<(Speech, Instant)>,
    ready: Option<AudioState>,
    finished: Option<(u64, Outcome)>,
    shutdown: bool,
}

pub struct Dispatcher {
    state: Arc<Mutex<State>>,
    worker: Option<JoinHandle<()>>,
}

impl Dispatcher {
    pub fn new() -> Self {
        let endpoint = ssip::Endpoint::local();
        Self::start(move || endpoint.connect())
    }

    fn start(
        connect: impl Fn() -> std::io::Result<std::os::unix::net::UnixStream> + Send + 'static,
    ) -> Self {
        let state = Arc::new(Mutex::new(State::default()));
        let shared = state.clone();
        let worker = thread::Builder::new()
            .name("linux-speech".into())
            .spawn(move || run(shared, connect))
            .ok();
        Self { state, worker }
    }

    pub fn refresh(&self) {
        if let Some(worker) = &self.worker {
            self.state.lock().unwrap().refresh = true;
            worker.thread().unpark();
        }
    }

    pub fn speak(&self, speech: Speech, start: Instant) -> Option<Fact> {
        let id = speech.id;
        let deadline = start.checked_add(Duration::from_millis(speech.expires_at_ms));
        let Some(worker) = &self.worker else {
            return Some(Fact::SpeechFinished {
                id,
                outcome: Outcome::Unavailable,
            });
        };
        let mut state = self.state.lock().unwrap();
        let Some(deadline) = deadline.filter(|time| {
            *time > Instant::now() && state.active.is_none() && state.finished.is_none()
        }) else {
            return Some(Fact::SpeechFinished {
                id,
                outcome: Outcome::Interrupted,
            });
        };
        state.active = Some(id);
        state.pending = Some((speech, deadline));
        worker.thread().unpark();
        None
    }

    pub fn cancel(&self, id: u64) {
        let mut state = self.state.lock().unwrap();
        if state.active == Some(id) {
            state.active = None;
            state.pending = None;
        }
        if state.finished.is_some_and(|(done, _)| done == id) {
            state.finished = None;
        }
    }

    pub fn drain(&self) -> Vec<Fact> {
        let mut state = self.state.lock().unwrap();
        let mut facts = Vec::new();
        if let Some(state) = state.ready.take() {
            facts.push(Fact::SpeechReady { state });
        }
        if let Some((id, outcome)) = state.finished.take() {
            facts.push(Fact::SpeechFinished { id, outcome });
        }
        facts
    }
}

impl Drop for Dispatcher {
    fn drop(&mut self) {
        if let Some(worker) = self.worker.take() {
            self.state.lock().unwrap().shutdown = true;
            worker.thread().unpark();
            let _ = worker.join();
        }
    }
}

fn run(
    shared: Arc<Mutex<State>>,
    connect: impl Fn() -> std::io::Result<std::os::unix::net::UnixStream>,
) {
    let mut client = None;
    loop {
        let mut state = shared.lock().unwrap();
        if state.shutdown {
            break;
        }
        if let Some((speech, deadline)) = state.pending.take() {
            drop(state);
            let current = || {
                let state = shared.lock().unwrap();
                !state.shutdown && state.active == Some(speech.id) && Instant::now() < deadline
            };
            // A cancelled session is discarded, so its events cannot reach a new request.
            let result = (|| {
                if client.is_none() {
                    client = Some(ssip::Client::open(
                        connect().map_err(|_| Reason::EngineUnavailable)?,
                        &current,
                    )?);
                }
                client.as_mut().unwrap().play(&speech, &current)
            })();
            if !matches!(result, Ok(Outcome::Finished)) {
                client = None;
            }
            let mut state = shared.lock().unwrap();
            if state.active == Some(speech.id) {
                state.active = None;
                let outcome = match result {
                    Ok(outcome) => outcome,
                    Err(_) if Instant::now() >= deadline => Outcome::Interrupted,
                    Err(reason) => {
                        state.ready = Some(AudioState {
                            reason: Some(reason),
                            ..Default::default()
                        });
                        Outcome::Unavailable
                    }
                };
                state.finished = Some((speech.id, outcome));
            }
        } else if std::mem::take(&mut state.refresh) {
            drop(state);
            let deadline = Instant::now() + Duration::from_secs(3);
            let current = || Instant::now() < deadline && !shared.lock().unwrap().shutdown;
            let result = connect()
                .map_err(|_| Reason::EngineUnavailable)
                .and_then(|socket| ssip::Client::open(socket, &current));
            let ready = match result {
                Ok(session) => {
                    client = Some(session);
                    AudioState {
                        status: Readiness::Ready,
                        reason: None,
                        ..Default::default()
                    }
                }
                Err(reason) => {
                    client = None;
                    AudioState {
                        reason: Some(reason),
                        ..Default::default()
                    }
                }
            };
            shared.lock().unwrap().ready = Some(ready);
        } else {
            drop(state);
            thread::park();
        }
    }
}
