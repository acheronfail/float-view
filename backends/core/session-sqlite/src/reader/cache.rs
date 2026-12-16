//! Keep integrity stamps from startup and observations for one file only.
//! Never retain a database handle or lease.
use super::energy::EnergyIndex;
use std::{
    collections::VecDeque,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

#[derive(Default, Clone)]
pub struct ReadCache(Arc<Mutex<Entries>>);

#[derive(Default)]
struct Entries {
    previous: VecDeque<Files>,
    current: Option<Arc<Validated>>,
}

const MAX_STAMPS: usize = 256;

pub(super) struct Validated {
    files: Files,
    pub(super) series: Mutex<super::series::Windows>,
    pub(super) energy: Mutex<Option<Arc<EnergyIndex>>>,
}

#[derive(Clone, PartialEq, Eq)]
struct Stamp {
    device: u64,
    inode: u64,
    length: u64,
    modified: (i64, i64),
    changed: (i64, i64),
}

#[derive(Clone, PartialEq, Eq)]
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
        let mut entries = self.0.lock().ok()?;
        if let Some(entry) = entries.current.as_ref().filter(|v| v.files == *files) {
            return Some(entry.clone());
        }
        let index = entries.previous.iter().position(|f| f == files)?;
        let files = entries.previous.remove(index)?;
        Some(entries.activate(files))
    }

    pub(super) fn publish(&self, files: Files) -> Option<Arc<Validated>> {
        Some(self.0.lock().ok()?.activate(files))
    }
}

impl Entries {
    fn activate(&mut self, files: Files) -> Arc<Validated> {
        if let Some(entry) = self.current.as_ref().filter(|v| v.files == files) {
            return entry.clone();
        }
        if let Some(old) = self.current.take()
            && old.files.path != files.path
        {
            self.previous.push_front(old.files.clone());
        }
        self.previous.retain(|f| f.path != files.path);
        self.previous.truncate(MAX_STAMPS - 1);
        let entry = Arc::new(Validated {
            files,
            energy: Mutex::default(),
            series: Mutex::default(),
        });
        self.current = Some(entry.clone());
        entry
    }
}
