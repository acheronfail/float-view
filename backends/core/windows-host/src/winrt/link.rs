//! One generation owns all its OS objects, a notification queue and at most
//! one pending operation. Dropping it cancels the current await and detaches
//! callbacks. Nothing can complete against the next generation.
use super::{ACCESS_DENIED, Task, UART, complete, poll};
use crate::transport::{self, AddressKind, Peer};
use float_view_backend_service::{
    ble::{Profile, WriteMode},
    os::{Fact, LinkState},
};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use windows::{
    Devices::Bluetooth::{
        BluetoothAddressType, BluetoothCacheMode, BluetoothConnectionStatus, BluetoothLEDevice,
        BluetoothLEPreferredConnectionParameters, BluetoothLEPreferredConnectionParametersRequest,
        GenericAttributeProfile::*,
    },
    Foundation::TypedEventHandler,
    Storage::Streams::{DataReader, DataWriter},
    core::{Error, GUID, IInspectable, Result},
};

const RX: GUID = GUID::from_u128(0x6e400002_b5a3_f393_e0a9_e50e24dcca9e);
const TX: GUID = GUID::from_u128(0x6e400003_b5a3_f393_e0a9_e50e24dcca9e);

fn success(status: GattCommunicationStatus) -> Result<()> {
    match status {
        GattCommunicationStatus::Success => Ok(()),
        GattCommunicationStatus::AccessDenied => Err(Error::from(ACCESS_DENIED)),
        _ => Err(Error::empty()),
    }
}

struct Device(BluetoothLEDevice);
impl Drop for Device {
    fn drop(&mut self) {
        let _ = self.0.Close();
    }
}
struct Service(GattDeviceService);
impl Drop for Service {
    fn drop(&mut self) {
        let _ = self.0.Close();
    }
}

struct Uart {
    profile: Profile,
    rx: GattCharacteristic,
    tx: GattCharacteristic,
    value_token: Option<i64>,
    status_token: i64,
    throughput: Option<BluetoothLEPreferredConnectionParametersRequest>,
    _service: Service,
    device: Device,
}

impl Drop for Uart {
    fn drop(&mut self) {
        if let Some(token) = self.value_token.take() {
            let _ = self.tx.RemoveValueChanged(token);
        }
        if let Some(request) = self.throughput.take() {
            let _ = request.Close();
        }
        let _ = self
            .device
            .0
            .RemoveConnectionStatusChanged(self.status_token);
    }
}

async fn discover(peer: Peer, failed: Arc<AtomicBool>) -> Result<Uart> {
    let kind = match peer.kind {
        AddressKind::Public => BluetoothAddressType::Public,
        AddressKind::Random => BluetoothAddressType::Random,
        AddressKind::Unspecified => BluetoothAddressType::Unspecified,
    };
    // An uncached service request establishes the connection even when the
    // device is unpaired. Leave MaintainConnection off: the shared service
    // owns disconnect, deadlines and reconnect decisions.
    let open = if kind == BluetoothAddressType::Unspecified {
        BluetoothLEDevice::FromBluetoothAddressAsync(peer.address)?
    } else {
        BluetoothLEDevice::FromBluetoothAddressWithBluetoothAddressTypeAsync(peer.address, kind)?
    };
    let device = Device(complete(open).await?);
    // Some unpaired peripherals fail UUID-filtered WinRT discovery with
    // ERROR_BAD_COMMAND. Enumerate once per level and match UUIDs locally.
    let services = complete(
        device
            .0
            .GetGattServicesWithCacheModeAsync(BluetoothCacheMode::Uncached)?,
    )
    .await?;
    success(services.Status()?)?;
    let list = services.Services()?;
    let mut found = None;
    for i in 0..list.Size()?.min(128) {
        let item = Service(list.GetAt(i)?);
        if item.0.Uuid()? == UART {
            found = Some(item);
            break;
        }
    }
    let service = found.ok_or_else(Error::empty)?;
    let chars = complete(
        service
            .0
            .GetCharacteristicsWithCacheModeAsync(BluetoothCacheMode::Uncached)?,
    )
    .await?;
    success(chars.Status()?)?;
    let list = chars.Characteristics()?;
    let (mut rx, mut tx) = (None, None);
    for i in 0..list.Size()?.min(128) {
        let item = list.GetAt(i)?;
        match item.Uuid()? {
            RX => rx = Some(item),
            TX => tx = Some(item),
            _ => {}
        }
    }
    let rx = rx.ok_or_else(Error::empty)?;
    let tx = tx.ok_or_else(Error::empty)?;
    let flags = rx.CharacteristicProperties()?;
    let pdu = service
        .0
        .Session()
        .and_then(|session| session.MaxPduSize())
        .unwrap_or(23);
    let profile = transport::profile(
        tx.CharacteristicProperties()?
            .contains(GattCharacteristicProperties::Notify),
        flags.contains(GattCharacteristicProperties::Write),
        flags.contains(GattCharacteristicProperties::WriteWithoutResponse),
        pdu,
    );
    let status_token = device.0.ConnectionStatusChanged(&TypedEventHandler::<
        BluetoothLEDevice,
        IInspectable,
    >::new(move |sender, _| {
        if sender.ok().and_then(BluetoothLEDevice::ConnectionStatus)
            != Ok(BluetoothConnectionStatus::Connected)
        {
            failed.store(true, Ordering::Release);
        }
        Ok(())
    }))?;
    let uart = Uart {
        profile,
        rx,
        tx,
        value_token: None,
        status_token,
        // Long connection intervals can stall fragmented replies past the
        // shared deadlines. Older Windows versions may lack this optional
        // hint. Scope it to this connection and keep the system default if denied.
        throughput: BluetoothLEPreferredConnectionParameters::ThroughputOptimized()
            .and_then(|params| device.0.RequestPreferredConnectionParameters(&params))
            .ok(),
        _service: service,
        device,
    };
    if uart.device.0.ConnectionStatus()? != BluetoothConnectionStatus::Connected {
        return Err(Error::empty());
    }
    Ok(uart)
}

fn bytes(args: &GattValueChangedEventArgs) -> Result<Vec<u8>> {
    let buffer = args.CharacteristicValue()?;
    let length = buffer.Length()? as usize;
    if !(1..=512).contains(&length) {
        return Err(Error::empty());
    }
    let mut bytes = vec![0; length];
    DataReader::FromBuffer(&buffer)?.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

async fn enable(tx: GattCharacteristic) -> Result<()> {
    success(
        complete(tx.WriteClientCharacteristicConfigurationDescriptorAsync(
            GattClientCharacteristicConfigurationDescriptorValue::Notify,
        )?)
        .await?,
    )
}

async fn send(rx: GattCharacteristic, mode: WriteMode, bytes: Vec<u8>) -> Result<()> {
    let writer = DataWriter::new()?;
    writer.WriteBytes(&bytes)?;
    let option = match mode {
        WriteMode::WithResponse => GattWriteOption::WriteWithResponse,
        WriteMode::WithoutResponse => GattWriteOption::WriteWithoutResponse,
    };
    success(complete(rx.WriteValueWithOptionAsync(&writer.DetachBuffer()?, option)?).await?)
}

enum Completion {
    Open(Result<Uart>),
    Subscribe(u64, Result<()>),
    Write(u64, WriteMode, Result<()>),
}

pub enum Failure {
    Denied,
    Lost(LinkState),
}

pub struct Link {
    pub generation: u64,
    pending: Option<Task<Completion>>,
    uart: Option<Uart>,
    sender: Option<transport::Sender>,
    incoming: transport::Incoming,
    ready: bool,
}

impl Link {
    pub fn connect(generation: u64, peer: Peer) -> Self {
        let (sender, incoming) = transport::channel();
        let failed = incoming.failed.clone();
        Self {
            generation,
            pending: Some(Box::pin(async move {
                Completion::Open(discover(peer, failed).await)
            })),
            uart: None,
            sender: Some(sender),
            incoming,
            ready: false,
        }
    }

    pub fn subscribe(&mut self, operation: u64) -> Vec<Fact> {
        let generation = self.generation;
        let failed = || {
            vec![Fact::Notifications {
                generation,
                operation,
                success: false,
            }]
        };
        let (Some(uart), Some(sender)) = (&mut self.uart, self.sender.take()) else {
            return failed();
        };
        let tx = uart.tx.clone();
        let Ok(token) = tx.ValueChanged(&TypedEventHandler::<
            GattCharacteristic,
            GattValueChangedEventArgs,
        >::new(move |_, args| {
            sender.deliver(args.ok().and_then(bytes).ok());
            Ok(())
        })) else {
            return failed();
        };
        uart.value_token = Some(token);
        self.pending = Some(Box::pin(async move {
            Completion::Subscribe(operation, enable(tx).await)
        }));
        Vec::new()
    }

    pub fn write(&mut self, operation: u64, mode: WriteMode, bytes: Vec<u8>) -> Vec<Fact> {
        let Some(uart) = self
            .uart
            .as_ref()
            .filter(|_| self.ready && self.pending.is_none())
        else {
            return transport::write_result(self.generation, operation, mode, false);
        };
        let rx = uart.rx.clone();
        self.pending = Some(Box::pin(async move {
            Completion::Write(operation, mode, send(rx, mode, bytes).await)
        }));
        Vec::new()
    }

    pub fn poll(&mut self) -> std::result::Result<Vec<Fact>, Failure> {
        let generation = self.generation;
        if self.incoming.failed.load(Ordering::Acquire) {
            return Err(Failure::Lost(LinkState::Disconnected));
        }
        let mut facts = Vec::new();
        match poll(&mut self.pending) {
            Some(
                Completion::Open(Err(e))
                | Completion::Subscribe(_, Err(e))
                | Completion::Write(_, _, Err(e)),
            ) if e.code() == ACCESS_DENIED => return Err(Failure::Denied),
            Some(Completion::Open(Ok(uart))) => {
                facts.push(Fact::Profile {
                    generation,
                    operation: generation,
                    profile: uart.profile,
                });
                self.uart = Some(uart);
            }
            Some(Completion::Open(Err(_))) => return Err(Failure::Lost(LinkState::Failed)),
            Some(Completion::Subscribe(operation, result)) => {
                self.ready = result.is_ok();
                facts.push(Fact::Notifications {
                    generation,
                    operation,
                    success: self.ready,
                });
            }
            Some(Completion::Write(operation, mode, result)) => {
                facts.extend(transport::write_result(
                    generation,
                    operation,
                    mode,
                    result.is_ok(),
                ));
            }
            None => {}
        }
        if self.ready {
            facts.extend(
                self.incoming
                    .messages
                    .try_iter()
                    .take(32)
                    .map(|bytes| Fact::Bytes { generation, bytes }),
            );
        }
        Ok(facts)
    }
}
