//! The session-local event is both the ownership handle and a coalesced Open
//! request. Acquire it before opening storage or starting any OS workers.
use std::{
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
};
use windows::{
    Win32::{
        Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, WAIT_OBJECT_0},
        System::{
            Power::{ES_CONTINUOUS, ES_SYSTEM_REQUIRED, SetThreadExecutionState},
            Threading::{CreateEventW, SetEvent, WaitForSingleObject},
        },
        UI::WindowsAndMessaging::{
            AllowSetForegroundWindow, FindWindowW, GetWindowThreadProcessId,
        },
    },
    core::{HSTRING, Result},
};

pub struct Instance {
    event: HANDLE,
    pub class: HSTRING,
}
impl Instance {
    pub fn start(test: Option<&Path>) -> Result<Option<Self>> {
        let mut class = String::from("fail.acheron.floatview.desktop");
        if let Some(root) = test {
            let mut hash = DefaultHasher::new();
            root.hash(&mut hash);
            class.push_str(&format!(".test.{:x}", hash.finish()));
        }
        let name = HSTRING::from(format!(r"Local\{class}"));
        let class = HSTRING::from(class);
        // SAFETY: CreateEvent returns a new owned handle, even for a second
        // launch. Read last-error immediately before any other Windows call.
        unsafe {
            let event = CreateEventW(None, false, false, &name)?;
            let existed = GetLastError() == ERROR_ALREADY_EXISTS;
            let instance = Self { event, class };
            if !existed {
                return Ok(Some(instance));
            }
            if let Ok(hwnd) = FindWindowW(&instance.class, None) {
                let mut pid = 0;
                GetWindowThreadProcessId(hwnd, Some(&mut pid));
                if pid != 0 {
                    let _ = AllowSetForegroundWindow(pid);
                }
            }
            SetEvent(instance.event)?;
        }
        Ok(None)
    }
    pub fn requested(&self) -> bool {
        // SAFETY: poll without blocking and automatically reset on consumption.
        unsafe { WaitForSingleObject(self.event, 0) == WAIT_OBJECT_0 }
    }
}
impl Drop for Instance {
    fn drop(&mut self) {
        // SAFETY: the instance is the sole owner of this handle.
        let _ = unsafe { CloseHandle(self.event) };
    }
}

#[derive(Default)]
pub struct Power(bool);
impl Power {
    pub fn recording(&mut self, recording: bool) {
        if self.0 == recording {
            return;
        }
        let mut flags = ES_CONTINUOUS;
        if recording {
            flags |= ES_SYSTEM_REQUIRED;
        }
        // SAFETY: set and clear the request on the service driver's thread.
        // Never request display wake or prevent an explicit user sleep.
        if unsafe { SetThreadExecutionState(flags) }.0 != 0 {
            self.0 = recording
        }
    }
}
impl Drop for Power {
    fn drop(&mut self) {
        self.recording(false);
    }
}
