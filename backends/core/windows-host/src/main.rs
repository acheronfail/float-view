//! The default executable is a desktop app. Explicit browser launches keep
//! the same process owner and OS adapter, with browser downloads instead.
#![cfg_attr(windows, windows_subsystem = "windows")]
#![deny(unsafe_op_in_unsafe_fn)]

#[cfg(windows)]
mod desktop;
#[cfg(windows)]
mod host;
#[cfg(windows)]
mod lifetime;
#[cfg(windows)]
mod location;
#[cfg(any(windows, test))]
mod navigation;
#[cfg(windows)]
mod notifications;
#[cfg(windows)]
mod speech;
#[cfg(any(windows, test))]
mod transport;
#[cfg(windows)]
mod winrt;

#[cfg(windows)]
fn main() {
    if let Err(error) = host::run() {
        if host::browser() || host::testing() {
            eprintln!("{error}");
        } else {
            desktop::error(&error.to_string());
        }
        std::process::exit(1);
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("This host requires Windows.");
    std::process::exit(1);
}
