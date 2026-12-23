mod support;

use float_view_connection_application_coordinator::{
    Command, ConnectionApplicationCoordinator, Diagnostic, Effect, Phase, TimerToken,
};
use float_view_controller_discovery::{IssueCode, Route, RoutingHint};
use support::*;

fn scanning(ids: &[u8]) -> ConnectionApplicationCoordinator {
    let mut coordinator = ConnectionApplicationCoordinator::default();
    coordinator.apply(Command::Begin(begin_facts(10))).unwrap();
    let mut gateway = gateway_payload(1);
    gateway[2] = 6; // VESC Express 6.06, matching the reported topology.
    receive(&mut coordinator, gateway, 20);
    let mut inventory = vec![62];
    inventory.extend_from_slice(ids);
    receive(&mut coordinator, inventory, 30);
    coordinator
}

fn expire(
    coordinator: &mut ConnectionApplicationCoordinator,
    effects: &[Effect],
    now_ms: u64,
) -> Vec<Effect> {
    coordinator
        .apply(Command::DeadlineFired {
            generation: coordinator.snapshot().generation,
            token: deadline(effects),
            now_ms,
        })
        .unwrap()
}

#[test]
fn duplicate_thor_reply_and_false_express_scan_entry_do_not_create_a_second_controller() {
    let mut coordinator = scanning(&[1, 2]);
    let identity = motor_payload(42);
    let verify_first = receive(&mut coordinator, identity.clone(), 40);
    assert_eq!(write(&verify_first).payload, [34, 1, 50, 0, 2, 0, 0]);
    // Duplicate firmware while the CAN ID read is pending cannot advance discovery.
    let before = coordinator.snapshot();
    receive(&mut coordinator, identity.clone(), 41);
    assert_eq!(coordinator.snapshot(), before);
    let second = receive(&mut coordinator, vec![50, 0, 2, 0, 0, 1], 42);
    assert_eq!(write(&second).payload, [34, 2, 0]);
    // The same physical identity arrives again after the false CAN 2 probe starts.
    let verify_second = receive(&mut coordinator, identity, 43);
    assert_eq!(write(&verify_second).payload, [34, 2, 50, 0, 2, 0, 0]);
    assert_eq!(coordinator.snapshot().discovery.candidates.len(), 0);
    // A delayed CAN 1 ID reply must not retire CAN 2's verification deadline.
    let before = coordinator.snapshot();
    let rejected = receive(&mut coordinator, vec![50, 0, 2, 0, 0, 1], 44);
    assert_eq!(
        rejected,
        [Effect::Diagnostic(Diagnostic::UnexpectedResponse)]
    );
    assert_eq!(coordinator.snapshot(), before);
    let finished = expire(&mut coordinator, &verify_second, 1_043);
    let snapshot = coordinator.snapshot();
    assert_eq!(snapshot.discovery.route, Some(Route::Can(1)));
    assert_eq!(snapshot.phase, Phase::Identifying);
    assert!(snapshot.discovery.candidates.is_empty());
    assert_eq!(snapshot.discovery.inventory.len(), 2); // Gateway plus one verified motor.
    assert_eq!(write(&finished).payload, [34, 1, 36, 101, 0, 2, 0]);
    assert!(finished.iter().all(|effect| !matches!(effect,
        Effect::StoreRoutingHint(value) if value.route == Route::Can(2)
    )));
}

#[test]
fn matching_names_and_versions_with_distinct_verified_routes_still_require_selection() {
    let mut coordinator = scanning(&[1, 2]);
    receive_can_motor(&mut coordinator, motor_payload(42), 1, 40);
    let verify_second = receive(&mut coordinator, motor_payload(43), 50);
    let before = coordinator.snapshot();
    receive(&mut coordinator, vec![50, 0, 2, 0, 0, 1], 51);
    assert_eq!(coordinator.snapshot(), before);
    receive(&mut coordinator, vec![50, 0, 2, 0, 0, 2], 52);
    let snapshot = coordinator.snapshot();
    assert_eq!(snapshot.phase, Phase::SelectingController);
    assert_eq!(
        snapshot
            .discovery
            .candidates
            .iter()
            .map(|v| v.can_id)
            .collect::<Vec<_>>(),
        [1, 2]
    );
    // A completed verification's deadline is harmless.
    let before = coordinator.snapshot();
    expire(&mut coordinator, &verify_second, 1_050);
    assert_eq!(coordinator.snapshot(), before);
}

#[test]
fn malformed_or_missing_route_proof_never_admits_a_controller() {
    for response in [
        None,
        Some(vec![50, 0, 2, 0]),
        Some(vec![50, 0, 0, 0, 0, 1]),
        Some(vec![50, 0, 2, 0, 0, 254]),
    ] {
        let mut coordinator = scanning(&[1]);
        let pending = receive(&mut coordinator, motor_payload(42), 40);
        if let Some(payload) = response {
            receive(&mut coordinator, payload, 41);
        } else {
            expire(&mut coordinator, &pending, 1_040);
        }
        let snapshot = coordinator.snapshot();
        assert_eq!(snapshot.phase, Phase::Failed);
        assert!(snapshot.discovery.selected.is_none());
        assert!(snapshot.discovery.candidates.is_empty());
        assert_eq!(snapshot.discovery.inventory.len(), 1);
    }
}

#[test]
fn preferred_route_cannot_bypass_verification_and_reset_discards_pending_identity() {
    let mut coordinator = ConnectionApplicationCoordinator::default();
    let mut facts = begin_facts(10);
    facts.preferred_controller_can_id = Some(2);
    coordinator.apply(Command::Begin(facts)).unwrap();
    receive(&mut coordinator, gateway_payload(1), 20);
    let pending = receive(&mut coordinator, motor_payload(42), 30);
    receive(&mut coordinator, vec![50, 0, 2, 0, 0, 1], 31);
    expire(&mut coordinator, &pending, 1_030);
    assert_eq!(coordinator.snapshot().phase, Phase::Failed);
    assert!(coordinator.snapshot().discovery.selected.is_none());

    let mut coordinator = scanning(&[1]);
    let pending = receive(&mut coordinator, motor_payload(42), 40);
    coordinator.apply(Command::Reset { now_ms: 41 }).unwrap();
    expire(&mut coordinator, &pending, 1_040);
    receive(&mut coordinator, vec![50, 0, 2, 0, 0, 1], 1_041);
    assert_eq!(coordinator.snapshot().phase, Phase::Disconnected);
    assert!(coordinator.snapshot().discovery.selected.is_none());
}

#[test]
fn every_supported_vesc_wire_version_accepts_the_exact_route_read() {
    for (major, minor) in [(6, 2), (6, 5), (6, 6), (7, 0)] {
        let mut coordinator = scanning(&[1]);
        let mut identity = motor_payload(42);
        identity[1] = major;
        identity[2] = minor;
        receive_can_motor(&mut coordinator, identity, 1, 40);
        assert_eq!(coordinator.snapshot().discovery.route, Some(Route::Can(1)));
    }
}

#[test]
fn repeated_duplicate_can_reads_publish_a_nonfatal_warning_and_reset_on_reconnect() {
    let mut coordinator = scanning(&[1, 2]);
    let motor = motor_payload(42);
    receive(&mut coordinator, motor.clone(), 40);
    for time in 41..50 {
        receive(&mut coordinator, motor.clone(), time);
    }
    assert!(!coordinator.snapshot().possible_can_id_conflict);
    let id = vec![50, 0, 2, 0, 0, 1];
    receive(&mut coordinator, id.clone(), 50);
    receive(&mut coordinator, id, 51);
    assert!(!coordinator.snapshot().possible_can_id_conflict);
    let motor = motor_payload(43);
    receive(&mut coordinator, motor.clone(), 60);
    let stale = coordinator
        .apply(Command::Receive {
            generation: float_view_connection_application_coordinator::Generation(0),
            payload: motor.clone(),
            now_ms: 61,
            observed_at_epoch_ms: 1_700_000_000_061,
        })
        .unwrap();
    assert_eq!(stale, vec![Effect::Diagnostic(Diagnostic::StaleEvent)]);
    assert!(!coordinator.snapshot().possible_can_id_conflict);
    let effects = receive(&mut coordinator, motor, 61);
    assert!(coordinator.snapshot().possible_can_id_conflict);
    assert_eq!(coordinator.snapshot().phase, Phase::Identifying);
    assert!(
        effects
            .iter()
            .any(|e| matches!(e, Effect::PublishState(s) if s.possible_can_id_conflict))
    );
    receive(&mut coordinator, vec![50, 0, 2, 0, 0, 2], 70);
    assert_eq!(coordinator.snapshot().phase, Phase::SelectingController);
    coordinator.apply(Command::Begin(begin_facts(100))).unwrap();
    assert!(!coordinator.snapshot().possible_can_id_conflict);
}

#[test]
fn booting_gateway_recovers_after_direct_and_learned_timeouts_and_bms_only_scan() {
    let mut c = ConnectionApplicationCoordinator::default();
    let mut facts = begin_facts(0);
    facts.routing_hint = Some(RoutingHint::new(3, [42; 12]).unwrap());
    let direct = c.apply(Command::Begin(facts)).unwrap();
    let generation = c.snapshot().generation;
    assert_eq!(write(&expire(&mut c, &direct, 2_009)).payload, [0]);
    let learned = receive(&mut c, gateway_payload(1), 2_070);
    assert_eq!(write(&learned).payload, [34, 3, 0]);
    assert_eq!(write(&expire(&mut c, &learned, 3_089)).payload, [62]);
    let first = receive(&mut c, vec![62, 10], 5_670);
    assert_eq!(write(&first).payload, [34, 10, 0]);
    let rescan = receive(&mut c, stock_bms_payload(), 5_730);
    assert_eq!(c.snapshot().phase, Phase::Identifying);
    assert!(c.snapshot().discovery.issue.is_none());
    assert!(!c.snapshot().discovery.inventory_complete);
    assert_eq!(write(&rescan).payload, [62]);
    assert!(rescan.iter().any(|e| matches!(
        e,
        Effect::ArmDeadline {
            timeout_ms: 4_270,
            ..
        }
    )));

    let second = receive(&mut c, vec![62, 3, 10], 8_310);
    assert_eq!(write(&second).payload, [34, 3, 0]);
    let bms = receive_can_motor(&mut c, motor_payload(42), 3, 8_520);
    assert_eq!(write(&bms).payload, [34, 10, 0]);
    let info = receive(&mut c, stock_bms_payload(), 8_580);
    assert_eq!(write(&info).payload, [34, 3, 36, 101, 0, 2, 0]);
    receive(&mut c, selectable_info_payload(), 8_640);
    let activation = c.snapshot().awaiting_activation.unwrap();
    assert_eq!(activation.selected.route, Route::Can(3));
    assert_eq!(activation.inventory.len(), 3);
    assert!(activation.inventory_complete);
    activate(&mut c, 8_650);
    assert_eq!(c.snapshot().generation, generation);
    assert_eq!(c.snapshot().phase, Phase::Ready);
}

#[test]
fn silent_preferred_motor_retries_only_its_configured_route_and_still_requires_proof() {
    let mut c = ConnectionApplicationCoordinator::default();
    let mut facts = begin_facts(0);
    facts.preferred_controller_can_id = Some(7);
    facts.routing_hint = Some(RoutingHint::new(7, [42; 12]).unwrap());
    c.apply(Command::Begin(facts)).unwrap();
    let first = receive(&mut c, gateway_payload(1), 20);
    assert_eq!(write(&first).payload, [34, 7, 0]);
    let second = expire(&mut c, &first, 1_020);
    assert_eq!(write(&second).payload, [34, 7, 0]);
    let third = expire(&mut c, &second, 2_020);
    assert_eq!(write(&third).payload, [34, 7, 0]);
    let info = receive_can_motor(&mut c, motor_payload(42), 7, 2_100);
    assert_eq!(write(&info).payload, [34, 7, 36, 101, 0, 2, 0]);
}

#[test]
fn rescan_cannot_outlive_the_startup_budget_or_cross_a_connection_reset() {
    let mut c = ConnectionApplicationCoordinator::default();
    c.apply(Command::Begin(begin_facts(0))).unwrap();
    receive(&mut c, gateway_payload(1), 20);
    let rescan = receive(&mut c, vec![62], 9_500);
    assert_eq!(write(&rescan).payload, [62]);
    let probe = receive(&mut c, vec![62, 1, 2], 9_900);
    assert!(probe.iter().any(|e| matches!(
        e,
        Effect::ArmDeadline {
            timeout_ms: 100,
            ..
        }
    )));
    let expired = expire(&mut c, &probe, 10_000);
    assert_eq!(c.snapshot().phase, Phase::Failed);
    assert_eq!(
        c.snapshot().discovery.issue.unwrap().code,
        IssueCode::IdentificationTimeout
    );
    assert!(c.snapshot().scheduler.in_flight.is_empty());
    assert!(expired.iter().all(|e| !matches!(e, Effect::Write(_))));

    c.apply(Command::Begin(begin_facts(11_000))).unwrap();
    receive(&mut c, gateway_payload(1), 11_020);
    let rescan = receive(&mut c, vec![62], 11_500);
    assert!(rescan.iter().any(|e| matches!(
        e,
        Effect::ReplaceTimer {
            token: TimerToken::GatewayRescan,
            interval_ms: 1_520
        }
    )));
    let generation = c.snapshot().generation;
    let reset = c.apply(Command::Reset { now_ms: 11_510 }).unwrap();
    assert!(reset.contains(&Effect::CancelTimer(TimerToken::GatewayRescan)));
    c.apply(Command::Begin(begin_facts(12_000))).unwrap();
    let before = c.snapshot();
    for stale in [
        Command::Receive {
            generation,
            payload: vec![62, 1],
            now_ms: 12_010,
            observed_at_epoch_ms: 1,
        },
        Command::TimerFired {
            generation,
            token: TimerToken::GatewayRescan,
            now_ms: 13_020,
        },
        Command::TimerFired {
            generation,
            token: TimerToken::Identification,
            now_ms: 21_000,
        },
    ] {
        assert_eq!(
            c.apply(stale).unwrap(),
            [Effect::Diagnostic(Diagnostic::StaleEvent)]
        );
        assert_eq!(c.snapshot(), before);
    }
}

fn fire(c: &mut ConnectionApplicationCoordinator, token: TimerToken, now_ms: u64) -> Vec<Effect> {
    c.apply(Command::TimerFired {
        generation: c.snapshot().generation,
        token,
        now_ms,
    })
    .unwrap()
}

#[test]
fn overall_timeout_cannot_restart_a_learned_or_configured_probe() {
    for (preferred, expected) in [
        (None, IssueCode::IdentificationTimeout),
        (Some(7), IssueCode::PreferredControllerUnavailable),
    ] {
        let mut c = ConnectionApplicationCoordinator::default();
        let mut facts = begin_facts(0);
        facts.routing_hint = Some(RoutingHint::new(7, [42; 12]).unwrap());
        facts.preferred_controller_can_id = preferred;
        let first = c.apply(Command::Begin(facts)).unwrap();
        expire(&mut c, &first, 2_000);
        let probe = receive(&mut c, gateway_payload(1), 9_500);
        assert_eq!(write(&probe).payload, [34, 7, 0]);
        let expired = fire(&mut c, TimerToken::Identification, 10_000);
        assert!(expired.contains(&Effect::CancelDeadline(deadline(&probe))));
        assert!(
            expired
                .iter()
                .all(|e| !matches!(e, Effect::Write(_) | Effect::ClearRoutingHint))
        );
        receive(&mut c, motor_payload(42), 10_001);
        let snapshot = c.snapshot();
        assert_eq!(snapshot.phase, Phase::Failed);
        assert_eq!(snapshot.discovery.issue.unwrap().code, expected);
        assert!(snapshot.discovery.active_probe_can_id.is_none());
        assert!(snapshot.scheduler.in_flight.is_empty());
    }
}

#[test]
fn fast_empty_scan_waits_once_and_accepts_a_late_motor() {
    let mut c = scanning(&[]);
    assert!(c.snapshot().scheduler.in_flight.is_empty());
    assert!(fire(&mut c, TimerToken::GatewayRescan, 2_019).is_empty());
    let retry = fire(&mut c, TimerToken::GatewayRescan, 2_020);
    assert_eq!(write(&retry).payload, [62]);
    assert!(fire(&mut c, TimerToken::GatewayRescan, 2_021).is_empty());
    receive(&mut c, vec![62, 1], 2_030);
    receive_can_motor(&mut c, motor_payload(42), 1, 2_040);
    receive(&mut c, legacy_info_payload(), 2_050);
    assert_eq!(c.snapshot().phase, Phase::AwaitingActivation);
}

#[test]
fn only_a_valid_selection_resumes_the_unused_identification_time() {
    let mut c = scanning(&[1, 2]);
    receive_can_motor(&mut c, motor_payload(41), 1, 40);
    let choice = receive_can_motor(&mut c, motor_payload(42), 2, 50);
    assert!(choice.contains(&Effect::CancelTimer(TimerToken::Identification)));
    assert!(fire(&mut c, TimerToken::Identification, 10_010).is_empty());
    let generation = c.snapshot().generation;
    assert!(
        c.apply(Command::SelectController {
            generation,
            can_id: 3,
            now_ms: 15_000
        })
        .is_err()
    );
    assert_eq!(c.snapshot().phase, Phase::SelectingController);
    let resumed = c
        .apply(Command::SelectController {
            generation,
            can_id: 2,
            now_ms: 20_000,
        })
        .unwrap();
    assert!(resumed.contains(&Effect::ReplaceTimer {
        token: TimerToken::Identification,
        interval_ms: 9_960
    }));
    assert_eq!(write(&resumed).deadline_monotonic_ms, 29_960);
    // The response reaches the queue before the timer, but the budget is spent.
    let late = receive(&mut c, legacy_info_payload(), 29_960);
    assert!(
        late.iter()
            .all(|e| !matches!(e, Effect::PrepareActivation(_) | Effect::Write(_)))
    );
    assert_eq!(
        c.snapshot().discovery.issue.unwrap().code,
        IssueCode::IdentificationTimeout
    );
    assert!(fire(&mut c, TimerToken::Identification, 29_961).is_empty());
}
