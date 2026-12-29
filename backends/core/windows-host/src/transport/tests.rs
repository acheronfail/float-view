use super::*;

fn peer(address: u64) -> Peer {
    Peer {
        address,
        kind: AddressKind::Public,
    }
}

#[test]
fn identity_preserves_address_type_and_rejects_invalid_ids() {
    let mut ids = std::collections::BTreeSet::new();
    for kind in [
        AddressKind::Public,
        AddressKind::Random,
        AddressKind::Unspecified,
    ] {
        let p = Peer { kind, ..peer(1) };
        assert_eq!(Peer::parse(&p.id()), Some(p));
        assert!(ids.insert(p.id()));
    }
    for id in [
        "win-p-000000000000",
        "win-x-000000000012",
        "win-r-1",
        "win-p-+00000000001",
        "win-u-1000000000000",
        "other-p-123456789012",
    ] {
        assert!(Peer::parse(id).is_none());
    }
}

fn ad(address: u64, name: Option<&str>, uart: bool) -> Advertisement {
    Advertisement {
        peer: peer(address),
        name: name.map(str::to_owned),
        uart,
        rssi: -52,
    }
}

#[test]
fn scan_response_merges_only_with_recent_packets_from_same_watcher() {
    let mut scan = Discovery::default();
    let start = Instant::now();
    assert!(scan.receive(9, ad(0, None, true), start).is_none());
    assert!(scan.receive(9, ad(1 << 48, None, true), start).is_none());
    scan.receive(9, ad(1, None, true), start);
    let response = scan.receive(9, ad(1, Some("Board"), false), start);
    assert!(
        matches!(response,Some(Fact::Discovered{scan_id:9,ref device_id,name:Some(ref name),advertises_uart:true,rssi:Some(-52)}) if name=="Board" && *device_id==peer(1).id())
    );
    let other = Discovery::default().receive(10, ad(1, Some("bad\0name"), false), start);
    assert!(matches!(
        other,
        Some(Fact::Discovered {
            scan_id: 10,
            name: None,
            advertises_uart: false,
            ..
        })
    ));
    let expired = scan.receive(9, ad(1, None, false), start + Duration::from_secs(3));
    assert!(matches!(
        expired,
        Some(Fact::Discovered {
            name: None,
            advertises_uart: false,
            ..
        })
    ));
}

#[test]
fn discovery_limits_entries_and_drops_the_oldest() {
    let mut scan = Discovery::default();
    let now = Instant::now();
    for i in 1..=129 {
        scan.receive(1, ad(i, None, true), now + Duration::from_millis(i));
    }
    assert_eq!(scan.0.len(), 128);
    assert!(!scan.0.contains_key(&peer(1)));
}

#[test]
fn radio_and_access_are_distinct_from_location() {
    for radio in [
        Radio::Unauthorized,
        Radio::PoweredOff,
        Radio::Unsupported,
        Radio::PoweredOn,
        Radio::Unknown,
    ] {
        let facts = capabilities(radio);
        let [
            Fact::Permissions { observation },
            Fact::Bluetooth {
                radio: state,
                scan,
                connect,
            },
        ] = facts.as_slice()
        else {
            panic!()
        };
        assert!(observation.valid() && observation.scan_location_ready());
        assert_eq!(
            observation.bluetooth_service,
            (radio != Radio::Unknown).then_some(radio == Radio::PoweredOn)
        );
        assert_eq!(
            observation.bluetooth_supported,
            (radio != Radio::Unknown).then_some(radio != Radio::Unsupported)
        );
        assert_eq!(observation.location_services, None);
        assert_eq!(observation.location.access, Permission::Unknown);
        assert_eq!(scan, connect);
        assert_eq!(*scan == Permission::Unknown, radio == Radio::Unknown);
        assert_eq!(observation.rows(None).len(), 2);
        assert_eq!(
            *scan == Permission::Restricted,
            radio == Radio::Unauthorized
        );
        assert_eq!(*state, radio);
    }
}

#[test]
fn write_sizes_follow_pdu_and_properties() {
    let legacy = profile(true, false, true, 23);
    assert!(legacy.notify && legacy.service);
    assert_eq!((legacy.with_response, legacy.without_response), (0, 20));
    let both = profile(true, true, true, 247);
    assert_eq!((both.with_response, both.without_response), (244, 244));
    let limited = profile(false, true, false, 517);
    assert_eq!((limited.with_response, limited.without_response), (512, 0));
    assert!(!limited.notify);
    assert_eq!(profile(true, true, true, 1).with_response, 0);
}

#[test]
fn write_completions_preserve_operation_and_never_acknowledge_commands() {
    for (mode, last) in [
        (WriteMode::WithResponse, Progress::Acknowledged),
        (WriteMode::WithoutResponse, Progress::Available),
    ] {
        assert!(matches!(write_result(7,12,mode,true).as_slice(),[
            Fact::WriteProgress{generation:7,operation:12,progress:Progress::Submitted},
            Fact::WriteProgress{generation:7,operation:12,progress}
        ] if *progress==last));
        assert!(matches!(
            write_result(7, 12, mode, false).as_slice(),
            [Fact::WriteProgress {
                generation: 7,
                operation: 12,
                progress: Progress::Failed
            }]
        ));
    }
}

#[test]
fn callback_overflow_and_stale_senders_only_fail_the_original_stream() {
    let (old, rx) = channel();
    for byte in 0..128 {
        old.deliver(Some(vec![byte]));
    }
    assert!(!rx.failed.load(Ordering::Acquire));
    old.deliver(Some(vec![128]));
    assert!(rx.failed.load(Ordering::Acquire));
    assert!(rx.messages.try_iter().flatten().eq(0..128));
    drop(rx);
    let (new, rx) = channel();
    old.deliver(Some(vec![1]));
    new.deliver(Some(vec![2]));
    assert!(rx.messages.try_iter().eq([vec![2]]));
    assert!(!rx.failed.load(Ordering::Acquire));
    for bytes in [None, Some(vec![]), Some(vec![0; 513])] {
        let (sender, rx) = channel();
        sender.deliver(bytes);
        assert!(rx.failed.load(Ordering::Acquire));
        assert!(rx.messages.try_recv().is_err());
    }
}

#[test]
fn replacing_a_pending_operation_drops_its_guard_and_completes_once() {
    let (tx, rx) = mpsc::channel::<()>();
    let mut task: Option<Task<u64>> = Some(Box::pin(async move {
        let _guard = tx;
        std::future::pending().await
    }));
    assert_eq!(poll(&mut task), None);
    assert_eq!(rx.try_recv(), Err(mpsc::TryRecvError::Empty));
    task = Some(Box::pin(async { 42 }));
    assert_eq!(rx.try_recv(), Err(mpsc::TryRecvError::Disconnected));
    assert_eq!(poll(&mut task), Some(42));
    assert_eq!(poll(&mut task), None);
}
