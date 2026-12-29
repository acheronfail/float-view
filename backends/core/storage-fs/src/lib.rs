//! Native filesystem operations shared by the store, session writer and diagnostics.
//! Callers retain ownership of staging, naming, transactions and recovery.
#![deny(unsafe_op_in_unsafe_fn)]

use std::{fs, io, path::Path};

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::{available_bytes, replace};

#[cfg(unix)]
pub fn available_bytes(root: &Path) -> io::Result<u64> {
    let space = rustix::fs::statvfs(root)?;
    Ok(space.f_bavail.saturating_mul(space.f_frsize))
}

#[cfg(unix)]
pub fn replace(from: &Path, to: &Path) -> io::Result<()> {
    fs::rename(from, to)
}

pub fn sync_file(path: &Path) -> io::Result<()> {
    // Windows FlushFileBuffers requires a writable handle.
    fs::OpenOptions::new()
        .read(true)
        .write(cfg!(windows))
        .open(path)?
        .sync_all()
}

/// Windows publishes each rename with MOVEFILE_WRITE_THROUGH. Directory
/// handles do not support the Unix fsync operation.
pub fn sync_directory(_path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    fs::File::open(_path)?.sync_all()?;
    Ok(())
}

pub fn owned_entry(path: &Path, directory: bool) -> io::Result<bool> {
    let meta = path.symlink_metadata()?;
    if (directory && !meta.is_dir()) || (!directory && !meta.is_file()) {
        return Ok(false);
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        Ok(directory || meta.nlink() == 1)
    }
    #[cfg(windows)]
    windows::ordinary(path, &meta, directory)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publish_and_check_links() -> io::Result<()> {
        let root = std::env::temp_dir().join(format!("float-view-fs-{}", std::process::id()));
        fs::create_dir(&root)?;
        let tmp = root.join("new");
        let dest = root.join("original");
        fs::write(&dest, b"old")?;
        fs::write(&tmp, b"new")?;
        sync_file(&tmp)?;
        replace(&tmp, &dest)?;
        sync_directory(&root)?;
        assert_eq!(fs::read(&dest)?, b"new");
        assert!(owned_entry(&root, true)? && owned_entry(&dest, false)?);
        assert!(!owned_entry(&root, false)? && !owned_entry(&dest, true)?);
        assert!(available_bytes(&root)? > 0);
        fs::hard_link(&dest, &tmp)?;
        assert!(!owned_entry(&dest, false)?);
        fs::remove_dir_all(root)
    }
}
