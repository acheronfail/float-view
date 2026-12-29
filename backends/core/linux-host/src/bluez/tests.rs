use super::*;
use dbus::arg::RefArg;

fn value(v: impl RefArg + 'static) -> Variant<Box<dyn RefArg>> {
    Variant(Box::new(v))
}

fn object(objects: &mut Objects, path: &'static str, interface: &str, properties: PropMap) {
    objects.insert(path.into(), HashMap::from([(interface.into(), properties)]));
}

#[test]
fn selects_a_powered_adapter_without_assuming_hci_zero() {
    let mut objects = Objects::new();
    assert_eq!(adapter(&objects), Err(Radio::Unsupported));
    object(
        &mut objects,
        "/hci2",
        ADAPTER,
        PropMap::from([("Powered".into(), value(false))]),
    );
    assert_eq!(adapter(&objects), Err(Radio::PoweredOff));
    object(
        &mut objects,
        "/hci7",
        ADAPTER,
        PropMap::from([("Powered".into(), value(true))]),
    );
    assert_eq!(&*adapter(&objects).unwrap(), "/hci7");
}

fn profile_objects(flags: &[&str]) -> Objects {
    let mut objects = Objects::new();
    object(
        &mut objects,
        "/service",
        SERVICE,
        PropMap::from([
            ("UUID".into(), value(UART.to_owned())),
            ("Device".into(), value(Object::from("/peer"))),
        ]),
    );
    for (path, uuid, flags) in [("/rx", RX, flags), ("/tx", TX, &["notify"][..])] {
        object(
            &mut objects,
            path,
            CHAR,
            PropMap::from([
                ("UUID".into(), value(uuid.to_owned())),
                ("Service".into(), value(Object::from("/service"))),
                (
                    "Flags".into(),
                    value(flags.iter().map(|f| f.to_string()).collect::<Vec<_>>()),
                ),
            ]),
        );
    }
    objects
}

#[test]
fn profile_preserves_both_write_options_and_validates_parents() {
    let mut objects = profile_objects(&["write-without-response"]);
    let profile = uart(&objects, "/peer").unwrap().profile;
    assert_eq!((profile.with_response, profile.without_response), (0, 20));
    assert!(profile.notify);
    assert!(uart(&objects, "/different").is_none());
    let rx = objects
        .get_mut(&Object::from("/rx"))
        .unwrap()
        .get_mut(CHAR)
        .unwrap();
    rx.insert("MTU".into(), value(247u16));
    rx.insert(
        "Flags".into(),
        value(vec![
            "write".to_owned(),
            "write-without-response".to_owned(),
        ]),
    );
    let profile = uart(&objects, "/peer").unwrap().profile;
    assert_eq!(
        (profile.with_response, profile.without_response),
        (244, 244)
    );
    let tx = objects
        .get_mut(&Object::from("/tx"))
        .unwrap()
        .get_mut(CHAR)
        .unwrap();
    tx.insert("Service".into(), value(Object::from("/other")));
    assert!(uart(&objects, "/peer").is_none());
}

#[test]
fn notifications_are_bounded_tagged_and_scoped_to_tx() {
    let uart = uart(&profile_objects(&["write"]), "/peer").unwrap();
    let mut props = PropMap::from([("Value".into(), value(vec![42u8; 8192]))]);
    assert!(uart.notification(7, "/other", &props).unwrap().is_none());
    assert!(
        matches!(uart.notification(7,"/tx",&props).unwrap(),Some(Fact::Bytes{generation:7,bytes}) if bytes==vec![42;8192])
    );
    props.insert("Value".into(), value(vec![0u8; 8193]));
    assert!(uart.notification(7, "/tx", &props).is_err());
    props.clear();
    props.insert("Notifying".into(), value(false));
    assert!(uart.notification(7, "/tx", &props).is_err());
}

#[test]
fn write_completions_distinguish_local_submission_and_acknowledgement() {
    for (mode, expected) in [
        (WriteMode::WithResponse, Progress::Acknowledged),
        (WriteMode::WithoutResponse, Progress::Available),
    ] {
        assert!(matches!(progress(5,9,mode,true).as_slice(),[
            Fact::WriteProgress{generation:5,operation:9,progress:Progress::Submitted},
            Fact::WriteProgress{generation:5,operation:9,progress:p}
        ] if *p==expected));
        assert!(matches!(
            progress(5, 9, mode, false).as_slice(),
            [Fact::WriteProgress {
                generation: 5,
                operation: 9,
                progress: Progress::Failed
            }]
        ));
    }
}
