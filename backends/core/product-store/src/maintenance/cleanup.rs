//! Compaction may outlive the operation which removed the samples. Retry rows
//! own no pruning authority and are deleted along with the original session.
use super::*;

const DELAYS_MS: [i64; 3] = [5_000, 30_000, 300_000];

impl ProductStore {
    fn credit_savings(&self, before: u64, after: u64) -> Result<()> {
        self.catalog.execute(
            "UPDATE prune_progress SET recovered_bytes=recovered_bytes+?",
            [before.saturating_sub(after)],
        )?;
        Ok(())
    }

    pub(super) fn finish_ride_cleanup(
        &self,
        job: &mut Maintenance,
        id: &str,
        result: Result<()>,
        now: i64,
    ) -> Result<()> {
        let before: u64 = self.catalog.query_row(
            "SELECT prior_bytes FROM prune_progress WHERE inflight=?",
            [id],
            |r| r.get(0),
        )?;
        let after = self.session_storage_bytes(id)?;
        self.credit_savings(before, after)?;
        match result {
            Ok(()) => {
                self.catalog
                    .execute("DELETE FROM prune_cleanup WHERE session_id=?", [id])?;
            }
            Err(error) => {
                let unsafe_storage = !matches!(error, Error::Busy | Error::Cancelled);
                if unsafe_storage {
                    job.state = "failed".into();
                    job.error = Some(error.to_string());
                }
                self.catalog.execute(
                    "INSERT OR REPLACE INTO prune_cleanup
                    (session_id,operation_id,before_bytes,attempts,retry_at_ms) VALUES(?,?,?,?,?)",
                    params![
                        id,
                        job.operation_id,
                        before.min(after),
                        if unsafe_storage { 3 } else { 0 },
                        now.saturating_add(DELAYS_MS[0])
                    ],
                )?;
            }
        }
        Ok(())
    }

    // Startup has already reconciled the session files with the catalog.
    pub(crate) fn recover_prune_progress(&self) -> Result<()> {
        let inflight = self.catalog.query_row(
            "SELECT inflight,prior_revision,updated_at_ms FROM prune_progress,session_maintenance_job
             WHERE inflight IS NOT NULL",
            [],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, u64>(1)?, row.get::<_, i64>(2)?)),
        ).optional()?;
        let Some((id, prior, now)) = inflight else {
            return Ok(());
        };
        let session = self.session(&id)?;
        let tx = self.catalog.unchecked_transaction()?;
        if session.history_revision != prior {
            if session.history_revision != crate::next_revision(prior)? {
                return Err(Error::Corrupt);
            }
            let mut job = self.maintenance()?.ok_or(Error::Corrupt)?;
            job.completed_sessions = crate::next_revision(job.completed_sessions)?;
            job.last_session_id = Some(id.clone());
            job.retained_samples = job
                .retained_samples
                .checked_add(session.stored_sample_count)
                .ok_or(Error::Capacity)?;
            self.finish_ride_cleanup(&mut job, &id, Err(Error::Cancelled), now)?;
            if job.state == "cancel_requested" {
                job.state = "cancelled".into();
            } else if job.scope == "one" || job.total_sessions == Some(job.completed_sessions) {
                job.state = "completed".into();
            }
            self.save_maintenance(&job, now)?;
        }
        tx.execute("UPDATE prune_progress SET inflight=NULL", [])?;
        tx.commit()?;
        Ok(())
    }

    /// Called by the process worker only after yielding to explicit jobs.
    pub fn next_cleanup_work(&mut self, now: i64) -> Result<Option<MaintenanceWork>> {
        timestamp(now)?;
        if self.maintenance_failure.is_some()
            || !self
                .maintenance()?
                .is_some_and(|j| j.terminal() || j.state == "awaitingResume")
        {
            return Ok(None);
        }
        let Some((id, operation_id, attempts)) = self
            .catalog
            .query_row(
                "SELECT c.session_id,c.operation_id,c.attempts FROM prune_cleanup c
             JOIN session_catalog s USING(session_id) WHERE c.attempts<3 AND retry_at_ms<=?
             AND s.pending_delete=0 AND s.state<>'active' ORDER BY retry_at_ms LIMIT 1",
                [now],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, usize>(2)?,
                    ))
                },
            )
            .optional()?
        else {
            return Ok(None);
        };
        let lease = match self.acquire_session_lease(&id, true) {
            Ok(lease) => lease,
            Err(Error::Busy | Error::Capacity) => {
                self.catalog.execute(
                    "UPDATE prune_cleanup SET retry_at_ms=? WHERE session_id=?",
                    params![now.saturating_add(DELAYS_MS[0]), id],
                )?;
                return Ok(None);
            }
            Err(e) => return Err(e),
        };
        // Reserve before dispatch so a crash cannot reset the retry budget.
        let next = DELAYS_MS.get(attempts + 1).copied().unwrap_or_default();
        self.catalog.execute(
            "UPDATE prune_cleanup SET attempts=attempts+1,retry_at_ms=? WHERE session_id=?",
            params![now.saturating_add(next), id],
        )?;
        Ok(Some(MaintenanceWork {
            operation_id,
            session_id: id,
            previous: None,
            resolution: 0,
            batch: false,
            preview: false,
            retry_only: true,
            lease,
            cancellation: MaintenanceCancellation::default(),
        }))
    }

    pub(super) fn finish_cleanup_retry(
        &self,
        completion: MaintenanceCompletion,
        now: i64,
    ) -> Result<Maintenance> {
        let work = completion.work;
        let result = completion.result?.cleanup;
        let mut job = self.maintenance()?.ok_or(Error::NotFound)?;
        let tx = self.catalog.unchecked_transaction()?;
        let before: u64 = tx.query_row(
            "SELECT before_bytes FROM prune_cleanup WHERE session_id=? AND operation_id=?",
            params![work.session_id, work.operation_id],
            |r| r.get(0),
        )?;
        let after = self.session_storage_bytes(&work.session_id)?;
        if job.operation_id == work.operation_id {
            self.credit_savings(before, after)?;
        }
        match result {
            Ok(()) => {
                tx.execute(
                    "DELETE FROM prune_cleanup WHERE session_id=?",
                    [&work.session_id],
                )?;
            }
            Err(Error::Busy | Error::Cancelled) => {
                tx.execute(
                    "UPDATE prune_cleanup SET before_bytes=MIN(before_bytes,?) WHERE session_id=?",
                    params![after, work.session_id],
                )?;
            }
            Err(error) => {
                tx.execute(
                    "UPDATE prune_cleanup SET attempts=3 WHERE session_id=?",
                    [&work.session_id],
                )?;
                if job.operation_id == work.operation_id || !job.terminal() {
                    job.state = "failed".into();
                    job.error = Some(error.to_string());
                    self.save_maintenance(&job, now)?;
                }
            }
        }
        tx.commit()?;
        self.maintenance()?.ok_or(Error::Corrupt)
    }
}
