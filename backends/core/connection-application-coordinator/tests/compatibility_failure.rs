mod support;
use float_view_connection_application_coordinator::{
    Command, ConnectionApplicationCoordinator, Effect, Phase, discovery::IssueCode,
};
use support::*;

#[test]
fn stable_suffix_artifact_normalizes_and_prerelease_identity_is_preserved() {
    for suffix in ["", "0", "beta2", "0-beta2", "00", "1"] {
        let mut c = ConnectionApplicationCoordinator::default();
        c.apply(Command::Begin(begin_facts(10))).unwrap();
        receive(&mut c, motor_payload(7), 20);
        let mut info = selectable_info_payload();
        info[28..48].fill(0);
        info[28..28 + suffix.len()].copy_from_slice(suffix.as_bytes());
        let effects = receive(&mut c, info, 30);
        let snapshot = c.snapshot();
        if matches!(suffix, "" | "0" | "beta2") {
            assert_eq!(snapshot.phase, Phase::AwaitingActivation);
            assert_eq!(
                snapshot
                    .awaiting_activation
                    .unwrap()
                    .refloat_version
                    .to_string(),
                if suffix == "beta2" {
                    "1.3.0-beta2"
                } else {
                    "1.3.0"
                }
            );
        } else {
            assert_eq!(snapshot.phase, Phase::Failed);
            assert_eq!(
                snapshot.discovery.issue.unwrap().code,
                IssueCode::UnsupportedRefloat
            );
            assert!(
                effects
                    .iter()
                    .all(|e| !matches!(e, Effect::Write(_) | Effect::PrepareActivation(_)))
            );
        }
    }
}

#[test]
fn rejected_identity_is_display_only_and_reset_discards_it() {
    let mut c = ConnectionApplicationCoordinator::default();
    c.apply(Command::Begin(begin_facts(10))).unwrap();
    receive(&mut c, motor_payload(7), 20);
    let mut info = selectable_info_payload();
    info[26..28].copy_from_slice(&[4, 1]);
    info[28..32].copy_from_slice(b"beta");
    let effects = receive(&mut c, info.clone(), 30);
    assert_eq!(c.snapshot().phase, Phase::Failed);
    assert_eq!(
        c.snapshot().reported_refloat_version.as_deref(),
        Some("1.4.1-beta")
    );
    assert_eq!(
        c.snapshot().discovery.issue.unwrap().code,
        IssueCode::UnsupportedRefloat
    );
    assert!(c.snapshot().awaiting_activation.is_none());
    assert!(
        effects
            .iter()
            .all(|e| !matches!(e, Effect::Write(_) | Effect::PrepareActivation(_)))
    );
    let previous_generation = c.snapshot().generation;
    c.apply(Command::Begin(begin_facts(40))).unwrap();
    assert!(c.snapshot().reported_refloat_version.is_none());
    c.apply(Command::Receive {
        generation: previous_generation,
        payload: info,
        now_ms: 41,
        observed_at_epoch_ms: 0,
    })
    .unwrap();
    assert!(c.snapshot().reported_refloat_version.is_none());
    receive(&mut c, motor_payload(7), 50);
    receive(&mut c, selectable_info_payload(), 60);
    assert_eq!(c.snapshot().phase, Phase::AwaitingActivation);
}

#[test]
fn absent_and_unreadable_info_do_not_claim_an_unsupported_version() {
    for malformed in [false, true] {
        let mut c = ConnectionApplicationCoordinator::default();
        c.apply(Command::Begin(begin_facts(10))).unwrap();
        let pending = receive(&mut c, motor_payload(7), 20);
        if malformed {
            receive(&mut c, vec![36, 101, 0, 2], 30);
        } else {
            c.apply(Command::DeadlineFired {
                generation: c.snapshot().generation,
                token: deadline(&pending),
                now_ms: 10_000,
            })
            .unwrap();
        }
        assert_eq!(c.snapshot().phase, Phase::Failed);
        assert!(c.snapshot().reported_refloat_version.is_none());
        assert_eq!(
            c.snapshot().discovery.issue.unwrap().code,
            if malformed {
                IssueCode::RefloatInfoInvalid
            } else {
                IssueCode::IdentificationTimeout
            }
        );
    }
}

fn future_info() -> Vec<u8> {
    let mut info = selectable_info_payload();
    info[5..12].copy_from_slice(b"Refloat");
    info[25..28].copy_from_slice(&[1, 4, 2]);
    info[28..33].copy_from_slice(b"beta1");
    info[52..56].copy_from_slice(&10_000_u32.to_be_bytes());
    info
}

#[test]
fn public_probe_rejects_bad_core_exchanges_and_preserves_reported_identity() {
    // Command 33, float32, state/speed/voltage, tick zero, ready, 2 km/h, 60 V.
    let request = [36, 101, 33, 1, 0, 0, 0x10, 0x42, 0, 0, 0, 0];
    let valid = [
        36, 101, 33, 1, 0, 0, 0x10, 0x42, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0x40, 0, 0, 0, 0x42,
        0x70, 0, 0,
    ];
    let mut wrong_echo = valid.to_vec();
    wrong_echo[7] ^= 1;
    let mut nonfinite = valid.to_vec();
    nonfinite[20..24].copy_from_slice(&f32::INFINITY.to_be_bytes());
    for reply in [
        Some(wrong_echo),
        Some(nonfinite),
        Some(valid[..27].to_vec()),
        Some([valid.as_slice(), &[0]].concat()),
        None,
    ] {
        let mut c = ConnectionApplicationCoordinator::default();
        c.apply(Command::Begin(begin_facts(10))).unwrap();
        receive(&mut c, motor_payload(7), 20);
        let probe = receive(&mut c, future_info(), 30);
        assert_eq!(write(&probe).payload, request);
        assert!(c.snapshot().awaiting_activation.is_none());
        assert!(!c.snapshot().limited_refloat);
        let effects = if let Some(reply) = reply {
            receive(&mut c, reply, 40)
        } else {
            c.apply(Command::DeadlineFired {
                generation: c.snapshot().generation,
                token: deadline(&probe),
                now_ms: 1_000,
            })
            .unwrap()
        };
        assert_eq!(c.snapshot().phase, Phase::Failed);
        assert_eq!(
            c.snapshot().reported_refloat_version.as_deref(),
            Some("1.4.2-beta1")
        );
        assert_eq!(
            c.snapshot().discovery.issue.unwrap().code,
            IssueCode::UnsupportedRefloat
        );
        assert!(
            effects
                .iter()
                .all(|effect| !matches!(effect, Effect::Write(_) | Effect::PrepareActivation(_)))
        );
    }
}

#[test]
fn public_probe_is_generation_owned_and_requires_complete_info_v2() {
    let mut c = ConnectionApplicationCoordinator::default();
    for (step, (offset, bad)) in [(3, 3), (4, 1), (5, b'X'), (12, 1), (55, 0), (60, 1)]
        .into_iter()
        .enumerate()
    {
        let now = 10 + 30 * step as u64;
        c.apply(Command::Begin(begin_facts(now))).unwrap();
        receive(&mut c, motor_payload(7), now + 10);
        let mut info = future_info();
        info[offset] = bad;
        let effects = receive(&mut c, info, now + 20);
        assert_eq!(c.snapshot().phase, Phase::Failed);
        assert!(
            effects
                .iter()
                .all(|effect| !matches!(effect, Effect::Write(_)))
        );
    }
    c.apply(Command::Begin(begin_facts(200))).unwrap();
    receive(&mut c, motor_payload(7), 210);
    let mut info = future_info();
    info[56] = 0xff; // Unknown capability bits grant no authority.
    let effects = receive(&mut c, info, 220);
    let stale = deadline(&effects);
    let generation = c.snapshot().generation;
    c.apply(Command::Begin(begin_facts(230))).unwrap();
    c.apply(Command::DeadlineFired {
        generation,
        token: stale,
        now_ms: 1_000,
    })
    .unwrap();
    assert!(c.snapshot().reported_refloat_version.is_none());
    assert!(!c.snapshot().limited_refloat);
    assert!(c.snapshot().awaiting_activation.is_none());
}
