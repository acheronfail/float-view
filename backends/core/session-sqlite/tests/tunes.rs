mod support;
use float_view_session_sqlite::*;
use support::TestDirectory;

fn settings(value: f64) -> Vec<RecordedSetting> {
    vec![RecordedSetting {
        name: "kp".into(),
        label: "Gain".into(),
        value: RecordedValue::Number(value),
        scale: 1.,
        precision: Some(2),
        suffix: String::new(),
        choice: None,
    }]
}

#[test]
fn distinct_tunes_are_ordered_across_restart_and_snapshot_pages() {
    let dir = TestDirectory::new();
    let path = dir.file("tunes.db");
    let mut writer = SessionWriter::create(
        &path,
        SessionMetadata {
            expected_riding_persistence_ms: 100,
            expected_idle_persistence_ms: 1000,
            committed_at_epoch_ms: 1_000_000,
        },
    )
    .unwrap();
    writer.append_samples(&[support::sample(1, 5)]).unwrap();
    let first = writer.append_tune(10, 1_000_010, settings(3.5)).unwrap();
    writer.close().unwrap();
    let mut writer = SessionWriter::open(&path).unwrap();
    assert_eq!(
        writer.append_tune(12, 1_000_012, settings(3.5)).unwrap(),
        first
    );
    let second = writer.append_tune(12, 1_000_012, settings(4.)).unwrap();
    let third = writer.append_tune(12, 1_000_012, settings(3.5)).unwrap();
    assert_eq!(third.committed_event_count, first.committed_event_count + 2);
    assert!(writer.append_tune(11, 1_000_013, settings(6.)).is_err());
    assert!(
        writer
            .append_tune(14, 1_000_014, settings(f64::NAN))
            .is_err()
    );
    let mut duplicate = settings(1.);
    duplicate.extend(settings(2.));
    assert!(writer.append_tune(14, 1_000_014, duplicate).is_err());
    writer.close().unwrap();
    let mut reader = SessionReader::open(&path).unwrap();
    assert_eq!(reader.tune_count((&first).into()).unwrap(), 1);
    assert_eq!(reader.tune_count((&third).into()).unwrap(), 3);
    let (rows, more) = reader.tune_page((&third).into(), 12, 12, None, 1).unwrap();
    assert!(more);
    assert_eq!(rows[0].sequence, second.committed_event_sequence);
    let after = SampleKey {
        elapsed_ms: 12,
        sequence: rows[0].sequence,
    };
    let (rows, more) = reader
        .tune_page((&third).into(), 12, 12, Some(after), 1)
        .unwrap();
    assert!(!more);
    assert_eq!(rows[0].sequence, third.committed_event_sequence);
    assert!(rows[0].settings[0].value == RecordedValue::Number(3.5));
    drop(reader);
    rusqlite::Connection::open(&path)
        .unwrap()
        .execute(
            "UPDATE session_event SET details_json='{}' WHERE kind='tuneSnapshot'",
            [],
        )
        .unwrap();
    assert!(SessionReader::open(&path).is_err());
}
