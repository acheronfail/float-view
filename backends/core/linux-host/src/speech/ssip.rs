//! The subset of Speech Synthesis Interface Protocol used by this host.
//! https://github.com/brailcom/speechd/blob/master/doc/ssip.texi
use float_view_backend_service::announcements::{Outcome, Reason, Speech};
use rustix::net::{self, AddressFamily, SocketAddrUnix, SocketFlags, SocketType};
use std::{
    env,
    io::{self, BufRead, BufReader, Read, Write},
    os::unix::net::UnixStream,
    path::PathBuf,
    process::{Command, Stdio},
    time::{Duration, Instant},
};

pub struct Endpoint {
    path: Option<PathBuf>,
    autospawn: bool,
}

impl Endpoint {
    pub fn local() -> Self {
        let default = env::var_os("XDG_RUNTIME_DIR")
            .or_else(|| env::var_os("XDG_CACHE_HOME"))
            .map(PathBuf::from)
            .or_else(|| env::var_os("HOME").map(|p| PathBuf::from(p).join(".cache")))
            .map(|p| p.join("speech-dispatcher/speechd.sock"));
        let address = env::var("SPEECHD_ADDRESS").unwrap_or_default();
        let path = match address.as_str() {
            "" => env::var_os("SPEECHD_SOCKET")
                .map(PathBuf::from)
                .or_else(|| default.clone()),
            "unix_socket" => default.clone(),
            address => address.strip_prefix("unix_socket:").map(PathBuf::from),
        };
        Self {
            autospawn: path == default,
            path: path.filter(|p| p.is_absolute()),
        }
    }

    pub fn connect(&self) -> io::Result<UnixStream> {
        let path = self.path.as_ref().ok_or(io::ErrorKind::NotFound)?;
        let addr = SocketAddrUnix::new(path)?;
        // A full Unix listen backlog must not leave the worker stuck at shutdown.
        let connect = || -> io::Result<UnixStream> {
            let fd = net::socket_with(
                AddressFamily::UNIX,
                SocketType::STREAM,
                SocketFlags::CLOEXEC | SocketFlags::NONBLOCK,
                None,
            )?;
            net::connect(&fd, &addr)?;
            let stream = UnixStream::from(fd);
            stream.set_nonblocking(false)?;
            Ok(stream)
        };
        match connect() {
            Err(err)
                if self.autospawn
                    && matches!(
                        err.kind(),
                        io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
                    ) =>
            {
                // --spawn respects the user's DisableAutoSpawn setting.
                let mut child = Command::new("speech-dispatcher")
                    .args(["--spawn", "--communication-method", "unix_socket"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()?;
                let start = Instant::now();
                while child.try_wait()?.is_none() {
                    if start.elapsed() >= Duration::from_secs(1) {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(io::ErrorKind::TimedOut.into());
                    }
                    std::thread::sleep(Duration::from_millis(20));
                }
                connect()
            }
            result => result,
        }
    }
}

type Result<T> = std::result::Result<T, Reason>;
const FAILED: Reason = Reason::EngineUnavailable;

pub struct Client(BufReader<UnixStream>);

struct Reply {
    code: u16,
    data: Vec<String>,
}

impl Reply {
    fn ok(&self) -> bool {
        (200..300).contains(&self.code)
    }

    fn id(&self) -> Result<u64> {
        self.data.first().and_then(|s| s.parse().ok()).ok_or(FAILED)
    }
}

fn english(language: &str) -> bool {
    language
        .split(['-', '_'])
        .next()
        .is_some_and(|s| s.eq_ignore_ascii_case("en"))
}

impl Client {
    pub fn open(socket: UnixStream, current: &dyn Fn() -> bool) -> Result<Self> {
        socket
            .set_read_timeout(Some(Duration::from_millis(30)))
            .map_err(|_| FAILED)?;
        socket
            .set_write_timeout(Some(Duration::from_millis(100)))
            .map_err(|_| FAILED)?;
        let mut client = Self(BufReader::new(socket));
        client.command("SET SELF CLIENT_NAME user:float-view:main", current)?;
        client.voice(current)?;
        for command in [
            "SET SELF SSML_MODE OFF",
            "SET SELF NOTIFICATION ALL ON",
            "SET SELF PRIORITY NOTIFICATION",
        ] {
            client.command(command, current)?;
        }
        Ok(client)
    }

    fn voice(&mut self, current: &dyn Fn() -> bool) -> Result<()> {
        // Generic plugins can forward text off-device. Only select known local engines.
        let mut modules = ["espeak-ng", "espeak", "rhvoice", "flite"];
        let preferred = self.request("GET OUTPUT_MODULE", current)?;
        let available = self.command("LIST OUTPUT_MODULES", current)?;
        modules.sort_by_key(|name| preferred.data.first().is_none_or(|s| s != name));
        let language = self.request("GET LANGUAGE", current)?;
        for module in modules {
            if !available.data.iter().any(|name| name == module)
                || !self
                    .request(&format!("SET SELF OUTPUT_MODULE {module}"), current)?
                    .ok()
            {
                continue;
            }
            let mut voices = self.request("LIST SYNTHESIS_VOICES en", current)?;
            if !voices.ok() || voices.data.is_empty() {
                voices = self.request("LIST SYNTHESIS_VOICES", current)?;
            }
            if !voices.ok()
                || !voices
                    .data
                    .iter()
                    .any(|line| line.split('\t').nth(1).is_some_and(english))
            {
                continue;
            }
            if !language.data.first().is_some_and(|s| english(s)) {
                self.command("SET SELF LANGUAGE en", current)?;
            }
            return Ok(());
        }
        Err(Reason::NoOfflineVoice)
    }

    fn cancel(&mut self, message: Option<u64>) {
        // Never use global STOP/CANCEL. Keep this session alive briefly for the
        // matching terminal event, or the acknowledgement if submission stalled.
        if self.0.get_mut().write_all(b"CANCEL SELF\r\n").is_err() {
            return;
        }
        let until = Instant::now() + Duration::from_millis(200);
        while let Ok(reply) = self.reply(&|| Instant::now() < until) {
            match reply.code {
                300..=599 => break,
                213 if message.is_none() => break,
                702 | 703 if message.is_some_and(|id| reply.id() == Ok(id)) => break,
                _ => (),
            }
        }
    }

    fn completion(&mut self, id: u64, current: &dyn Fn() -> bool) -> Result<Outcome> {
        loop {
            let event = self.reply(current)?;
            if event.id()? != id {
                continue;
            }
            match event.code {
                702 => return Ok(Outcome::Finished),
                703 | 704 => return Ok(Outcome::Interrupted),
                701 | 705 | 700 => (),
                _ => return Err(FAILED),
            }
        }
    }

    fn command(&mut self, text: &str, current: &dyn Fn() -> bool) -> Result<Reply> {
        let reply = self.request(text, current)?;
        reply.ok().then_some(reply).ok_or(FAILED)
    }

    fn request(&mut self, text: &str, current: &dyn Fn() -> bool) -> Result<Reply> {
        if !current() {
            return Err(FAILED);
        }
        self.0
            .get_mut()
            .write_all(format!("{text}\r\n").as_bytes())
            .map_err(|_| FAILED)?;
        self.reply(current)
    }

    fn reply(&mut self, current: &dyn Fn() -> bool) -> Result<Reply> {
        // Unfiltered voice lists can include thousands of eSpeak language variants.
        let mut remaining = 2 * 1024 * 1024;
        let mut data = Vec::new();
        let mut code = None;
        let mut line = Vec::new();
        while current() && data.len() < 32768 {
            match self
                .0
                .by_ref()
                .take((4097 - line.len()) as u64)
                .read_until(b'\n', &mut line)
            {
                Err(err)
                    if matches!(
                        err.kind(),
                        io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut
                    ) =>
                {
                    continue;
                }
                Err(_) | Ok(0) => return Err(FAILED),
                Ok(_) => (),
            }
            if line.len() > 4096 || line.len() > remaining || !line.ends_with(b"\r\n") {
                return Err(FAILED);
            }
            remaining -= line.len();
            let row = std::str::from_utf8(&line[..line.len() - 2]).map_err(|_| FAILED)?;
            let value = row
                .get(..3)
                .and_then(|s| s.parse::<u16>().ok())
                .ok_or(FAILED)?;
            if *code.get_or_insert(value) != value {
                return Err(FAILED);
            }
            match row.as_bytes().get(3) {
                Some(b' ') => return Ok(Reply { code: value, data }),
                Some(b'-') => data.push(row[4..].to_owned()),
                _ => return Err(FAILED),
            }
            line.clear();
        }
        Err(FAILED)
    }
}

impl float_view_application_runtime_host::speech::Voice for Client {
    fn play(&mut self, speech: &Speech, current: &dyn Fn() -> bool) -> Result<Outcome> {
        let volume = 2 * speech.volume.min(100) as i32 - 100;
        self.command(&format!("SET SELF VOLUME {volume}"), current)?;
        if self.command("SPEAK", current)?.code != 230 {
            return Err(FAILED);
        }
        let message = self
            .command(&format!("{}\r\n.", speech.phrase()), current)
            .and_then(|reply| {
                if reply.code == 225 {
                    reply.id()
                } else {
                    Err(FAILED)
                }
            });
        let result = message.and_then(|id| self.completion(id, current));
        if !matches!(result, Ok(Outcome::Finished)) {
            self.cancel(message.ok());
        }
        result
    }
}
