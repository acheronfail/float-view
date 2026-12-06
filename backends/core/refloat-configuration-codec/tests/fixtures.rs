use std::path::{Path, PathBuf};

use float_view_refloat_configuration_codec::{
    ConfigurationValue, decode_qt_compressed, decode_qt_compressed_to_record, decode_schema_record,
    decode_value_record, decode_values, decode_values_to_record, encode_values,
    encode_values_from_records,
};

struct Release {
    version: &'static str,
    fingerprint: &'static str,
    signature: u32,
    fields: usize,
    groups: usize,
}

const RELEASES: &[Release] = &[
    Release {
        version: "1.0.0",
        fingerprint: "324e7f5ef1ea1b2038478af7e6f43c91d63ec06a6caf2907c5b7e6c812382ad9",
        signature: 0xf3d4_9d76,
        fields: 144,
        groups: 1,
    },
    Release {
        version: "1.0.1",
        fingerprint: "887e7b03c03304a2f8455e71b369b89830e8d6446a73aa598ab067ac81944526",
        signature: 0xf3d4_9d76,
        fields: 144,
        groups: 1,
    },
    Release {
        version: "1.1.0",
        fingerprint: "b5849e38371a65721bb48182048023d1c707012228554878ce263b1c49ee168f",
        signature: 0x00f1_c21b,
        fields: 156,
        groups: 2,
    },
    Release {
        version: "1.1.1",
        fingerprint: "b5849e38371a65721bb48182048023d1c707012228554878ce263b1c49ee168f",
        signature: 0x00f1_c21b,
        fields: 156,
        groups: 2,
    },
    Release {
        version: "1.1.2",
        fingerprint: "b5849e38371a65721bb48182048023d1c707012228554878ce263b1c49ee168f",
        signature: 0x00f1_c21b,
        fields: 156,
        groups: 2,
    },
    Release {
        version: "1.2.0",
        fingerprint: "2561e00a5b6694de0ac272bae077e06050cfc00cf4ba371bb1d5d9616e137f7e",
        signature: 0x90b7_a9ba,
        fields: 167,
        groups: 2,
    },
    Release {
        version: "1.2.1",
        fingerprint: "9b8979a36759810a7fa9c19d01534ed52ec9ed8ac4a2d3ab3aefc594ba3b93cc",
        signature: 0x90b7_a9ba,
        fields: 167,
        groups: 2,
    },
    Release {
        version: "1.2.2",
        fingerprint: "d7ca6a2c06ce5701858eebfaaf224e97e08a212d1dab60b664d268a90763eb39",
        signature: 0x90b7_a9ba,
        fields: 167,
        groups: 2,
    },
    Release {
        version: "1.2.3",
        fingerprint: "fa40717969d1d86b429d7c78b59144b8387b4850be83a72fd3c7cf15ffecd01c",
        signature: 0x90b7_a9ba,
        fields: 167,
        groups: 2,
    },
    Release {
        version: "1.3.0",
        fingerprint: "62681208dc609eb19420c89df65105f018499aa9f5741f295f00d62ea5a1bceb",
        signature: 0x191a_6c1b,
        fields: 172,
        groups: 2,
    },
    Release {
        version: "1.3.1-beta2",
        fingerprint: "6bc6bfa433f8205519bc931723e39252aa71c9f538a0ed7c200d688486c63e73",
        signature: 0x191a_6c1b,
        fields: 172,
        groups: 2,
    },
];

fn fixture_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/refloat-configuration")
}

fn read(path: impl AsRef<Path>) -> Vec<u8> {
    std::fs::read(path).expect("committed fixture must be readable")
}

#[test]
fn every_audited_schema_matches_exact_source_evidence() {
    let root = fixture_root();
    for release in RELEASES {
        let compressed = read(root.join(format!("schemas/{}.qcompress", release.version)));
        let schema = decode_qt_compressed(&compressed).expect("audited schema must decode");
        assert_eq!(
            schema.fingerprint, release.fingerprint,
            "{}",
            release.version
        );
        assert_eq!(
            schema.wire_signature, release.signature,
            "{}",
            release.version
        );
        assert_eq!(schema.fields.len(), release.fields, "{}", release.version);
        assert_eq!(schema.groups.len(), release.groups, "{}", release.version);
        let schema_record = decode_qt_compressed_to_record(&compressed).unwrap();
        assert_eq!(decode_schema_record(&schema_record), Ok(schema.clone()));
        assert_eq!(
            decode_qt_compressed(&compressed),
            Ok(schema.clone()),
            "{} is deterministic",
            release.version
        );

        let kp = schema
            .fields
            .iter()
            .find(|field| field.name == "kp")
            .expect("every release carries representative kp");
        assert_eq!(kp.long_name, "Angle P");
        assert_eq!(kp.default_value, ConfigurationValue::Decimal(20.0));
        assert_eq!(kp.minimum, Some(0.0));
        assert_eq!(kp.maximum, Some(40.0));
        assert_eq!(kp.scale, Some(10.0));
        assert_eq!(kp.editor_scale, 1.0);
        assert_eq!(
            schema
                .fields
                .iter()
                .find(|f| f.name == "ki")
                .unwrap()
                .numeric_wire_bounds(),
            Some((-0.32768, 0.32767))
        );
        assert_eq!(
            schema
                .fields
                .iter()
                .find(|f| f.name == "fault_adc_half_erpm")
                .unwrap()
                .numeric_wire_bounds(),
            Some((0.0, 65535.0))
        );
        assert!(!kp.edit_as_percentage);
        let brightness = schema
            .fields
            .iter()
            .find(|f| f.name == "leds.front.brightness")
            .unwrap();
        assert_eq!(brightness.editor_scale, 100.0);
        assert_eq!(brightness.precision, Some(0));
        assert_eq!(brightness.step, Some(5.0));
        assert!(!brightness.edit_as_percentage);
        assert!(
            schema
                .fields
                .iter()
                .find(|f| f.name == "tiltback_duty")
                .unwrap()
                .edit_as_percentage
        );
        assert!(!kp.description.contains("<p"));
        assert!(!kp.description.contains("</"));
        assert!(!kp.description.is_empty());
        let ki = schema
            .fields
            .iter()
            .find(|field| field.name == "ki")
            .unwrap();
        assert!(ki.description.contains("considered \"error\""));
        assert!(!ki.description.contains("&quot;"));
        for field in &schema.fields {
            assert!(
                !field.description.contains("white-space:"),
                "{}: {}",
                release.version,
                field.name
            );
        }
        if let Some(parking_brake) = schema
            .fields
            .iter()
            .find(|field| field.name == "parking_brake_mode")
        {
            assert!(
                parking_brake
                    .description
                    .starts_with("Parking Brake is a strong brake")
            );
            assert!(parking_brake.description.contains("\n\nPossible values:"));
            for choice in ["Always", "Idle", "Never"] {
                assert!(
                    parking_brake
                        .description
                        .contains(&format!("\n• {choice}:"))
                );
            }
        }
        assert_eq!(schema.groups[0].name, "General");
        assert!(!schema.groups[0].subgroups.is_empty());
    }

    assert_eq!(RELEASES[0].signature, RELEASES[1].signature);
    assert_ne!(RELEASES[0].fingerprint, RELEASES[1].fingerprint);
}

#[test]
fn every_audited_value_family_round_trips_exact_bytes() {
    let root = fixture_root();
    for release in RELEASES {
        let schema = decode_qt_compressed(&read(
            root.join(format!("schemas/{}.qcompress", release.version)),
        ))
        .expect("audited schema must decode");
        for kind in ["default", "current", "write", "readback"] {
            let bytes = read(root.join(format!("values/{}-{kind}.bin", release.version)));
            let values = decode_values(&bytes, &schema).unwrap_or_else(|error| {
                panic!("{} {kind} failed to decode: {error}", release.version)
            });
            assert_eq!(values.len(), release.fields, "{} {kind}", release.version);
            assert_eq!(
                encode_values(&values, &schema),
                Ok(bytes.clone()),
                "{} {kind}",
                release.version
            );
            let schema_record =
                float_view_refloat_configuration_codec::encode_schema_record(&schema)
                    .expect("audited schema record must encode");
            let value_record = decode_values_to_record(&schema_record, &bytes)
                .expect("audited values record must decode");
            assert_eq!(decode_value_record(&value_record), Ok(values));
            assert_eq!(
                encode_values_from_records(&schema_record, &value_record),
                Ok(bytes),
                "{} {kind} canonical record",
                release.version
            );
        }
    }
}

#[test]
fn complete_write_preserves_unchanged_decimal_values_with_binary_roundoff() {
    let root = fixture_root();
    for version in ["1.3.0", "1.3.1-beta2"] {
        let schema =
            decode_qt_compressed(&read(root.join(format!("schemas/{version}.qcompress")))).unwrap();
        let mut current = decode_values(
            &read(root.join(format!("values/{version}-current.bin"))),
            &schema,
        )
        .unwrap();
        // Representative values from the failed write: these are valid wire
        // decimals, but multiplying their f64 representation by 100 is inexact.
        for (name, number) in [
            ("kp2", 1.09),
            ("torquetilt_start_current", 18.1),
            ("ki_limit", 36.0),
        ] {
            current.iter_mut().find(|(key, _)| key == name).unwrap().1 =
                ConfigurationValue::Decimal(number);
        }
        let bytes = encode_values(&current, &schema).expect("current values must re-encode");
        assert_eq!(decode_values(&bytes, &schema), Ok(current.clone()));

        let mut draft = current;
        draft
            .iter_mut()
            .find(|(key, _)| key == "ki_limit")
            .unwrap()
            .1 = ConfigurationValue::Decimal(35.0);
        let bytes = encode_values(&draft, &schema).expect("unrelated edit must encode");
        assert_eq!(decode_values(&bytes, &schema), Ok(draft.clone()));
        let schema_record =
            float_view_refloat_configuration_codec::encode_schema_record(&schema).unwrap();
        let value_record = decode_values_to_record(&schema_record, &bytes).unwrap();
        assert_eq!(
            encode_values_from_records(&schema_record, &value_record),
            Ok(bytes)
        );
    }
}

#[test]
fn schema_profile_ignores_only_text_inside_the_two_parameter_leaves() {
    use flate2::{Compression, read::ZlibDecoder, write::ZlibEncoder};
    use float_view_refloat_configuration_codec::decode_schema_profile;
    use std::io::{Read, Write};

    fn pack(xml: &str) -> Vec<u8> {
        let mut encoder = ZlibEncoder::new(
            (xml.len() as u32).to_be_bytes().to_vec(),
            Compression::default(),
        );
        encoder.write_all(xml.as_bytes()).unwrap();
        encoder.finish().unwrap()
    }

    let fixture = std::fs::read(fixture_root().join("schemas/1.3.1-beta2.qcompress")).unwrap();
    let mut xml = String::new();
    ZlibDecoder::new(&fixture[4..])
        .read_to_string(&mut xml)
        .unwrap();
    let (baseline, key) = decode_schema_profile(&fixture).unwrap();
    assert_eq!(
        key,
        "8395e642dd9ed2f5edb95036534acb72b764ec350889ffd6beeb0454266f223b"
    );
    let cosmetic = xml.replacen(
        "<longName>Angle P</longName>",
        "<longName><![CDATA[Gain <P>]]>&amp; text</longName>",
        1,
    );
    assert_ne!(cosmetic, xml);
    let (schema, cosmetic_key) = decode_schema_profile(&pack(&cosmetic)).unwrap();
    assert_eq!(schema.wire_signature, baseline.wire_signature);
    assert_ne!(schema.fingerprint, baseline.fingerprint);
    assert_eq!(cosmetic_key, key);

    for (from, to) in [
        ("<maxLen>0</maxLen>", "<maxLen>5</maxLen>"),
        ("<longName>Angle P", "<longName xml:lang=\"fr\">Angle P"),
        ("<longName>Angle P", "<longName><!-- comment -->Angle P"),
        ("<cDefine></cDefine>", "<cDefine>PROTECTED</cDefine>"),
        ("    <Params>", "  <Params>"),
        ("<valString>RefloatConfig", "<valString>RefloatSettings"),
        ("<Grouping>", "<Grouping><!-- protected -->"),
    ] {
        let amended = xml.replacen(from, to, 1);
        assert_ne!(amended, xml, "{from}");
        let (schema, amended_key) = decode_schema_profile(&pack(&amended)).unwrap();
        assert_eq!(schema.wire_signature, baseline.wire_signature);
        assert_ne!(amended_key, key, "{from}");
    }

    let nested = xml.replacen("<longName>Angle P", "<longName><inner/>Angle P", 1);
    assert!(decode_schema_profile(&pack(&nested)).is_err());
}
