use super::Status;
use std::cell::Cell;
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, POINT, WPARAM},
        UI::{Shell::*, WindowsAndMessaging::*},
    },
    core::{HSTRING, Result, w},
};

const CALLBACK: u32 = WM_APP + 1;
const KEY_SELECT: u32 = NIN_SELECT | 1;
pub const EXIT: usize = 0x1000;
const OPEN: usize = 1;
thread_local! {
    static TASKBAR:Cell<u32>=const {Cell::new(0)};
    static RESET:Cell<bool>=const {Cell::new(false)};
    static CLICK:Cell<Option<Command>>=const {Cell::new(None)};
}

#[derive(Clone, Copy)]
pub enum Command {
    Open,
    Quit,
    Menu(POINT),
}

pub fn message(msg: u32, wparam: WPARAM, lparam: LPARAM) -> bool {
    if msg != 0 && msg == TASKBAR.get() {
        RESET.set(true);
        return true;
    }
    if msg != CALLBACK {
        return false;
    }
    match lparam.0 as u16 as u32 {
        NIN_SELECT | KEY_SELECT => CLICK.set(Some(Command::Open)),
        WM_CONTEXTMENU => CLICK.set(Some(Command::Menu(POINT {
            x: wparam.0 as i16 as i32,
            y: (wparam.0 >> 16) as i16 as i32,
        }))),
        _ => {}
    }
    true
}

pub struct Tray {
    data: NOTIFYICONDATAW,
    pub available: bool,
}

impl Tray {
    pub fn new(hwnd: HWND, status: &Status) -> Self {
        // SAFETY: the class owns the shared icon for the life of the frame.
        let data = unsafe {
            TASKBAR.set(RegisterWindowMessageW(w!("TaskbarCreated")));
            NOTIFYICONDATAW {
                cbSize: size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: 1,
                uFlags: NIF_ICON | NIF_MESSAGE | NIF_TIP | NIF_SHOWTIP,
                uCallbackMessage: CALLBACK,
                hIcon: HICON(GetClassLongPtrW(hwnd, GCLP_HICON) as _),
                ..Default::default()
            }
        };
        let mut tray = Self {
            data,
            available: false,
        };
        tray.update(status);
        tray
    }
    pub fn update(&mut self, status: &Status) {
        self.data.szTip.fill(0);
        for (out, c) in self
            .data
            .szTip
            .iter_mut()
            .take(127)
            .zip(status.label().encode_utf16())
        {
            *out = c;
        }
        // SAFETY: data contains a live HWND, shared icon and bounded UTF-16
        // tooltip. Use version 4 for keyboard selection and context coordinates.
        unsafe {
            if self.available && Shell_NotifyIconW(NIM_MODIFY, &self.data).as_bool() {
                return;
            }
            self.data.Anonymous.uVersion = NOTIFYICON_VERSION_4;
            self.available = Shell_NotifyIconW(NIM_ADD, &self.data).as_bool();
            if self.available && !Shell_NotifyIconW(NIM_SETVERSION, &self.data).as_bool() {
                self.remove();
            }
        }
    }
    pub fn poll(&mut self, status: &Status) -> Option<Command> {
        if RESET.take() {
            self.available = false;
            self.update(status);
        }
        match CLICK.take() {
            Some(Command::Menu(point)) => self.menu(status, point).ok().flatten(),
            other => other,
        }
    }
    fn menu(&self, status: &Status, mut point: POINT) -> Result<Option<Command>> {
        let hwnd = self.data.hWnd;
        // SAFETY: show the menu outside callbacks, release it on every path
        // and restore shell focus when the menu is dismissed.
        unsafe {
            let menu = CreatePopupMenu()?;
            let mut run = || -> Result<Option<Command>> {
                AppendMenuW(
                    menu,
                    MF_STRING | MF_GRAYED,
                    0,
                    &HSTRING::from(status.label()),
                )?;
                AppendMenuW(menu, MF_SEPARATOR, 0, None)?;
                AppendMenuW(menu, MF_STRING, OPEN, w!("&Open Float View"))?;
                AppendMenuW(menu, MF_STRING, EXIT, w!("&Quit Float View"))?;
                SetMenuDefaultItem(menu, OPEN as u32, 0)?;
                if point.x == -1 && point.y == -1 {
                    GetCursorPos(&mut point)?;
                }
                let _ = SetForegroundWindow(hwnd);
                let selected = TrackPopupMenu(
                    menu,
                    TPM_RETURNCMD | TPM_RIGHTBUTTON,
                    point.x,
                    point.y,
                    None,
                    hwnd,
                    None,
                );
                let _ = PostMessageW(Some(hwnd), WM_NULL, WPARAM(0), LPARAM(0));
                Ok(match selected.0 as usize {
                    OPEN => Some(Command::Open),
                    EXIT => Some(Command::Quit),
                    _ => {
                        let _ = Shell_NotifyIconW(NIM_SETFOCUS, &self.data);
                        None
                    }
                })
            };
            let result = run();
            let _ = DestroyMenu(menu);
            result
        }
    }
    fn remove(&mut self) {
        if self.available {
            // SAFETY: the parent window outlives this tray registration.
            let _ = unsafe { Shell_NotifyIconW(NIM_DELETE, &self.data) };
            self.available = false;
        }
    }
}
impl Drop for Tray {
    fn drop(&mut self) {
        self.remove()
    }
}
