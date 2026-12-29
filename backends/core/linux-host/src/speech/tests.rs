use super::*;
use float_view_backend_service::{
    announcements::{AudioState, Outcome, Readiness, Speech},
    os::Fact,
};
use std::{
    io::{BufRead, BufReader, ErrorKind, Write},
    os::unix::net::UnixStream,
    sync::mpsc,
};
use std::{
    thread,
    time::{Duration, Instant},
};

struct Server(BufReader<UnixStream>);

fn harness() -> (Dispatcher, impl Fn(UnixStream)) {
    let (send, recv) = mpsc::channel();
    let worker = start(move || recv.try_recv().ok().ok_or(ErrorKind::NotFound.into()));
    (worker, move |socket| send.send(socket).unwrap())
}

fn wait(worker: &Dispatcher) -> Fact {
    let start = Instant::now();
    loop {
        if let Some(fact) = worker.drain().pop() {
            return fact;
        }
        assert!(start.elapsed() < Duration::from_secs(2));
        thread::sleep(Duration::from_millis(5));
    }
}

fn speech(id: u64) -> Speech {
    Speech {
        id,
        expires_at_ms: 10000,
        footpad: None,
        battery: None,
        temperatures: None,
        load: None,
        speed: Some(25),
        imperial: false,
        volume: 25,
        lower_other_audio: true,
    }
}

impl Server {
    fn pair(connect: &impl Fn(UnixStream)) -> Self {
        let (client, server) = UnixStream::pair().unwrap();
        server
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        connect(client);
        Self(BufReader::new(server))
    }

    fn expect(&mut self, command: &str, response: &str) {
        let mut line = String::new();
        self.0.read_line(&mut line).unwrap();
        assert_eq!(line, format!("{command}\r\n"));
        self.0.get_mut().write_all(response.as_bytes()).unwrap();
    }

    fn voice(&mut self, voices: &str) {
        self.expect("SET SELF CLIENT_NAME user:float-view:main", "208 OK\r\n");
        self.expect("GET OUTPUT_MODULE", "251-flite\r\n251 OK\r\n");
        self.expect(
            "LIST OUTPUT_MODULES",
            "250-cloud\r\n250-espeak-ng\r\n250-flite\r\n250 OK\r\n",
        );
        self.expect("GET LANGUAGE", "251-de\r\n251 OK\r\n");
        self.expect("SET SELF OUTPUT_MODULE flite", "216 OK\r\n");
        self.expect("LIST SYNTHESIS_VOICES en", "249 OK\r\n");
        self.expect("LIST SYNTHESIS_VOICES", "249 OK\r\n");
        self.expect("SET SELF OUTPUT_MODULE espeak-ng", "216 OK\r\n");
        self.expect("LIST SYNTHESIS_VOICES en", "514 UNKNOWN PARAMETER\r\n");
        self.expect("LIST SYNTHESIS_VOICES", voices);
    }

    fn ready(&mut self) {
        self.voice("249-English (Great Britain)\ten-GB\tnone\r\n249 OK\r\n");
        self.expect("SET SELF LANGUAGE en", "201 OK\r\n");
        self.expect("SET SELF SSML_MODE OFF", "219 OK\r\n");
        self.expect("SET SELF NOTIFICATION ALL ON", "220 OK\r\n");
        self.expect("SET SELF PRIORITY NOTIFICATION", "202 OK\r\n");
    }

    fn play(&mut self) {
        self.expect("SET SELF VOLUME -50", "218 OK\r\n");
        self.expect("SPEAK", "230 OK\r\n");
        self.expect("25 kilometres per hour", "");
        self.expect(
            ".",
            "225-12\r\n225 OK\r\n701-12\r\n701-5\r\n701 BEGIN\r\n702-11\r\n702-5\r\n702 END\r\n",
        );
    }

    fn cancelled(&mut self) {
        self.expect(
            "CANCEL SELF",
            "213 OK\r\n703-12\r\n703-5\r\n703 CANCELED\r\n",
        );
    }
}

#[test]
fn refresh_recovers_after_missing_service_and_missing_english_voice() {
    let (worker, connect) = harness();
    worker.refresh();
    assert!(matches!(
        wait(&worker),
        Fact::SpeechReady {
            state: AudioState {
                reason: Some(Reason::EngineUnavailable),
                ..
            }
        }
    ));
    let mut first = Server::pair(&connect);
    worker.refresh();
    first.voice("249-German\tde\tnone\r\n249 OK\r\n");
    assert!(matches!(
        wait(&worker),
        Fact::SpeechReady {
            state: AudioState {
                reason: Some(Reason::NoOfflineVoice),
                ..
            }
        }
    ));
    let mut server = Server::pair(&connect);
    worker.refresh();
    server.ready();
    assert!(matches!(
        wait(&worker),
        Fact::SpeechReady {
            state: AudioState {
                status: Readiness::Ready,
                reason: None,
                ..
            }
        }
    ));
    assert!(worker.speak(speech(1), Instant::now()).is_none());
    server.play();
    assert!(matches!(
        worker.speak(speech(2), Instant::now()),
        Some(Fact::SpeechFinished {
            id: 2,
            outcome: Outcome::Interrupted
        })
    ));
    worker.cancel(2);
    server.0.get_mut().write_all(b"702-1").unwrap();
    thread::sleep(Duration::from_millis(60));
    assert!(worker.drain().is_empty());
    server
        .0
        .get_mut()
        .write_all(b"2\r\n702-5\r\n702 END\r\n")
        .unwrap();
    assert!(matches!(
        wait(&worker),
        Fact::SpeechFinished {
            id: 1,
            outcome: Outcome::Finished
        }
    ));
}

#[test]
fn cancelled_client_does_not_complete_replacement_and_shutdown_stops_playback() {
    let (worker, connect) = harness();
    let mut first = Server::pair(&connect);
    assert!(worker.speak(speech(1), Instant::now()).is_none());
    first.ready();
    first.play();
    worker.cancel(1);
    let mut next = Server::pair(&connect);
    assert!(worker.speak(speech(2), Instant::now()).is_none());
    first.cancelled();
    next.ready();
    next.play();
    assert!(worker.drain().is_empty());
    let stopping = thread::spawn(move || drop(worker));
    next.cancelled();
    stopping.join().unwrap();
}

#[test]
fn expired_and_stalled_speech_cannot_replay() {
    let (worker, connect) = harness();
    let mut request = speech(1);
    request.expires_at_ms = 0;
    assert!(matches!(
        worker.speak(request.clone(), Instant::now()),
        Some(Fact::SpeechFinished { id: 1, .. })
    ));
    let mut server = Server::pair(&connect);
    request.expires_at_ms = 350;
    assert!(worker.speak(request, Instant::now()).is_none());
    server.ready();
    server.play();
    server.cancelled();
    assert!(matches!(
        wait(&worker),
        Fact::SpeechFinished {
            id: 1,
            outcome: Outcome::Interrupted
        }
    ));
}

#[test]
fn interrupted_and_broken_sessions_release_slot() {
    let (worker, connect) = harness();
    let mut server = Server::pair(&connect);
    assert!(worker.speak(speech(1), Instant::now()).is_none());
    server.ready();
    server.play();
    server
        .0
        .get_mut()
        .write_all(b"704-12\r\n704-5\r\n704 PAUSED\r\n")
        .unwrap();
    server.cancelled();
    assert!(matches!(
        wait(&worker),
        Fact::SpeechFinished {
            id: 1,
            outcome: Outcome::Interrupted
        }
    ));
    for response in ["250-bad\r\n251 INVALID\r\n".to_owned(), "y".repeat(4097)] {
        let mut bad = Server::pair(&connect);
        worker.refresh();
        bad.expect("SET SELF CLIENT_NAME user:float-view:main", &response);
        assert!(matches!(
            wait(&worker),
            Fact::SpeechReady {
                state: AudioState {
                    status: Readiness::Unavailable,
                    ..
                }
            }
        ));
    }
}
