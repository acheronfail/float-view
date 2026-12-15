//! Persisted single-job coordination. Workers never borrow the catalog owner.
mod cleanup;
use crate::{
    Error, ProductStore, Result, SessionLease,
    boards::{timestamp, validate_id},
    identifier,
};
use float_view_session_sqlite::{PruneError, PruneInterrupter, SessionPruner, SessionReader};
use rusqlite::{Connection, OpenFlags, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Maintenance {
    pub operation_id: String,
    pub kind: String,
    pub scope: String,
    pub session_id: Option<String>,
    pub state: String,
    pub target_resolution_seconds: u64,
    pub upper_session_id: Option<String>,
    pub last_session_id: Option<String>,
    pub completed_sessions: u64,
    pub skipped_sessions: u64,
    pub retained_samples: u64,
    pub reclaimable_bytes: u64,
    pub error: Option<String>,
    pub total_sessions: Option<u64>,
    pub recovered_bytes: Option<u64>,
    pub cleanup_pending: bool,
    pub cleanup_incomplete: bool,
}
impl Maintenance {
    fn terminal(&self) -> bool {
        matches!(self.state.as_str(), "completed" | "cancelled" | "failed")
    }
}
#[derive(Clone, Default)]
pub struct MaintenanceCancellation {
    cancelled: Arc<AtomicBool>,
    reclaiming: Arc<AtomicBool>,
    interrupt: Arc<Mutex<Option<PruneInterrupter>>>,
}
impl MaintenanceCancellation {
    pub fn reclaiming(&self) -> bool {
        self.reclaiming.load(Ordering::Acquire)
    }
    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
        if let Ok(interrupt) = self.interrupt.lock()
            && let Some(interrupt) = interrupt.as_ref()
        {
            interrupt.interrupt();
        }
    }
    fn check(&self) -> Result<()> {
        if self.cancelled.load(Ordering::Acquire) {
            Err(Error::Cancelled)
        } else {
            Ok(())
        }
    }
}
/// Move to a bounded blocking worker after releasing the service owner lock.
pub struct MaintenanceWork {
    operation_id: String,
    session_id: String,
    previous: Option<Box<Maintenance>>,
    resolution: u64,
    retry_only: bool,
    batch: bool,
    preview: bool,
    lease: SessionLease,
    cancellation: MaintenanceCancellation,
}
pub struct MaintenanceCompletion {
    work: MaintenanceWork,
    result: Result<WorkResult>,
}
struct WorkResult {
    retained: u64,
    reclaimable: u64,
    skipped: bool,
    cleanup: Result<()>,
}
impl MaintenanceCompletion {
    /// Closed codes only. Never include filenames or recording identities.
    pub fn cleanup_failure(&self) -> Option<&'static str> {
        let error = self.result.as_ref().ok()?.cleanup.as_ref().err()?;
        Some(match error {
            Error::Busy => "busy",
            Error::Cancelled => return None,
            Error::Full => "storage_full",
            Error::Corrupt => "corrupt_storage",
            Error::Io => "io_failure",
            _ => "database_failure",
        })
    }
}
impl MaintenanceWork {
    pub fn cancellation(&self) -> MaintenanceCancellation {
        self.cancellation.clone()
    }
    pub fn run(self, at_ms: i64) -> MaintenanceCompletion {
        self.run_with_reclaiming(at_ms, || {})
    }
    pub fn run_with_reclaiming(
        self,
        at_ms: i64,
        on_reclaiming: impl FnOnce(),
    ) -> MaintenanceCompletion {
        let result = self.execute(at_ms, on_reclaiming);
        if let Ok(mut interrupt) = self.cancellation.interrupt.lock() {
            *interrupt = None;
        }
        MaintenanceCompletion { work: self, result }
    }
    fn execute(&self, at_ms: i64, on_reclaiming: impl FnOnce()) -> Result<WorkResult> {
        timestamp(at_ms)?;
        if self.retry_only {
            return Ok(WorkResult {
                retained: 0,
                reclaimable: 0,
                skipped: true,
                cleanup: self.compact(),
            });
        }
        self.cancellation.check()?;
        let mut reader = SessionReader::open(self.lease.path())?;
        let metadata = reader.metadata()?;
        let marker = reader.marker()?;
        drop(reader);
        let current = metadata.retained_resolution_seconds;
        // Only a resolution mismatch is skippable. Reader and selector errors
        // must still fail the job. A replay after commit may need compaction.
        if current == self.resolution
            || (self.batch && !SessionPruner::accepts_resolution(current, self.resolution))
        {
            return Ok(WorkResult {
                cleanup: if !self.preview && current == self.resolution {
                    self.reclaim(on_reclaiming)
                } else {
                    Ok(())
                },
                retained: marker.stored_sample_count,
                reclaimable: 0,
                skipped: true,
            });
        }
        let mut pruner = SessionPruner::open(self.lease.path()).map_err(map_prune)?;
        *self
            .cancellation
            .interrupt
            .lock()
            .map_err(|_| Error::Database)? = Some(pruner.interrupter());
        self.cancellation.check()?;
        let plan = pruner.preview(self.resolution).map_err(map_prune)?;
        let preview = plan.preview();
        self.cancellation.check()?;
        if !self.preview {
            pruner.commit(plan, at_ms).map_err(map_prune)?;
        }
        let closed = pruner.close().map_err(map_prune);
        // A committed result survives cancellation and errors in file cleanup.
        let cleanup = if self.preview {
            closed?;
            Ok(())
        } else {
            closed.and_then(|_| self.reclaim(on_reclaiming))
        };
        Ok(WorkResult {
            cleanup,
            retained: preview.retained_sample_count,
            reclaimable: preview.estimated_reclaimable_bytes,
            skipped: preview.skipped,
        })
    }
    fn reclaim(&self, on_reclaiming: impl FnOnce()) -> Result<()> {
        self.cancellation.check()?;
        self.cancellation.reclaiming.store(true, Ordering::Release);
        on_reclaiming();
        self.compact()
    }
    fn compact(&self) -> Result<()> {
        let result = self.compact_database();
        // Interruptions can arise from any SQLite step, including checkpointing.
        // Keep cancellation distinct from an operational cleanup failure.
        if matches!(result, Ok(()) | Err(Error::Database | Error::Busy)) {
            self.cancellation.check()?;
        }
        result
    }
    fn compact_database(&self) -> Result<()> {
        let db = Connection::open_with_flags(self.lease.path(), OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        db.busy_timeout(std::time::Duration::from_millis(
            crate::limits::SQLITE_BUSY_MS,
        ))?;
        let cancelled = self.cancellation.cancelled.clone();
        db.progress_handler(1000, Some(move || cancelled.load(Ordering::Acquire)));
        self.cancellation.check()?;
        let mut free: u64 = db.query_row("PRAGMA freelist_count", [], |r| r.get(0))?;
        loop {
            self.cancellation.check()?;
            if free > 0 {
                db.execute_batch("PRAGMA incremental_vacuum(256)")?;
            }
            self.cancellation.check()?;
            // Bound the WAL as well as each vacuum batch, and return the reduced
            // database size to disk before announcing completion.
            let busy: u64 = db.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |r| r.get(0))?;
            if busy != 0 {
                return Err(Error::Busy);
            }
            let remaining = db.query_row("PRAGMA freelist_count", [], |r| r.get(0))?;
            if remaining == 0 {
                return Ok(());
            }
            // No progress has the same bounded retry policy as a busy checkpoint.
            if remaining >= free {
                return Err(Error::Busy);
            }
            free = remaining;
        }
    }
}
fn map_prune(e: PruneError) -> Error {
    match e {
        PruneError::InvalidInput => Error::InvalidInput,
        PruneError::NotFound => Error::NotFound,
        PruneError::Incompatible | PruneError::Corrupt => Error::Corrupt,
        PruneError::Busy | PruneError::Stale => Error::Busy,
        PruneError::Cancelled => Error::Cancelled,
        PruneError::Full => Error::Full,
        PruneError::Io => Error::Io,
        PruneError::Database => Error::Database,
    }
}
impl ProductStore {
    pub fn maintenance_recorded_samples(&self) -> Result<u64> {
        let Some(job) = self.maintenance()? else {
            return Ok(0);
        };
        Ok(self.catalog.query_row(
            "SELECT COALESCE(SUM(sample_count),0) FROM prune_member JOIN session_catalog USING(session_id)
             WHERE pending_delete=0 AND state<>'active' AND session_id<=?",
            [job.upper_session_id],
            |row| row.get(0),
        )?)
    }
    pub fn maintenance(&self) -> Result<Option<Maintenance>> {
        if let Some(failure) = &self.maintenance_failure {
            return Ok(Some(failure.clone()));
        }
        let mut job = self.catalog.query_row("SELECT operation_id,kind,scope,session_id,state,target_resolution_seconds,upper_session_id,last_session_id,completed_sessions,skipped_sessions,retained_samples,reclaimable_bytes,error,
            (SELECT total FROM prune_progress), (SELECT recovered_bytes FROM prune_progress),
            EXISTS(SELECT 1 FROM prune_cleanup c WHERE c.operation_id=j.operation_id AND attempts<3),
            EXISTS(SELECT 1 FROM prune_cleanup c WHERE c.operation_id=j.operation_id AND attempts=3)
            FROM session_maintenance_job j WHERE singleton=1", [], |r| Ok(Maintenance {
            operation_id:r.get(0)?,kind:r.get(1)?,scope:r.get(2)?,session_id:r.get(3)?,state:r.get(4)?,target_resolution_seconds:r.get(5)?,upper_session_id:r.get(6)?,last_session_id:r.get(7)?,completed_sessions:r.get(8)?,skipped_sessions:r.get(9)?,retained_samples:r.get(10)?,reclaimable_bytes:r.get(11)?,error:r.get(12)?, total_sessions:r.get(13)?, recovered_bytes:r.get(14)?, cleanup_pending:r.get(15)?,cleanup_incomplete:r.get(16)?
        })).optional()?;
        if let Some(job) = &mut job
            && self.awaiting_prune_resume
            && job.state == "pending"
            && job.scope == "all"
            && job.kind == "prune"
        {
            job.state = "awaitingResume".into();
        }
        Ok(job)
    }
    pub fn begin_maintenance(
        &mut self,
        session_id: Option<&str>,
        resolution: u64,
        preview: bool,
        at_ms: i64,
    ) -> Result<Maintenance> {
        timestamp(at_ms)?;
        if !(1..=300).contains(&resolution) {
            return Err(Error::InvalidInput);
        }
        if self.maintenance_failure.is_some() {
            return Err(Error::Database);
        }
        if self.maintenance()?.is_some_and(|j| !j.terminal()) {
            return Err(Error::Busy);
        }
        if let Some(id) = session_id
            && self.session(id)?.state == "active"
        {
            return Err(Error::ActiveSession);
        }
        if session_id.is_none() && !preview {
            return Err(Error::InvalidInput);
        }
        self.create_maintenance(session_id, resolution, preview, at_ms)
    }

    pub fn confirm_batch(
        &mut self,
        preview_id: &str,
        resolution: u64,
        at_ms: i64,
    ) -> Result<Maintenance> {
        timestamp(at_ms)?;
        let valid = self.maintenance()?.is_some_and(|job| {
            job.operation_id == preview_id
                && job.kind == "prune_preview"
                && job.scope == "all"
                && job.state == "completed"
                && job.target_resolution_seconds == resolution
        });
        if !valid || self.catalog.query_row(
            "SELECT EXISTS(SELECT 1 FROM prune_member m JOIN session_catalog c USING(session_id)
             WHERE m.reviewed=1 AND c.pending_delete=0 AND (m.history_revision<>c.history_revision OR c.state='active'))",
            [], |row| row.get::<_,bool>(0))? {
            return Err(Error::InvalidInput);
        }
        self.create_maintenance(None, resolution, false, at_ms)
    }

    fn create_maintenance(
        &mut self,
        session_id: Option<&str>,
        resolution: u64,
        preview: bool,
        at_ms: i64,
    ) -> Result<Maintenance> {
        let tx = self.catalog.unchecked_transaction()?;
        if session_id.is_some() || preview {
            tx.execute("DELETE FROM prune_member", [])?;
        }
        if let Some(id) = session_id {
            // The foreign key ties the request to this recording. An archive
            // can later restore the same UUID and even the same revision.
            tx.execute(
                "INSERT INTO prune_member(session_id,history_revision)
                SELECT session_id, history_revision FROM session_catalog WHERE session_id=?",
                [id],
            )?;
        } else if preview {
            let count = tx.execute(
                "INSERT INTO prune_member(session_id,history_revision)
                SELECT session_id, history_revision FROM session_catalog
                WHERE pending_delete=0 AND state<>'active' LIMIT ?",
                [crate::limits::MAX_DIRECTORY_ENTRIES + 1],
            )?;
            if count > crate::limits::MAX_DIRECTORY_ENTRIES {
                return Err(Error::Capacity);
            }
        } else {
            tx.execute(
                "DELETE FROM prune_member WHERE reviewed=0 OR session_id IN
                (SELECT session_id FROM session_catalog WHERE pending_delete=1)",
                [],
            )?;
        }
        let upper = tx.query_row("SELECT MAX(session_id) FROM prune_member", [], |r| r.get(0))?;
        tx.execute("DELETE FROM prune_progress", [])?;
        let total_sessions = if preview {
            None
        } else {
            let total = tx.query_row("SELECT COUNT(*) FROM prune_member", [], |row| row.get(0))?;
            tx.execute(
                "INSERT INTO prune_progress(singleton,total,recovered_bytes) VALUES (1,?,0)",
                [total],
            )?;
            Some(total)
        };
        let job = Maintenance {
            total_sessions,
            recovered_bytes: total_sessions.map(|_| 0),
            cleanup_pending: false,
            cleanup_incomplete: false,
            operation_id: identifier()?,
            kind: if preview { "prune_preview" } else { "prune" }.into(),
            scope: if session_id.is_some() { "one" } else { "all" }.into(),
            session_id: session_id.map(str::to_owned),
            state: "pending".into(),
            target_resolution_seconds: resolution,
            upper_session_id: upper,
            last_session_id: None,
            completed_sessions: 0,
            skipped_sessions: 0,
            retained_samples: 0,
            reclaimable_bytes: 0,
            error: None,
        };
        self.save_maintenance(&job, at_ms)?;
        tx.commit()?;
        self.awaiting_prune_resume = false;
        Ok(job)
    }

    pub fn resume_batch(&mut self, operation_id: &str) -> Result<Maintenance> {
        let mut job = self
            .maintenance()?
            .filter(|j| j.operation_id == operation_id && j.state == "awaitingResume")
            .ok_or(Error::InvalidInput)?;
        self.awaiting_prune_resume = false;
        job.state = "pending".into();
        Ok(job)
    }

    fn save_maintenance(&self, j: &Maintenance, at_ms: i64) -> Result<()> {
        self.catalog.execute("INSERT OR REPLACE INTO session_maintenance_job(singleton,operation_id,kind,scope,session_id,state,target_resolution_seconds,upper_session_id,last_session_id,completed_sessions,skipped_sessions,retained_samples,reclaimable_bytes,error,updated_at_ms) VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            params![j.operation_id,j.kind,j.scope,j.session_id,j.state,j.target_resolution_seconds,j.upper_session_id,j.last_session_id,j.completed_sessions,j.skipped_sessions,j.retained_samples,j.reclaimable_bytes,j.error,at_ms])?;
        Ok(())
    }
    pub fn cancel_maintenance(&mut self, operation_id: &str, at_ms: i64) -> Result<Maintenance> {
        timestamp(at_ms)?;
        validate_id(operation_id)?;
        let mut job = self
            .maintenance()?
            .filter(|j| j.operation_id == operation_id)
            .ok_or(Error::NotFound)?;
        if !job.terminal() && job.state != "cancel_requested" {
            job.state = if job.state == "running" {
                "cancel_requested"
            } else {
                "cancelled"
            }
            .into();
            self.save_maintenance(&job, at_ms)?;
        }
        Ok(job)
    }
    /// One-session keyset batch; independent of public catalog cursor revisions.
    pub fn next_maintenance_work(&mut self, at_ms: i64) -> Result<Option<MaintenanceWork>> {
        timestamp(at_ms)?;
        let Some(job) = self.maintenance()? else {
            return Ok(None);
        };
        if job.terminal() || job.state == "awaitingResume" {
            return Ok(None);
        }
        if job.state != "pending" {
            return Err(Error::Busy);
        }
        let work = self.prepare_work(job.clone(), at_ms);
        if let Err(error) = &work
            && !matches!(error, Error::Busy | Error::Capacity)
        {
            self.stop_after_catalog_error(job, error);
            return Ok(None);
        }
        work
    }

    // A failed catalog write cannot reliably persist its own error. Keep the
    // last known outcome visible and leave the durable cursor for startup.
    fn stop_after_catalog_error(&mut self, mut job: Maintenance, error: &Error) {
        job.state = "failed".into();
        job.error = Some(format!("Catalog{error}"));
        job.recovered_bytes = None;
        self.maintenance_failure = Some(job);
    }

    fn prepare_work(
        &mut self,
        mut job: Maintenance,
        at_ms: i64,
    ) -> Result<Option<MaintenanceWork>> {
        let id: Option<String> = self.catalog.query_row(
            "SELECT m.session_id FROM prune_member m CROSS JOIN session_catalog c USING(session_id)
             WHERE c.pending_delete=0 AND c.state<>'active' AND m.session_id>? AND m.session_id<=?
             ORDER BY m.session_id LIMIT 1",
            params![job.last_session_id.as_deref().unwrap_or(""), job.upper_session_id],
            |row| row.get(0),
        ).optional()?;
        let Some(id) = id else {
            // A queued single with no member was deleted or predates tracked
            // membership. Persist cancellation so a restart cannot replay it.
            job.state = if job.scope == "one" && job.last_session_id.is_none() {
                "cancelled"
            } else {
                "completed"
            }
            .into();
            self.save_maintenance(&job, at_ms)?;
            return Ok(None);
        };
        if job.scope == "one" && job.session_id.as_ref() != Some(&id) {
            return Err(Error::Corrupt);
        }
        let lease = self.acquire_session_lease(&id, true)?;
        let tx = self.catalog.unchecked_transaction()?;
        if job.kind == "prune" {
            tx.execute("UPDATE prune_progress SET inflight=?, prior_revision=?, prior_bytes=? WHERE singleton=1",
                params![id, self.session(&id)?.history_revision,self.session_storage_bytes(&id)?])?;
        }
        job.state = "running".into();
        self.save_maintenance(&job, at_ms)?;
        tx.commit()?;
        Ok(Some(MaintenanceWork {
            retry_only: false,
            operation_id: job.operation_id.clone(),
            session_id: id,
            resolution: job.target_resolution_seconds,
            batch: job.scope == "all",
            preview: job.kind == "prune_preview",
            previous: Some(Box::new(job)),
            lease,
            cancellation: MaintenanceCancellation::default(),
        }))
    }
    pub fn complete_maintenance_work(
        &mut self,
        mut completion: MaintenanceCompletion,
        at_ms: i64,
    ) -> Result<Maintenance> {
        timestamp(at_ms)?;
        if completion.work.retry_only {
            return self.finish_cleanup_retry(completion, at_ms);
        }
        let mut previous = *completion.work.previous.take().ok_or(Error::Corrupt)?;
        let committed =
            !completion.work.preview && completion.result.as_ref().is_ok_and(|v| !v.skipped);
        let result = self.publish_work(completion, &previous, at_ms);
        if let Err(error) = &result {
            if committed {
                previous.completed_sessions += 1;
                previous.cleanup_incomplete = true;
            }
            self.stop_after_catalog_error(previous, error);
        }
        result
    }

    fn publish_work(
        &mut self,
        completion: MaintenanceCompletion,
        previous: &Maintenance,
        at_ms: i64,
    ) -> Result<Maintenance> {
        let work = &completion.work;
        let mut job = self
            .maintenance()?
            .filter(|j| {
                j.operation_id == work.operation_id
                    && j.last_session_id == previous.last_session_id
                    && matches!(j.state.as_str(), "running" | "cancel_requested")
            })
            .ok_or(Error::Busy)?;
        // Only execution can commit. Re-reading corrupt metadata after a failed
        // preview would leave the job running and hide the worker failure.
        if !work.preview {
            self.reconcile_session(&work.session_id)?;
        }
        let tx = self.catalog.unchecked_transaction()?;
        match completion.result {
            Ok(value) => {
                if job.scope == "all" && job.kind == "prune_preview" && !value.skipped {
                    self.catalog.execute(
                        "UPDATE prune_member SET reviewed=1 WHERE session_id=?",
                        [&work.session_id],
                    )?;
                }
                job.completed_sessions = crate::next_revision(job.completed_sessions)?;
                job.skipped_sessions = job
                    .skipped_sessions
                    .checked_add(u64::from(value.skipped))
                    .ok_or(Error::Capacity)?;
                job.retained_samples = job
                    .retained_samples
                    .checked_add(value.retained)
                    .filter(|v| *v <= crate::limits::MAX_REVISION)
                    .ok_or(Error::Capacity)?;
                job.reclaimable_bytes = job
                    .reclaimable_bytes
                    .checked_add(value.reclaimable)
                    .filter(|v| *v <= crate::limits::MAX_REVISION)
                    .ok_or(Error::Capacity)?;
                job.last_session_id = Some(work.session_id.clone());
                job.state = if job.state == "cancel_requested"
                    || matches!(value.cleanup, Err(Error::Cancelled))
                {
                    "cancelled"
                } else {
                    "pending"
                }
                .into();
                if !work.preview {
                    self.finish_ride_cleanup(&mut job, &work.session_id, value.cleanup, at_ms)?;
                }
            }
            Err(Error::Cancelled) => job.state = "cancelled".into(),
            Err(error) => {
                job.state = "failed".into();
                job.error = Some(error.to_string());
            }
        }
        if !work.preview {
            tx.execute("UPDATE prune_progress SET inflight=NULL", [])?;
        }
        self.save_maintenance(&job, at_ms)?;
        tx.commit()?;
        self.maintenance()?.ok_or(Error::Corrupt)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    mod support {
        include!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../session-sqlite/tests/support/mod.rs"
        ));
    }
    use float_view_refloat_telemetry_service::RideState;
    use float_view_session_sqlite::SessionWriter;
    fn two_rides() -> (support::TestDirectory, ProductStore, Vec<String>) {
        let dir = support::TestDirectory::new();
        let mut store = ProductStore::open(dir.path()).unwrap();
        store
            .update_settings(0, r#"{"minimumSessionDistance":0}"#)
            .unwrap();
        let board = store
            .ensure_board("local", None, Some(&[1; 12]), 1)
            .unwrap();
        let mut ids = Vec::new();
        for at in 1..=2 {
            let s = store
                .create_session(&board.saved_device_id, at, u64::MAX)
                .unwrap();
            let mut writer =
                SessionWriter::open(store.session_path(&s.session_id).unwrap()).unwrap();
            let samples: Vec<_> = (1..=100)
                .map(|i| {
                    let mut s = support::sample(i, (i - 1) * 1000);
                    s.ride_state = RideState::Riding;
                    s
                })
                .collect();
            writer.append_samples(&samples).unwrap();
            writer.close().unwrap();
            store
                .close_session(&s.session_id, 100_000, "disconnect")
                .unwrap();
            ids.push(s.session_id);
        }
        ids.sort();
        (dir, store, ids)
    }

    #[test]
    fn failed_cleanup_retry_cannot_fail_a_new_preview() {
        let (_dir, mut store, ids) = two_rides();
        store
            .begin_maintenance(Some(&ids[0]), 10, false, 1)
            .unwrap();
        let work = store.next_maintenance_work(2).unwrap().unwrap();
        let cancel = work.cancellation();
        let completion = work.run_with_reclaiming(3, || cancel.cancel());
        assert!(
            store
                .complete_maintenance_work(completion, 4)
                .unwrap()
                .cleanup_pending
        );
        let retry = store.next_cleanup_work(5005).unwrap().unwrap();
        let preview = store
            .begin_maintenance(Some(&ids[1]), 10, true, 5006)
            .unwrap();
        let mut completion = retry.run(5007);
        completion.result.as_mut().unwrap().cleanup = Err(Error::Corrupt);
        assert!(completion.cleanup_failure().is_some());
        assert_eq!(
            store.complete_maintenance_work(completion, 5008).unwrap(),
            preview
        );
        while let Some(work) = store.next_maintenance_work(5009).unwrap() {
            store
                .complete_maintenance_work(work.run(5010), 5011)
                .unwrap();
        }
        assert_eq!(store.maintenance().unwrap().unwrap().state, "completed");
        assert!(store.next_cleanup_work(600_000).unwrap().is_none());
    }

    #[test]
    fn unsafe_cleanup_failure_stops_the_batch_after_counting_the_commit() {
        for error in [Error::Full, Error::Corrupt, Error::Io] {
            let (_dir, mut store, ids) = two_rides();
            let preview = store.begin_maintenance(None, 10, true, 1).unwrap();
            while let Some(work) = store.next_maintenance_work(2).unwrap() {
                store.complete_maintenance_work(work.run(3), 4).unwrap();
            }
            store.confirm_batch(&preview.operation_id, 10, 5).unwrap();
            let mut completion = store.next_maintenance_work(6).unwrap().unwrap().run(7);
            let reason = error.to_string();
            completion.result.as_mut().unwrap().cleanup = Err(error);
            assert!(completion.cleanup_failure().is_some());
            let job = store.complete_maintenance_work(completion, 8).unwrap();
            assert_eq!(job.state, "failed");
            assert_eq!(job.error, Some(reason));
            assert_eq!(job.completed_sessions, 1);
            assert!(job.cleanup_incomplete && !job.cleanup_pending);
            assert!(store.next_maintenance_work(9).unwrap().is_none());
            assert!(store.next_cleanup_work(600_000).unwrap().is_none());
            assert_eq!(store.session(&ids[0]).unwrap().history_revision, 1);
            assert_eq!(store.session(&ids[1]).unwrap().history_revision, 0);
        }
    }

    #[test]
    fn interrupted_compaction_preserves_committed_prune_and_invalidates_cursor() {
        let (dir, mut store, ids) = two_rides();
        let cursor = store
            .sessions(None, 1, None, true)
            .unwrap()
            .next_cursor
            .unwrap();
        store
            .begin_maintenance(Some(&ids[0]), 10, false, 1)
            .unwrap();
        let work = store.next_maintenance_work(2).unwrap().unwrap();
        // Commit through the real kernel, then simulate interruption before the
        // optional compaction phase with the worker's real cancellation handle.
        let mut pruner = SessionPruner::open(work.lease.path()).unwrap();
        let plan = pruner.preview(10).unwrap();
        let preview = plan.preview();
        pruner.commit(plan, 3).unwrap();
        pruner.close().unwrap();
        work.cancellation.cancel();
        assert_eq!(work.compact(), Err(Error::Cancelled));
        let marker = SessionReader::open(dir.file(&format!("session-{}.sqlite", ids[0])))
            .unwrap()
            .marker()
            .unwrap();
        assert_eq!(marker.history_revision, 1);
        assert!(marker.stored_sample_count < marker.recorded_sample_count);
        store
            .complete_maintenance_work(
                MaintenanceCompletion {
                    work,
                    result: Ok(WorkResult {
                        retained: preview.retained_sample_count,
                        reclaimable: preview.estimated_reclaimable_bytes,
                        skipped: preview.skipped,
                        cleanup: Err(Error::Cancelled),
                    }),
                },
                4,
            )
            .unwrap();
        assert!(store.sessions(None, 1, Some(&cursor), true).is_err());
        assert_eq!(store.session(&ids[0]).unwrap().history_revision, 1);
        drop(store);
        assert_eq!(
            ProductStore::open(dir.path())
                .unwrap()
                .session(&ids[0])
                .unwrap()
                .history_revision,
            1
        );
    }
}
