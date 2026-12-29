use std::{
    ffi::OsString,
    os::windows::ffi::OsStringExt,
    path::{Path, PathBuf},
};
use webview2_com::CoTaskMemPWSTR;
use windows::{
    Win32::{
        Foundation::{ERROR_CANCELLED, HWND},
        System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
        UI::Shell::{
            Common::COMDLG_FILTERSPEC, FOS_FORCEFILESYSTEM, FOS_NOCHANGEDIR, FOS_OVERWRITEPROMPT,
            FOS_PATHMUSTEXIST, FileSaveDialog, IFileSaveDialog, SIGDN_FILESYSPATH,
        },
    },
    core::{HSTRING, PCWSTR, Result, w},
};

const TITLE: PCWSTR = w!("Save Float View export");

// Only the debug conformance host accepts its own dialog. The system's modal
// loop still dispatches the owner timer while Show is on the stack.
#[cfg(debug_assertions)]
thread_local! {
    static CONFIRM: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

#[cfg(debug_assertions)]
pub(super) fn confirm_for_test(owner: HWND) {
    use windows::Win32::{
        Foundation::{LPARAM, WPARAM},
        System::Threading::GetCurrentThreadId,
        UI::WindowsAndMessaging::{
            GW_OWNER, GetDlgItem, GetLastActivePopup, GetWindow, GetWindowTextW,
            GetWindowThreadProcessId, IDOK, PostMessageW, WM_COMMAND,
        },
    };
    if !CONFIRM.take() {
        return;
    }
    // SAFETY: require the exact modal child of this frame on this STA.
    // Send IDOK at most once and never target the foreground window by focus.
    unsafe {
        let dialog = GetLastActivePopup(owner);
        let mut title = [0; 64];
        if dialog != owner
            && GetWindowThreadProcessId(dialog, None) == GetCurrentThreadId()
            && GetWindow(dialog, GW_OWNER).ok() == Some(owner)
            && GetWindowTextW(dialog, &mut title) > 0
            && PCWSTR(title.as_ptr()).as_wide() == TITLE.as_wide()
            && GetDlgItem(Some(dialog), IDOK.0).is_ok()
            && PostMessageW(Some(dialog), WM_COMMAND, WPARAM(IDOK.0 as usize), LPARAM(0)).is_ok()
        {
            return;
        }
    }
    CONFIRM.set(true);
}

pub fn choose(hwnd: HWND, name: &str) -> Result<Option<PathBuf>> {
    // SAFETY: called on the owning STA outside of WebView callbacks. Show
    // borrows the live parent. The path is a COM-allocated UTF-16 string.
    unsafe {
        let dialog: IFileSaveDialog =
            CoCreateInstance(&FileSaveDialog, None, CLSCTX_INPROC_SERVER)?;
        dialog.SetTitle(TITLE)?;
        #[cfg(debug_assertions)]
        let test_root = if crate::host::testing() {
            use windows::Win32::UI::Shell::{
                FOS_DONTADDTORECENT, IShellItem, SHCreateItemFromParsingName,
            };
            // Exercise the real dialog in the disposable conformance root.
            let root = std::env::var_os("LOCALAPPDATA").unwrap();
            if std::env::var_os("FLOAT_VIEW_TEST_EXPORT").as_ref() != Some(&root)
                || Path::new(name).file_name() != Some(name.as_ref())
                || Path::new(&root).join(name).try_exists().unwrap_or(true)
            {
                return Ok(None);
            }
            let item: IShellItem =
                SHCreateItemFromParsingName(&HSTRING::from(root.as_os_str()), None)?;
            dialog.SetOptions(dialog.GetOptions()? | FOS_DONTADDTORECENT)?;
            dialog.SetFolder(&item)?;
            Some(PathBuf::from(root))
        } else {
            None
        };
        dialog.SetOptions(
            dialog.GetOptions()?
                | FOS_FORCEFILESYSTEM
                | FOS_NOCHANGEDIR
                | FOS_OVERWRITEPROMPT
                | FOS_PATHMUSTEXIST,
        )?;
        dialog.SetFileName(&HSTRING::from(name))?;
        if let Some(ext) = Path::new(name).extension().and_then(|ext| ext.to_str()) {
            let pattern = HSTRING::from(format!("*.{ext}"));
            let label = HSTRING::from(format!("{} file (*.{ext})", ext.to_uppercase()));
            dialog.SetFileTypes(&[COMDLG_FILTERSPEC {
                pszName: PCWSTR(label.as_ptr()),
                pszSpec: PCWSTR(pattern.as_ptr()),
            }])?;
            dialog.SetDefaultExtension(&HSTRING::from(ext))?;
        }
        #[cfg(debug_assertions)]
        CONFIRM.set(test_root.is_some());
        let result = dialog.Show(Some(hwnd));
        #[cfg(debug_assertions)]
        CONFIRM.set(false);
        if let Err(error) = result {
            if error.code() == ERROR_CANCELLED.to_hresult() {
                return Ok(None);
            }
            return Err(error);
        }
        let path = CoTaskMemPWSTR::from(dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?);
        let destination = PathBuf::from(OsString::from_wide(path.as_ref().as_pcwstr().as_wide()));
        #[cfg(debug_assertions)]
        if test_root.is_some_and(|root| destination != root.join(name)) {
            return Ok(None);
        }
        Ok(Some(destination))
    }
}

/// Only expose a complete archive. Use a new file in the chosen directory so
/// a failed copy (for example, a full removable drive) preserves the old file.
pub fn publish(source: &Path, destination: &Path) -> std::io::Result<()> {
    let mut source = std::fs::File::open(source)?;
    write_export(&mut source, destination)
}

fn write_export(source: &mut impl std::io::Read, destination: &Path) -> std::io::Result<()> {
    use std::{fs, io};
    for index in 0..8 {
        let name = format!(".float-view-{}-{index}.tmp", std::process::id());
        let staging = destination.with_file_name(name);
        if staging == destination {
            continue;
        }
        let mut file = match fs::File::create_new(&staging) {
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            result => result?,
        };
        let copied = io::copy(source, &mut file).and_then(|_| file.sync_all());
        drop(file);
        return copied
            .and_then(|_| fs::rename(&staging, destination))
            .inspect_err(|_| {
                let _ = fs::remove_file(&staging);
            });
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        io::{self, Read},
    };

    #[test]
    fn incomplete_exports_preserve_existing_files() -> io::Result<()> {
        struct Broken;
        impl Read for Broken {
            fn read(&mut self, _: &mut [u8]) -> io::Result<usize> {
                Err(io::Error::other("read failed"))
            }
        }
        let dir = std::env::temp_dir().join(format!("float-view-save-{}", std::process::id()));
        fs::create_dir(&dir)?;
        let file = dir.join("snow 雪.zip");
        fs::write(&file, b"previous")?;
        assert!(write_export(&mut b"partial".as_slice().chain(Broken), &file).is_err());
        assert_eq!(fs::read(&file)?, b"previous");
        assert_eq!(fs::read_dir(&dir)?.count(), 1);
        write_export(&mut b"complete".as_slice(), &file)?;
        assert_eq!(fs::read(file)?, b"complete");
        fs::remove_dir_all(dir)
    }
}
