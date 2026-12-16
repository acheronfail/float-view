//! One validated file state per server. Never retain a database handle or a lease.
use super::energy::EnergyIndex;
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

#[derive(Default, Clone)]
pub struct ReadCache(Arc<Mutex<Option<Arc<Validated>>>>);

pub(super) struct Validated {
    files: Files,
    pub(super) energy: Mutex<Option<Arc<EnergyIndex>>>,
}

#[derive(PartialEq, Eq)]
struct Stamp {
    device: u64,
    inode: u64,
    length: u64,
    modified: (i64, i64),
    changed: (i64, i64),
}

#[derive(PartialEq, Eq)]
pub(super) struct Files {
    path: PathBuf,
    database: Stamp,
    wal: Option<Stamp>,
}

impl Files {
    #[cfg(unix)]
    pub(super) fn read(path: &Path) -> Option<Self> {
        use std::os::unix::fs::MetadataExt;
        let stamp = |m: std::fs::Metadata| Stamp {
            device: m.dev(),
            inode: m.ino(),
            length: m.len(),
            modified: (m.mtime(), m.mtime_nsec()),
            changed: (m.ctime(), m.ctime_nsec()),
        };
        let mut wal = path.as_os_str().to_owned();
        wal.push("-wal");
        let database = stamp(std::fs::metadata(path).ok()?);
        let wal = match std::fs::metadata(wal) {
            Ok(m) => Some(stamp(m)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(_) => return None,
        };
        Some(Self {
            path: path.to_owned(),
            database,
            wal,
        })
    }
    #[cfg(not(unix))]
    pub(super) fn read(_: &Path) -> Option<Self> {
        None
    }
}

impl Validated {
    pub(super) fn unchanged(&self) -> bool {
        Files::read(&self.files.path).as_ref() == Some(&self.files)
    }
}

impl ReadCache {
    pub(super) fn find(&self, files: &Files) -> Option<Arc<Validated>> {
        self.0
            .lock()
            .ok()?
            .as_ref()
            .filter(|v| v.files == *files)
            .cloned()
    }

    pub(super) fn publish(&self, files: Files) -> Option<Arc<Validated>> {
        let mut slot = self.0.lock().ok()?;
        if let Some(entry) = slot.as_ref().filter(|v| v.files == files) {
            return Some(entry.clone());
        }
        let entry = Arc::new(Validated {
            files,
            energy: Mutex::default(),
        });
        *slot = Some(entry.clone());
        Some(entry)
    }
}
