use crate::{
    Error, ProductStore, Result, Session,
    boards::{timestamp, validate_id},
    limits,
    sessions::remove_session_files,
};
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

pub(crate) type Leases = Arc<Mutex<BTreeMap<String, LeaseCount>>>;
#[derive(Default)]
pub(crate) struct LeaseCount {
    pub readers: usize,
    pub bulk_readers: usize,
    pub exclusive: bool,
    notify_delete: Option<Arc<AtomicBool>>,
}
/// A worker retains this lease until its file access has actually ended.
pub struct SessionLease {
    id: String,
    bulk: bool,
    path: PathBuf,
    leases: Leases,
    read_cache: float_view_session_sqlite::ReadCache,
    _root_lock: crate::root::RootLock,
}
impl SessionLease {
    pub fn read_cache(&self) -> &float_view_session_sqlite::ReadCache {
        &self.read_cache
    }

    pub fn path(&self) -> &std::path::Path {
        &self.path
    }
}
impl Drop for SessionLease {
    fn drop(&mut self) {
        if let Ok(mut leases) = self.leases.lock()
            && let Some(n) = leases.get_mut(&self.id)
        {
            n.readers -= 1;
            if self.bulk {
                n.bulk_readers -= 1;
            }
            if n.readers == 0 {
                if let Some(ready) = &n.notify_delete {
                    ready.store(true, Ordering::Release);
                }
                leases.remove(&self.id);
            }
        }
    }
}
impl ProductStore {
    pub fn lease_session(&self, id: &str) -> Result<SessionLease> {
        self.acquire_session_lease(id, false)
    }
    pub(crate) fn acquire_session_lease(&self, id: &str, exclusive: bool) -> Result<SessionLease> {
        self.acquire_session_lease_kind(id, exclusive, false)
    }
    pub(crate) fn lease_bulk_export_session(&self, id: &str) -> Result<SessionLease> {
        self.acquire_session_lease_kind(id, false, true)
    }
    fn acquire_session_lease_kind(
        &self,
        id: &str,
        exclusive: bool,
        bulk: bool,
    ) -> Result<SessionLease> {
        let path = self.session_path(id)?;
        let mut leases = self.leases.lock().map_err(|_| Error::Database)?;
        let admitted = leases
            .values()
            .map(|n| {
                if bulk {
                    n.bulk_readers
                } else {
                    n.readers - n.bulk_readers
                }
            })
            .sum::<usize>();
        if admitted
            >= if bulk {
                limits::MAX_BOARD_EXPORT_SESSIONS
            } else {
                6
            }
        {
            return Err(Error::Capacity);
        }
        if leases.get(id).is_some_and(|n| exclusive || n.exclusive) {
            return Err(Error::Busy);
        }
        let count = leases.entry(id.into()).or_default();
        count.readers += 1;
        if bulk {
            count.bulk_readers += 1;
        }
        count.exclusive = exclusive;
        Ok(SessionLease {
            bulk,
            id: id.into(),
            path,
            leases: self.leases.clone(),
            read_cache: self.read_cache.clone(),
            _root_lock: self.root_lock.clone(),
        })
    }
    /// Call after the runtime has detached/checkpointed its writer.
    pub fn close_session(&mut self, id: &str, at_ms: i64, reason: &str) -> Result<Option<Session>> {
        timestamp(at_ms)?;
        if reason.is_empty() || reason.len() > 128 {
            return Err(Error::InvalidInput);
        }
        let current = self.session(id)?;
        if current.state != "active" {
            return Ok(Some(current));
        }
        if at_ms < current.started_at_ms {
            return Err(Error::InvalidInput);
        }
        self.reconcile_session(id)?;
        let retain = self.should_retain(id)?;
        let revision = crate::next_revision(self.catalog_revision)?;
        let tx = self
            .catalog
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute("UPDATE session_catalog SET state='completed',ended_at_ms=?,close_reason=? WHERE session_id=? AND state='active'",params![at_ms,reason,id])?;
        tx.execute("DELETE FROM ride_checkpoint WHERE session_id=?", [id])?;
        tx.commit()?;
        self.catalog_revision = revision;
        if retain {
            Ok(Some(self.session(id)?))
        } else {
            self.discard_unretained_session(id)?;
            Ok(None)
        }
    }
    // Automatic retention decisions finish reclaiming provisional files
    // before close or startup returns. Explicit deletion acknowledges the
    // catalog change immediately and leaves reclamation to the process owner.
    fn discard_unretained_session(&mut self, id: &str) -> Result<()> {
        self.delete_session(id)?;
        self.cleanup_released_deletes()
    }
    fn should_retain(&self, id: &str) -> Result<bool> {
        let session = self.session(id)?;
        let db =
            Connection::open_with_flags(self.session_path(id)?, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        db.busy_timeout(std::time::Duration::from_millis(limits::SQLITE_BUSY_MS))?;
        let riding: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM sample WHERE ride_state='riding' AND sequence<=?)",
            [session.committed_sequence],
            |r| r.get(0),
        )?;
        let important: bool = db.query_row("SELECT EXISTS(SELECT 1 FROM session_event WHERE sequence<=? AND (kind IN ('session_marker','firmwareFaultHistory','imuTimeoutHistory') OR (kind='firmwareFault' AND json_extract(details_json,'$.value')<>'none') OR (kind='stopCondition' AND json_extract(details_json,'$.value')='imuTimeout') OR (kind='fatalErrorLatched' AND json_extract(details_json,'$.value')='active')))", [session.committed_event_sequence], |r| r.get(0))?;
        Ok(important
            || (riding
                && session.distance_m.unwrap_or(0.) >= self.settings()?.minimum_session_distance))
    }
    pub fn delete_session(&mut self, id: &str) -> Result<()> {
        validate_id(id)?;
        if self
            .leases
            .lock()
            .map_err(|_| Error::Database)?
            .get(id)
            .is_some_and(|n| n.exclusive)
        {
            return Err(Error::Busy);
        }
        let current: Option<(String, bool)> = self
            .catalog
            .query_row(
                "SELECT state,pending_delete FROM session_catalog WHERE session_id=?",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((state, pending)) = current else {
            return Ok(());
        };
        if state == "active" {
            return Err(Error::ActiveSession);
        }
        if !pending {
            let revision = crate::next_revision(self.catalog_revision)?;
            self.catalog.execute(
                "UPDATE session_catalog SET pending_delete=1 WHERE session_id=?",
                [id],
            )?;
            self.catalog_revision = revision;
        }
        // Deletion is final once the row is hidden. File removal can fail
        // independently and is retried by the same worker as board removal.
        self.deletes_ready.store(true, Ordering::Release);
        Ok(())
    }
    /// Returns whether this request committed a new removal.
    pub fn forget_board(&mut self, id: &str) -> Result<bool> {
        let board = match self.board(id) {
            Ok(board) => board,
            Err(Error::NotFound) => return Ok(false),
            Err(error) => return Err(error),
        };
        let leases = self.leases.lock().map_err(|_| Error::Database)?;
        for (session, _) in leases.iter().filter(|(_, lease)| lease.exclusive) {
            if self.session(session)?.device_history_id == board.device_history_id {
                return Err(Error::Busy);
            }
        }
        drop(leases);
        let tx = self
            .catalog
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let active:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM session_catalog WHERE device_history_id=? AND state='active')",[&board.device_history_id],|r|r.get(0))?;
        if active {
            return Err(Error::ActiveSession);
        }
        let revision = crate::next_revision(self.catalog_revision)?;
        tx.execute(
            "UPDATE session_catalog SET pending_delete=1 WHERE device_history_id=?",
            [&board.device_history_id],
        )?;
        let mut settings = crate::settings::read(&tx)?;
        if settings.auto_connect_saved_device_id.as_deref() == Some(id) {
            settings.auto_connect_saved_device_id = None;
            settings.revision = crate::next_revision(settings.revision)?;
            tx.execute(
                "UPDATE settings SET revision=?,json=? WHERE singleton=1",
                params![
                    settings.revision,
                    crate::json(&settings, limits::MAX_SETTINGS_BYTES)?
                ],
            )?;
        }
        tx.execute("DELETE FROM saved_device WHERE saved_device_id=?", [id])?;
        tx.commit()?;
        self.catalog_revision = revision;
        // The transaction is final. Let the process owner reclaim files and
        // report cleanup failures independently of the request.
        self.deletes_ready.store(true, Ordering::Release);
        Ok(true)
    }
    /// The process owner polls this signal. The catalog remains authoritative
    /// across shutdown, missed ticks and interrupted file removal.
    pub fn cleanup_released_deletes(&mut self) -> Result<()> {
        if self.deletes_ready.swap(false, Ordering::AcqRel)
            && let Err(error) = self.cleanup_deletes()
        {
            self.deletes_ready.store(true, Ordering::Release);
            return Err(error);
        }
        Ok(())
    }

    /// Repeatable bounded keyset batches. Leases prevent deleting files being
    /// read/exported; no reader or OS presentation callback owns catalog mutation.
    pub(crate) fn cleanup_deletes(&mut self) -> Result<()> {
        let mut after = String::new();
        loop {
            let rows = {
                let mut s=self.catalog.prepare("SELECT session_id,file_name FROM session_catalog WHERE pending_delete=1 AND session_id>? ORDER BY session_id LIMIT ?")?;
                s.query_map(params![after, limits::RECOVERY_BATCH], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?
            };
            if rows.is_empty() {
                break;
            }
            for (id, file) in rows {
                after = id.clone();
                // Register under the same lock as final release. Either the
                // last reader signals us, or it already left and we can unlink.
                if let Some(lease) = self
                    .leases
                    .lock()
                    .map_err(|_| Error::Database)?
                    .get_mut(&id)
                {
                    lease.notify_delete = Some(self.deletes_ready.clone());
                    continue;
                }
                let path = self.owned_session_path(&id, &file)?;
                remove_session_files(&path)?;
                self.catalog.execute(
                    "DELETE FROM session_catalog WHERE session_id=? AND pending_delete=1",
                    [id],
                )?;
            }
        }
        Ok(())
    }
    fn owned_session_path(&self, id: &str, name: &str) -> Result<PathBuf> {
        if name != format!("session-{id}.sqlite") || name.contains(['/', '\\']) {
            return Err(Error::UnsafePath);
        }
        Ok(self.root.join(name))
    }
    pub(crate) fn recover(&mut self) -> Result<()> {
        self.cleanup_deletes()?;
        let mut after = String::new();
        loop {
            let rows = {
                let mut s=self.catalog.prepare("SELECT session_id,state FROM session_catalog WHERE pending_delete=0 AND session_id>? ORDER BY session_id LIMIT ?")?;
                s.query_map(params![after, limits::RECOVERY_BATCH], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?
            };
            if rows.is_empty() {
                break;
            }
            for (id, state) in rows {
                after = id.clone();
                // The store starts with an empty cache. Keep the successful
                // integrity stamps for subsequent read-only history leases.
                let mut reader = float_view_session_sqlite::SessionReader::open_for_review(
                    self.session_path(&id)?,
                    Default::default(),
                    &self.read_cache,
                )?;
                self.apply_session_marker(&id, &reader.marker()?)?;
                drop(reader);
                if state == "active" && !self.recover_ride(&id)? {
                    let retain = self.should_retain(&id)?;
                    self.catalog.execute("UPDATE session_catalog SET state='interrupted',integrity='recovered',close_reason='process_interruption' WHERE session_id=? AND state='active'",[&id])?;
                    if !retain {
                        self.discard_unretained_session(&id)?;
                    }
                }
            }
        }
        self.recover_prune_progress()?;
        // A preview has no remaining requester after process death. Confirmed
        // batches stay pending on disk so another crash also requires consent.
        self.catalog.execute("UPDATE session_maintenance_job SET state=CASE
            WHEN state='cancel_requested' OR kind='prune_preview' THEN 'cancelled'
            ELSE 'pending' END WHERE singleton=1 AND state IN ('pending','running','cancel_requested')",[])?;
        self.awaiting_prune_resume = self
            .maintenance()?
            .is_some_and(|j| j.scope == "all" && j.kind == "prune" && j.state == "pending");
        Ok(())
    }
}
