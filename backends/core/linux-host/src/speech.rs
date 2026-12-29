//! Offline English voices through the local Speech Dispatcher service.
mod ssip;
#[cfg(test)]
mod tests;

use float_view_application_runtime_host::speech::Dispatcher;
use float_view_backend_service::announcements::Reason;

pub fn new() -> Dispatcher {
    let endpoint = ssip::Endpoint::local();
    start(move || endpoint.connect())
}

fn start(
    connect: impl Fn() -> std::io::Result<std::os::unix::net::UnixStream> + Send + 'static,
) -> Dispatcher {
    Dispatcher::start(move |current| {
        let socket = connect().map_err(|_| Reason::EngineUnavailable)?;
        ssip::Client::open(socket, current)
    })
}
