use super::UART;
use crate::transport::{AddressKind, Advertisement, Discovery, Peer};
use float_view_backend_service::os::{Fact, Radio};
use std::{
    sync::mpsc::{Receiver, sync_channel},
    time::Instant,
};
use windows::{
    Devices::Bluetooth::{Advertisement::*, BluetoothAddressType, BluetoothError},
    Foundation::TypedEventHandler,
    core::Result,
};

type Watcher = BluetoothLEAdvertisementWatcher;
type Received = BluetoothLEAdvertisementReceivedEventArgs;
type Stopped = BluetoothLEAdvertisementWatcherStoppedEventArgs;

pub struct Scan {
    id: u64,
    watcher: Watcher,
    received: i64,
    stopped: i64,
    packets: Receiver<Advertisement>,
    failure: Receiver<BluetoothError>,
    discovery: Discovery,
}

fn packet(event: &Received) -> Result<Advertisement> {
    let kind = match event
        .BluetoothAddressType()
        .unwrap_or(BluetoothAddressType::Unspecified)
    {
        BluetoothAddressType::Public => AddressKind::Public,
        BluetoothAddressType::Random => AddressKind::Random,
        _ => AddressKind::Unspecified,
    };
    let data = event.Advertisement()?;
    let services = data.ServiceUuids()?;
    let uart = (0..services.Size()?.min(128)).any(|i| services.GetAt(i) == Ok(UART));
    Ok(Advertisement {
        peer: Peer {
            address: event.BluetoothAddress()?,
            kind,
        },
        name: data
            .LocalName()
            .ok()
            .filter(|s| s.len() <= 128)
            .map(|s| s.to_string_lossy()),
        rssi: event.RawSignalStrengthInDBm()? as i32,
        uart,
    })
}

impl Scan {
    pub fn start(id: u64) -> Result<Self> {
        let watcher = Watcher::new()?;
        watcher.SetScanningMode(BluetoothLEScanningMode::Active)?;
        let (tx, packets) = sync_channel(128);
        let (err, failure) = sync_channel(1);
        // A fresh queue for every scan makes late callbacks harmless. Surplus
        // advertisements can be dropped; stop events have a dedicated slot.
        let received = watcher.Received(&TypedEventHandler::<Watcher, Received>::new(
            move |_, args| {
                if let Ok(ad) = args.ok().and_then(packet) {
                    let _ = tx.try_send(ad);
                }
                Ok(())
            },
        ))?;
        let stopped = watcher
            .Stopped(&TypedEventHandler::<Watcher, Stopped>::new(
                move |_, args| {
                    let _ = err.try_send(
                        args.ok()
                            .and_then(Stopped::Error)
                            .unwrap_or(BluetoothError::OtherError),
                    );
                    Ok(())
                },
            ))
            .inspect_err(|_| {
                let _ = watcher.RemoveReceived(received);
            })?;
        let scan = Self {
            id,
            watcher,
            received,
            stopped,
            packets,
            failure,
            discovery: Discovery::default(),
        };
        scan.watcher.Start()?;
        Ok(scan)
    }

    pub fn poll(&mut self) -> std::result::Result<Vec<Fact>, Radio> {
        if let Ok(error) = self.failure.try_recv() {
            return Err(match error {
                BluetoothError::DisabledByUser | BluetoothError::RadioNotAvailable => {
                    Radio::PoweredOff
                }
                BluetoothError::DisabledByPolicy | BluetoothError::ConsentRequired => {
                    Radio::Unauthorized
                }
                BluetoothError::NotSupported | BluetoothError::TransportNotSupported => {
                    Radio::Unsupported
                }
                _ => Radio::Unknown,
            });
        }
        let now = Instant::now();
        Ok(self
            .packets
            .try_iter()
            .take(32)
            .filter_map(|ad| self.discovery.receive(self.id, ad, now))
            .collect())
    }
}
impl Drop for Scan {
    fn drop(&mut self) {
        let _ = self.watcher.RemoveReceived(self.received);
        let _ = self.watcher.RemoveStopped(self.stopped);
        let _ = self.watcher.Stop();
    }
}
