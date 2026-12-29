#![forbid(unsafe_code)]

#[cfg(target_os = "linux")]
mod bluez;
#[cfg(all(target_os = "linux", feature = "desktop"))]
mod desktop;
#[cfg(target_os = "linux")]
mod host;
#[cfg(target_os = "linux")]
mod location;
#[cfg(all(target_os = "linux", feature = "desktop"))]
mod notifications;
#[cfg(target_os = "linux")]
mod speech;

#[cfg(target_os = "linux")]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    host::run()
}

#[cfg(not(target_os = "linux"))]
fn main() {
    eprintln!("This host requires Linux and BlueZ.");
    std::process::exit(1);
}
