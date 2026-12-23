#[path = "../../session-sqlite/tests/support/mod.rs"]
mod support;
use float_view_product_store::{Error, ProductStore};
use float_view_refloat_telemetry_service::RideState;
use float_view_session_sqlite::{SessionReader, SessionWriter};
use rusqlite::Connection;
use support::{TestDirectory, sample};
fn setup() -> (TestDirectory, ProductStore, Vec<String>) {
    let dir = TestDirectory::new();
    let mut store = ProductStore::open(dir.path()).unwrap();
    store
        .update_settings(0, r#"{"minimumSessionDistance":0}"#)
        .unwrap();
    let board = store
        .ensure_board("local", None, Some(&[1; 12]), 0)
        .unwrap();
    let mut ids = Vec::new();
    for at in 1..=3 {
        let s = store
            .create_session(&board.saved_device_id, at, u64::MAX)
            .unwrap();
        let mut writer = SessionWriter::open(store.session_path(&s.session_id).unwrap()).unwrap();
        let samples: Vec<_> = (1..=100)
            .map(|i| {
                let mut s = sample(i, (i - 1) * 1000);
                s.ride_state = RideState::Riding;
                s.speed_kph = Some(36.);
                s
            })
            .collect();
        writer.append_samples(&samples).unwrap();
        writer.close().unwrap();
        store
            .close_session(&s.session_id, at + 100_000, "disconnect")
            .unwrap();
        ids.push(s.session_id);
    }
    ids.sort();
    (dir, store, ids)
}
#[test]
fn bounded_job_progress_survives_deleted_cursor_and_restart() {
    let (dir, mut store, ids) = setup();
    assert_eq!(
        store.begin_maintenance(None, 0, false, 1),
        Err(Error::InvalidInput)
    );
    assert_eq!(
        store.begin_maintenance(None, 301, false, 1),
        Err(Error::InvalidInput)
    );
    let preview = preview_all(&mut store);
    let job = store.confirm_batch(&preview, 10, 1).unwrap();
    assert_eq!(job.upper_session_id.as_ref(), ids.last());
    assert_eq!(
        store.begin_maintenance(None, 10, false, 1),
        Err(Error::Busy)
    );
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    assert!(matches!(store.next_maintenance_work(2), Err(Error::Busy)));
    assert!(matches!(store.lease_session(&ids[0]), Err(Error::Busy)));
    assert_eq!(store.delete_session(&ids[0]), Err(Error::Busy));
    let job = store.complete_maintenance_work(work.run(3), 4).unwrap();
    assert_eq!(job.completed_sessions, 1);
    assert_eq!(job.last_session_id.as_ref(), Some(&ids[0]));
    store.delete_session(&ids[0]).unwrap();
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    assert_eq!(
        store.maintenance().unwrap().unwrap().state,
        "awaitingResume"
    );
    assert!(store.next_maintenance_work(5).unwrap().is_none());
    assert!(store.resume_batch("stale").is_err());
    store.resume_batch(&job.operation_id).unwrap();
    assert!(store.resume_batch(&job.operation_id).is_err());
    while let Some(work) = store.next_maintenance_work(5).unwrap() {
        store.complete_maintenance_work(work.run(6), 7).unwrap();
    }
    let job = store.maintenance().unwrap().unwrap();
    assert_eq!(job.state, "completed");
    assert_eq!(job.completed_sessions, 3);
    for id in &ids[1..] {
        assert_eq!(store.session(id).unwrap().history_revision, 1);
    }
}
#[test]
fn reader_admission_and_cancellation_release_only_after_worker_exit() {
    let (_dir, mut store, ids) = setup();
    let reader = store.lease_session(&ids[0]).unwrap();
    let job = store
        .begin_maintenance(Some(&ids[0]), 10, false, 1)
        .unwrap();
    assert!(matches!(store.next_maintenance_work(2), Err(Error::Busy)));
    drop(reader);
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let cancellation = work.cancellation();
    store.cancel_maintenance(&job.operation_id, 3).unwrap();
    cancellation.cancel();
    assert!(matches!(store.lease_session(&ids[0]), Err(Error::Busy)));
    let job = store.complete_maintenance_work(work.run(4), 5).unwrap();
    assert_eq!(job.state, "cancelled");
    assert_eq!(job.completed_sessions, 0);
    assert_eq!(store.session(&ids[0]).unwrap().history_revision, 0);
    assert!(store.lease_session(&ids[0]).is_ok());
}
#[test]
fn cancellation_is_not_resurrected_after_process_restart() {
    let (dir, mut store, ids) = setup();
    let job = store
        .begin_maintenance(Some(&ids[0]), 300, false, 1)
        .unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    store.cancel_maintenance(&job.operation_id, 3).unwrap();
    drop(work);
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    assert_eq!(store.maintenance().unwrap().unwrap().state, "cancelled");
    assert!(store.next_maintenance_work(4).unwrap().is_none());
}
#[test]
fn committed_prune_replays_idempotently_after_catalog_failure() {
    let (dir, mut store, ids) = setup();
    store
        .begin_maintenance(Some(&ids[0]), 10, false, 1)
        .unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let cursor = store
        .sessions(None, 1, None, true)
        .unwrap()
        .next_cursor
        .unwrap();
    let completion = work.run(3);
    let path = dir.file(&format!("session-{}.sqlite", ids[0]));
    let marker = SessionReader::open(&path).unwrap().marker().unwrap();
    assert_eq!(marker.history_revision, 1);
    let catalog = Connection::open(dir.file("catalog.sqlite")).unwrap();
    catalog.execute_batch("CREATE TRIGGER fail_update BEFORE UPDATE ON session_catalog BEGIN SELECT RAISE(ABORT,'injected'); END").unwrap();
    assert!(store.complete_maintenance_work(completion, 4).is_err());
    let failure = store.maintenance().unwrap().unwrap();
    assert_eq!(failure.state, "failed");
    assert_eq!(failure.completed_sessions, 1);
    assert_eq!(failure.recovered_bytes, None);
    assert!(
        store
            .begin_maintenance(Some(&ids[1]), 10, false, 5)
            .is_err()
    );
    assert!(store.next_maintenance_work(6).unwrap().is_none());
    catalog.execute_batch("DROP TRIGGER fail_update").unwrap();
    drop(catalog);
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    assert!(store.sessions(None, 1, Some(&cursor), true).is_err());
    let job = store.maintenance().unwrap().unwrap();
    assert_eq!(job.state, "completed");
    assert_eq!(job.completed_sessions, 1);
    assert_eq!(job.skipped_sessions, 0);
    assert!(job.cleanup_pending);
    let work = store.next_cleanup_work(6000).unwrap().unwrap();
    let done = store
        .complete_maintenance_work(work.run(6001), 6002)
        .unwrap();
    assert!(!done.cleanup_pending);
    assert_eq!(done.completed_sessions, 1);
    assert_eq!(SessionReader::open(path).unwrap().marker().unwrap(), marker);
    assert!(store.next_maintenance_work(8).unwrap().is_none());
}
#[test]
fn preview_changes_no_session_data_and_new_job_rejects_active_sessions() {
    let (_dir, mut store, ids) = setup();
    let before = store.session(&ids[0]).unwrap();
    store.begin_maintenance(Some(&ids[0]), 10, true, 1).unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let job = store.complete_maintenance_work(work.run(3), 4).unwrap();
    assert!(job.retained_samples < before.stored_sample_count);
    assert_eq!(store.session(&ids[0]).unwrap(), before);
    assert!(store.next_maintenance_work(5).unwrap().is_none());
    let board = store.boards().unwrap().remove(0);
    let active = store
        .create_session(&board.saved_device_id, 1, u64::MAX)
        .unwrap();
    assert_eq!(
        store.begin_maintenance(Some(&active.session_id), 10, false, 6),
        Err(Error::ActiveSession)
    );
}

#[test]
fn clearing_app_data_resets_a_catalog_failure_along_with_the_job() {
    let (dir, mut store, ids) = setup();
    store
        .begin_maintenance(Some(&ids[0]), 10, false, 1)
        .unwrap();
    let db = Connection::open(dir.file("catalog.sqlite")).unwrap();
    db.execute_batch(
        "CREATE TRIGGER fail_start BEFORE INSERT ON session_maintenance_job
        BEGIN SELECT RAISE(ABORT,'injected'); END",
    )
    .unwrap();
    assert!(store.next_maintenance_work(2).unwrap().is_none());
    assert_eq!(store.maintenance().unwrap().unwrap().state, "failed");
    db.execute_batch("DROP TRIGGER fail_start").unwrap();
    store.clear_app_data().unwrap();
    assert!(store.maintenance().unwrap().is_none());
    store.begin_maintenance(None, 10, true, 3).unwrap();
}

#[test]
fn recorded_sample_totals_follow_scope_visibility_and_deleted_targets() {
    let (dir, mut store, ids) = setup();
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 0);
    let one = store.begin_maintenance(Some(&ids[0]), 10, true, 1).unwrap();
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 100);
    store.delete_session(&ids[0]).unwrap();
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 0);
    assert!(store.next_maintenance_work(2).unwrap().is_none());
    let cancelled = store.maintenance().unwrap().unwrap();
    assert_eq!(cancelled.operation_id, one.operation_id);
    assert_eq!(cancelled.state, "cancelled");
    store.begin_maintenance(None, 10, true, 3).unwrap();
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 200);
    let db = Connection::open(dir.file("catalog.sqlite")).unwrap();
    db.execute(
        "UPDATE session_catalog SET pending_delete=1 WHERE session_id=?",
        [&ids[1]],
    )
    .unwrap();
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 100);
    db.execute(
        "UPDATE session_catalog SET state='active' WHERE session_id=?",
        [&ids[2]],
    )
    .unwrap();
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 0);
}

fn large_session(store: &mut ProductStore) -> (String, std::path::PathBuf) {
    let board = store.boards().unwrap().remove(0);
    let session = store
        .create_session(&board.saved_device_id, 1, u64::MAX)
        .unwrap();
    let path = store.session_path(&session.session_id).unwrap();
    let mut writer = SessionWriter::open(&path).unwrap();
    for batch in 0..4 {
        let rows: Vec<_> = (1..=1000)
            .map(|i| {
                let sequence = batch * 1000 + i;
                let mut s = sample(sequence, (sequence - 1) * 100);
                s.ride_state = RideState::Riding;
                s.extensions = (0..35)
                    .map(|i| float_view_refloat_telemetry_service::ExtensionValue {
                        name: format!("field_{i:02}_{}", "x".repeat(50)),
                        value: 1.23456789,
                    })
                    .collect();
                s
            })
            .collect();
        writer.append_samples(&rows).unwrap();
    }
    writer.close().unwrap();
    store
        .close_session(&session.session_id, 400_000, "disconnect")
        .unwrap();
    (session.session_id, path)
}

#[test]
fn prune_reclaims_more_than_one_batch_and_preserves_unrelated_records() {
    let (_dir, mut store, _) = setup();
    let (id, path) = large_session(&mut store);
    let db = Connection::open(&path).unwrap();
    db.execute(
        "INSERT INTO session_diagnostic(record_json) VALUES ('{}')",
        [],
    )
    .unwrap();
    drop(db);
    let before = store.session_storage_bytes(&id).unwrap();
    store.begin_maintenance(Some(&id), 300, false, 1).unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let status = work.cancellation();
    let mut announced = false;
    let completion = work.run_with_reclaiming(3, || {
        announced = true;
        assert!(status.reclaiming());
        let db = Connection::open(&path).unwrap();
        let free: u64 = db
            .query_row("PRAGMA freelist_count", [], |r| r.get(0))
            .unwrap();
        assert!(free > 256, "fixture must require multiple cleanup batches");
    });
    assert!(announced);
    let job = store.complete_maintenance_work(completion, 4).unwrap();
    assert_eq!(job.completed_sessions, 1);
    let db = Connection::open(&path).unwrap();
    let free: u64 = db
        .query_row("PRAGMA freelist_count", [], |r| r.get(0))
        .unwrap();
    assert_eq!(free, 0);
    assert!(before - std::fs::metadata(&path).unwrap().len() > 1024 * 1024);
    assert_eq!(
        job.recovered_bytes,
        Some(before - store.session_storage_bytes(&id).unwrap())
    );
    assert_eq!(
        db.query_row("SELECT COUNT(*) FROM session_diagnostic", [], |r| r
            .get::<_, u64>(0))
            .unwrap(),
        1
    );
    assert_eq!(
        db.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
            .unwrap(),
        "ok"
    );
    assert_eq!(
        store.session(&id).unwrap().stored_sample_count,
        job.retained_samples
    );
}

#[test]
fn cancelled_cleanup_keeps_prune_and_restart_finishes_without_pruning_twice() {
    let (dir, mut store, _) = setup();
    let (id, path) = large_session(&mut store);
    store.begin_maintenance(Some(&id), 300, false, 1).unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let status = work.cancellation();
    let completion = work.run_with_reclaiming(3, || status.cancel());
    let marker = SessionReader::open(&path).unwrap().marker().unwrap();
    assert_eq!(marker.history_revision, 1);
    assert!(marker.stored_sample_count < marker.recorded_sample_count);
    let job = store.complete_maintenance_work(completion, 4).unwrap();
    assert_eq!(job.state, "cancelled");
    assert_eq!(job.completed_sessions, 1);
    assert_eq!(job.total_sessions, Some(1));
    assert!(job.cleanup_pending);
    let db = Connection::open(&path).unwrap();
    assert!(
        db.query_row("PRAGMA freelist_count", [], |r| r.get::<_, u64>(0))
            .unwrap()
            > 256
    );
    drop(db);
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    assert!(store.next_cleanup_work(7).unwrap().is_none());
    let work = store.next_cleanup_work(5004).unwrap().unwrap();
    let job = store
        .complete_maintenance_work(work.run(5005), 5006)
        .unwrap();
    assert_eq!(job.state, "cancelled");
    assert_eq!(job.completed_sessions, 1);
    assert!(!job.cleanup_pending);
    assert!(!job.cleanup_incomplete);
    assert!(job.recovered_bytes.unwrap() > 0);
    assert_eq!(
        SessionReader::open(&path).unwrap().marker().unwrap(),
        marker
    );
    let db = Connection::open(&path).unwrap();
    assert_eq!(
        db.query_row("PRAGMA freelist_count", [], |r| r.get::<_, u64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn stalled_cleanup_stops_after_three_automatic_attempts() {
    let (_dir, mut store, _) = setup();
    let (id, path) = large_session(&mut store);
    // A database unable to reclaim its free pages must fail promptly rather
    // than loop indefinitely or silently claim successful cleanup.
    let db = Connection::open(&path).unwrap();
    db.execute_batch("PRAGMA auto_vacuum=NONE; VACUUM;")
        .unwrap();
    drop(db);
    store.begin_maintenance(Some(&id), 300, false, 1).unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let job = store.complete_maintenance_work(work.run(3), 4).unwrap();
    assert_eq!(job.state, "pending");
    assert!(job.cleanup_pending);
    assert_eq!(job.completed_sessions, 1);
    finish_job(&mut store);
    for now in [5004, 35004, 335004] {
        assert!(store.next_cleanup_work(now - 1).unwrap().is_none());
        let retry = store.next_cleanup_work(now).unwrap().unwrap();
        let completion = retry.run(now);
        assert_eq!(completion.cleanup_failure(), Some("busy"));
        store.complete_maintenance_work(completion, now).unwrap();
    }
    assert!(store.next_cleanup_work(10_000_000).unwrap().is_none());
    let done = store.maintenance().unwrap().unwrap();
    assert_eq!(done.state, "completed");
    assert_eq!(done.completed_sessions, 1);
    assert!(!done.cleanup_pending && done.cleanup_incomplete);
    let marker = SessionReader::open(&path).unwrap().marker().unwrap();
    assert_eq!(marker.history_revision, 1);
    assert_eq!(
        store.session(&id).unwrap().stored_sample_count,
        marker.stored_sample_count
    );
    assert!(store.lease_session(&id).is_ok());
}

fn finish_job(store: &mut ProductStore) {
    while let Some(work) = store.next_maintenance_work(5).unwrap() {
        store.complete_maintenance_work(work.run(6), 7).unwrap();
    }
    assert_eq!(store.maintenance().unwrap().unwrap().state, "completed");
}

fn preview_all(store: &mut ProductStore) -> String {
    let preview = store.begin_maintenance(None, 10, true, 1).unwrap();
    finish_job(store);
    preview.operation_id
}

#[test]
fn mixed_batches_count_skips_and_only_prune_eligible_rides() {
    for (prior, target) in [(10, 10), (15, 10), (12, 20)] {
        let (_dir, mut store, ids) = setup();
        // Put the incompatible ride first. Neither preview nor confirmation
        // may stop before the later rides.
        store
            .begin_maintenance(Some(&ids[0]), prior, false, 1)
            .unwrap();
        finish_job(&mut store);
        let unchanged = store.session(&ids[0]).unwrap();
        assert_eq!(unchanged.history_revision, 1);
        store.begin_maintenance(None, target, true, 2).unwrap();
        finish_job(&mut store);
        let preview = store.maintenance().unwrap().unwrap();
        assert_eq!(
            (preview.completed_sessions, preview.skipped_sessions),
            (3, 1)
        );
        let expected = preview.retained_samples - unchanged.stored_sample_count;
        assert!(expected < 200);
        store
            .confirm_batch(&preview.operation_id, target, 3)
            .unwrap();
        finish_job(&mut store);
        let job = store.maintenance().unwrap().unwrap();
        assert_eq!(job.completed_sessions, 2);
        assert_eq!(job.retained_samples, expected);
        assert_eq!(job.reclaimable_bytes, preview.reclaimable_bytes);
        assert_eq!(store.session(&ids[0]).unwrap(), unchanged);
        for id in &ids[1..] {
            assert_eq!(store.session(id).unwrap().history_revision, 1);
        }
        store.begin_maintenance(None, target, true, 4).unwrap();
        finish_job(&mut store);
        let skipped = store.maintenance().unwrap().unwrap();
        assert_eq!(
            (skipped.completed_sessions, skipped.skipped_sessions),
            (3, 3)
        );
        assert_eq!(skipped.reclaimable_bytes, 0);
    }
}

#[test]
fn batch_excludes_unchanged_samples_and_accepts_a_coarser_multiple() {
    let (_dir, mut store, ids) = setup();
    store.begin_maintenance(None, 1, true, 1).unwrap();
    finish_job(&mut store);
    assert_eq!(store.maintenance().unwrap().unwrap().skipped_sessions, 3);
    store
        .begin_maintenance(Some(&ids[0]), 10, false, 2)
        .unwrap();
    finish_job(&mut store);
    let preview = store.begin_maintenance(None, 20, true, 3).unwrap();
    finish_job(&mut store);
    assert_eq!(store.maintenance().unwrap().unwrap().skipped_sessions, 0);
    store.confirm_batch(&preview.operation_id, 20, 4).unwrap();
    finish_job(&mut store);
    assert_eq!(store.session(&ids[0]).unwrap().history_revision, 2);
}

#[test]
fn unreadable_history_is_not_a_batch_skip() {
    let (_dir, mut store, ids) = setup();
    let path = store.session_path(&ids[0]).unwrap();
    store.begin_maintenance(None, 10, true, 1).unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let db = Connection::open(path).unwrap();
    db.execute("DELETE FROM session_metadata", []).unwrap();
    drop(db);
    let job = store.complete_maintenance_work(work.run(3), 4).unwrap();
    assert_eq!(job.state, "failed");
    assert_eq!(job.skipped_sessions, 0);
    assert!(store.confirm_batch(&job.operation_id, 10, 5).is_err());
}

#[test]
fn preview_authorizes_only_reviewed_members_once() {
    let (dir, mut store, ids) = setup();
    // Model a ride that was still recording (including paused) when the
    // preview began. Choose the lowest key to exercise the old UUID bug.
    let db = Connection::open(dir.file("catalog.sqlite")).unwrap();
    db.execute(
        "UPDATE session_catalog SET state='active' WHERE session_id=?",
        [&ids[0]],
    )
    .unwrap();
    let preview = store.begin_maintenance(None, 10, true, 1).unwrap();
    db.execute(
        "UPDATE session_catalog SET state='completed' WHERE session_id=?",
        [&ids[0]],
    )
    .unwrap();
    finish_job(&mut store);
    assert_eq!(store.maintenance_recorded_samples().unwrap(), 200);
    assert!(store.begin_maintenance(None, 10, false, 2).is_err());
    assert!(store.confirm_batch("stale", 10, 2).is_err());
    assert!(store.confirm_batch(&preview.operation_id, 20, 2).is_err());
    store.delete_session(&ids[1]).unwrap();
    store.confirm_batch(&preview.operation_id, 10, 2).unwrap();
    finish_job(&mut store);
    assert_eq!(store.session(&ids[0]).unwrap().history_revision, 0);
    assert_eq!(store.session(&ids[2]).unwrap().history_revision, 1);
    assert!(store.confirm_batch(&preview.operation_id, 10, 3).is_err());
}

#[test]
fn changed_history_invalidates_the_whole_preview() {
    let (dir, mut store, ids) = setup();
    let preview = preview_all(&mut store);
    Connection::open(dir.file("catalog.sqlite"))
        .unwrap()
        .execute(
            "UPDATE session_catalog SET history_revision=history_revision+1 WHERE session_id=?",
            [&ids[2]],
        )
        .unwrap();
    assert_eq!(
        store.confirm_batch(&preview, 10, 2),
        Err(Error::InvalidInput)
    );
    assert!(store.next_maintenance_work(3).unwrap().is_none());
    assert_eq!(store.session(&ids[0]).unwrap().history_revision, 0);
}

#[test]
fn reusing_a_deleted_id_does_not_restore_membership() {
    let (dir, mut store, ids) = setup();
    let preview = preview_all(&mut store);
    let db = Connection::open(dir.file("catalog.sqlite")).unwrap();
    // Simulate reimporting the identical recording after confirmation.
    store.confirm_batch(&preview, 10, 2).unwrap();
    db.execute_batch("PRAGMA foreign_keys=ON").unwrap();
    db.execute(
        "CREATE TEMP TABLE saved AS SELECT * FROM session_catalog WHERE session_id=?",
        [&ids[0]],
    )
    .unwrap();
    db.execute_batch(
        "DELETE FROM session_catalog WHERE session_id IN (SELECT session_id FROM saved);
        INSERT INTO session_catalog SELECT * FROM saved",
    )
    .unwrap();
    finish_job(&mut store);
    assert_eq!(store.maintenance().unwrap().unwrap().completed_sessions, 2);
    assert_eq!(store.session(&ids[0]).unwrap().history_revision, 0);
}

#[test]
fn restart_after_commit_waits_for_resume_and_does_not_prune_twice() {
    let (dir, mut store, ids) = setup();
    let preview = preview_all(&mut store);
    let job = store.confirm_batch(&preview, 10, 2).unwrap();
    drop(store.next_maintenance_work(3).unwrap().unwrap().run(4));
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    assert_eq!(store.session(&ids[0]).unwrap().history_revision, 1);
    assert!(store.next_maintenance_work(5).unwrap().is_none());
    store.resume_batch(&job.operation_id).unwrap();
    finish_job(&mut store);
    for id in ids {
        assert_eq!(store.session(&id).unwrap().history_revision, 1);
    }
}

#[test]
fn interrupted_batch_waits_across_restarts_and_stop_is_final() {
    let (dir, mut store, ids) = setup();
    let preview = preview_all(&mut store);
    let job = store.confirm_batch(&preview, 10, 1).unwrap();
    drop(store.next_maintenance_work(2).unwrap().unwrap());
    drop(store);
    for _ in 0..2 {
        let mut store = ProductStore::open(dir.path()).unwrap();
        assert!(store.next_maintenance_work(3).unwrap().is_none());
        assert_eq!(
            store.maintenance().unwrap().unwrap().state,
            "awaitingResume"
        );
    }
    let mut store = ProductStore::open(dir.path()).unwrap();
    store.cancel_maintenance(&job.operation_id, 4).unwrap();
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    assert_eq!(store.maintenance().unwrap().unwrap().state, "cancelled");
    assert!(store.resume_batch(&job.operation_id).is_err());
    for id in ids {
        assert_eq!(store.session(&id).unwrap().history_revision, 0);
    }
}

fn restore_pre_membership_catalog(dir: &TestDirectory, marker: &str) {
    Connection::open(dir.file("catalog.sqlite"))
        .unwrap()
        .execute_batch(
            "DROP TABLE bms_route_hint; DROP TABLE prune_cleanup; DROP TABLE prune_progress; DROP TABLE prune_member",
        )
        .unwrap();
    std::fs::write(dir.file(".schema-version"), marker).unwrap();
}

#[test]
fn restart_requires_the_original_recording_for_a_queued_single_prune() {
    for legacy in [false, true] {
        let (dir, mut store, ids) = setup();
        store
            .begin_maintenance(Some(&ids[0]), 10, false, 1)
            .unwrap();
        drop(store);
        if legacy {
            // Earlier stores recorded only a UUID, which an import can reuse.
            restore_pre_membership_catalog(&dir, "102");
        }
        let mut store = ProductStore::open(dir.path()).unwrap();
        if legacy {
            assert!(store.next_maintenance_work(2).unwrap().is_none());
            assert_eq!(store.maintenance().unwrap().unwrap().state, "cancelled");
            assert_eq!(store.session(&ids[0]).unwrap().stored_sample_count, 100);
        } else {
            finish_job(&mut store);
            assert!(store.session(&ids[0]).unwrap().stored_sample_count < 100);
        }
    }
}

#[test]
fn older_batch_without_membership_stops_on_upgrade() {
    for marker in ["101", "102"] {
        let (dir, mut store, ids) = setup();
        let preview = preview_all(&mut store);
        store.confirm_batch(&preview, 10, 1).unwrap();
        drop(store);
        restore_pre_membership_catalog(&dir, marker);
        let mut store = ProductStore::open(dir.path()).unwrap();
        assert_eq!(store.maintenance().unwrap().unwrap().state, "cancelled");
        assert!(store.next_maintenance_work(3).unwrap().is_none());
        assert_eq!(
            std::fs::read_to_string(dir.file(".schema-version")).unwrap(),
            float_view_product_store::STORAGE_VERSION
        );
        for id in ids {
            assert_eq!(store.session(&id).unwrap().history_revision, 0);
        }
    }
}

#[test]
fn interrupted_cleanup_does_not_advance_cancelled_batch_or_follow_deletion() {
    let (dir, mut store, ids) = setup();
    let preview = preview_all(&mut store);
    let job = store.confirm_batch(&preview, 10, 1).unwrap();
    let work = store.next_maintenance_work(2).unwrap().unwrap();
    let cancel = work.cancellation();
    let completed = work.run_with_reclaiming(3, || {
        store.cancel_maintenance(&job.operation_id, 4).unwrap();
        cancel.cancel();
    });
    // Stop the process after the ride commit and cancellation, before completion.
    drop(completed);
    drop(store);
    let mut store = ProductStore::open(dir.path()).unwrap();
    let job = store.maintenance().unwrap().unwrap();
    assert_eq!(
        (
            job.state.as_str(),
            job.completed_sessions,
            job.total_sessions
        ),
        ("cancelled", 1, Some(3))
    );
    assert!(job.cleanup_pending);
    assert!(store.next_maintenance_work(6).unwrap().is_none());
    store.delete_session(&ids[0]).unwrap();
    assert!(store.next_cleanup_work(10000).unwrap().is_none());
    for id in &ids[1..] {
        assert_eq!(store.session(id).unwrap().history_revision, 0);
    }
}

#[test]
fn stalled_cleanup_allows_later_rides_and_survives_a_new_preview() {
    let (_dir, mut store, ids) = setup();
    let path = store.session_path(&ids[0]).unwrap();
    Connection::open(&path)
        .unwrap()
        .execute_batch("PRAGMA auto_vacuum=NONE; VACUUM;")
        .unwrap();
    let preview = preview_all(&mut store);
    store.confirm_batch(&preview, 10, 1).unwrap();
    finish_job(&mut store);
    let job = store.maintenance().unwrap().unwrap();
    assert_eq!(job.completed_sessions, 3);
    assert!(job.cleanup_pending);
    let newer = preview_all(&mut store);
    let work = store.next_cleanup_work(10000).unwrap().unwrap();
    let current = store
        .complete_maintenance_work(work.run(10001), 10002)
        .unwrap();
    assert_eq!(current.operation_id, newer);
    assert_eq!(current.recovered_bytes, None);
    for id in ids {
        assert_eq!(store.session(&id).unwrap().history_revision, 1);
    }
}

#[test]
fn upgrade_from_103_preserves_frozen_batch_and_its_decision() {
    let (dir, mut store, ids) = setup();
    let preview = preview_all(&mut store);
    let original = store.confirm_batch(&preview, 10, 1).unwrap();
    drop(store);
    Connection::open(dir.file("catalog.sqlite"))
        .unwrap()
        .execute_batch(
            "DROP TABLE bms_route_hint; DROP TABLE prune_progress; DROP TABLE prune_cleanup",
        )
        .unwrap();
    std::fs::write(dir.file(".schema-version"), "103").unwrap();
    let mut store = ProductStore::open(dir.path()).unwrap();
    let job = store.maintenance().unwrap().unwrap();
    assert_eq!(job.state, "awaitingResume");
    assert_eq!(job.total_sessions, Some(3));
    assert_eq!(job.recovered_bytes, None);
    store.resume_batch(&original.operation_id).unwrap();
    finish_job(&mut store);
    for id in ids {
        assert_eq!(store.session(&id).unwrap().history_revision, 1);
    }
}
