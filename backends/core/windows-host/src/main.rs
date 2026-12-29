//! Browser host for Windows. All WinRT objects are scoped to this process.
#[cfg(any(windows, test))]
mod transport;
#[cfg(windows)]
mod winrt;

#[cfg(windows)]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use float_view_application_runtime_host::driver::Driver;
    use float_view_backend_service::Process;
    use float_view_loopback_server::{backend::Backend, protocol::Platform, server::Server};
    use std::{
        env, fs,
        path::PathBuf,
        sync::{
            Arc,
            atomic::{AtomicBool, Ordering},
        },
    };

    let _apartment = winrt::Apartment::enter()?;
    let parent = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or("LOCALAPPDATA must be an absolute path")?
        .join("FloatView");
    fs::create_dir_all(&parent)?;
    let root = parent.join("Sessions");
    let html = include_bytes!("../../../../frontend/build/index.html");
    let stop = Arc::new(AtomicBool::new(false));
    let signal = stop.clone();
    ctrlc::set_handler(move || signal.store(true, Ordering::Release))?;
    // The conformance runner owns the writer end of this pipe. Windows
    // process termination signals would skip normal service shutdown.
    if env::args_os()
        .nth(1)
        .is_some_and(|s| s == "--exit-on-stdin-close")
    {
        let stop = stop.clone();
        std::thread::spawn(move || {
            let _ = std::io::copy(&mut std::io::stdin(), &mut std::io::sink());
            stop.store(true, Ordering::Release);
        });
    }
    let process = Process::open(&root).map_err(|e| {
        format!("Cannot open Float View data ({e}). Check storage and whether another instance is running.")
    })?;
    let mut host = Driver::start(&process, &root, winrt::Bluetooth::default())?;
    let backend = Backend::with_service(process.service.clone());
    let server = Server::with_backend(Platform::Web, html, Arc::new(backend))
        .map_err(|e| format!("Cannot initialize server: {e:?}"))?;
    let port = server
        .start(0)
        .map_err(|e| format!("Cannot start server: {e:?}"))?;
    println!("http://127.0.0.1:{port}");
    let result = host.drive(&stop);
    let stopped = server.stop();
    drop(host);
    let shutdown = process.shutdown();
    result?;
    stopped.map_err(|_| "Listener shutdown failed")?;
    shutdown.map_err(|_| "Service shutdown failed")?;
    Ok(())
}

#[cfg(not(windows))]
fn main() {
    eprintln!("This host requires Windows.");
    std::process::exit(1);
}
