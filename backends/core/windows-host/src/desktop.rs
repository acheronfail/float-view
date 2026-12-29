//! One Win32 UI apartment. The worker exchanges only owned values with it.
//! No window callback calls into the service or holds a lock across a dialog.
mod save;
mod tray;
mod webview;

use crate::{lifetime::Instance, location::Location};
use float_view_backend_service::os::Fact;
use float_view_loopback_server::{backend::Backend, protocol::Platform, server::Server};
use std::time::{Duration, Instant};
use std::{
    cell::Cell,
    path::{Path, PathBuf},
    rc::Rc,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use webview::{Action, View};
use windows::Devices::Geolocation::{GeolocationAccessStatus, Geolocator};
use windows::{
    Win32::{
        Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM},
        Graphics::{
            Dwm::{DWMWA_USE_IMMERSIVE_DARK_MODE, DwmSetWindowAttribute},
            Gdi::{
                DC_BRUSH, FillRect, GetStockObject, HBRUSH, HDC, InvalidateRect, SetDCBrushColor,
            },
        },
        System::LibraryLoader::GetModuleHandleW,
        UI::{HiDpi::*, WindowsAndMessaging::*},
    },
    core::{BOOL, HSTRING, PCWSTR, w},
};
use windows_future::{AsyncStatus, IAsyncOperation};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Default, Clone)]
pub struct Ui(Arc<Mutex<State>>);

#[derive(Default, Clone, PartialEq, Eq)]
struct Status {
    theme: String,
    connected: bool,
    recording: bool,
}

impl Status {
    fn label(&self) -> &'static str {
        if self.recording {
            "Float View — Recording"
        } else if self.connected {
            "Float View — Connected"
        } else {
            "Float View"
        }
    }
}

#[derive(Default)]
struct State {
    open: bool,
    active: Option<bool>,
    status: Status,
    export: Option<Export>,
    location: Option<Prompt>,
}

enum Prompt {
    Request(u64, Instant),
    Pending(u64, Instant, IAsyncOperation<GeolocationAccessStatus>),
    Done(u64, Option<GeolocationAccessStatus>),
}

enum Export {
    Pending(u64, String, String),
    Saving,
    Copying(u64, std::thread::JoinHandle<std::io::Result<()>>),
    Finished(u64),
}

impl Ui {
    pub fn present(&self, id: u64, path: String, name: String) -> bool {
        let mut state = self.0.lock().unwrap();
        if !state.open || state.export.is_some() {
            return false;
        }
        state.export = Some(Export::Pending(id, path, name));
        true
    }
    pub fn status(&self, theme: String, connected: bool, recording: bool) {
        self.0.lock().unwrap().status = Status {
            theme,
            connected,
            recording,
        };
    }
    pub fn request_location(&self, id: u64) -> bool {
        let mut state = self.0.lock().unwrap();
        if !state.open || state.location.is_some() {
            return false;
        }
        state.location = Some(Prompt::Request(id, Instant::now()));
        true
    }
    fn permission(&self, hwnd: HWND) {
        let prompt = {
            let mut state = self.0.lock().unwrap();
            if matches!(state.location, None | Some(Prompt::Done(..))) {
                return;
            }
            state.location.take().unwrap()
        };
        // No service or UI mutex across the system prompt. WinRT requires
        // RequestAccessAsync to begin on the foreground UI thread.
        let next = match prompt {
            Prompt::Request(id, start) => {
                // SAFETY: compare handles without dereferencing them.
                if start.elapsed() <= Duration::from_secs(2)
                    && unsafe { GetForegroundWindow() } == hwnd
                    && let Ok(op) = Geolocator::RequestAccessAsync()
                {
                    Prompt::Pending(id, start, op)
                } else {
                    Prompt::Done(id, None)
                }
            }
            Prompt::Pending(id, start, op) => match op.Status() {
                Ok(AsyncStatus::Started) if start.elapsed() < Duration::from_secs(29) => {
                    Prompt::Pending(id, start, op)
                }
                Ok(AsyncStatus::Completed) => Prompt::Done(id, op.GetResults().ok()),
                _ => {
                    let _ = op.Cancel();
                    Prompt::Done(id, None)
                }
            },
            other => other,
        };
        self.0.lock().unwrap().location = Some(next);
    }
    pub fn drain(&self, location: &mut Location) -> Vec<Fact> {
        let mut state = self.0.lock().unwrap();
        let mut facts = Vec::new();
        if let Some(foreground) = state.active.take() {
            facts.push(Fact::Foreground { foreground });
        }
        if let Some(Export::Finished(id)) = state.export {
            state.export = None;
            facts.push(Fact::PresentationFinished { id });
        }
        let result = if let Some(Prompt::Done(id, status)) = state.location {
            state.location = None;
            Some((id, status))
        } else {
            None
        };
        drop(state);
        if let Some((id, status)) = result {
            facts.push(Fact::UiCompleted {
                id,
                success: location.requested(status),
            });
        }
        facts
    }
    fn opened(&self, open: bool) {
        let mut state = self.0.lock().unwrap();
        state.open = open;
        state.active = Some(open);
        if !open && let Some(Export::Pending(id, ..)) = state.export {
            state.export = Some(Export::Finished(id));
        }
        if !open {
            match state.location.take() {
                Some(Prompt::Request(id, _)) => state.location = Some(Prompt::Done(id, None)),
                Some(Prompt::Pending(id, _, op)) => {
                    state.location = Some(Prompt::Done(id, None));
                    drop(state);
                    let _ = op.Cancel();
                }
                other => state.location = other,
            }
        }
    }
    pub fn finish_copy(&self, wait: bool) {
        let (id, worker) = {
            let mut state = self.0.lock().unwrap();
            let Some(Export::Copying(_, worker)) = &state.export else {
                return;
            };
            if !wait && !worker.is_finished() {
                return;
            }
            let Some(Export::Copying(id, worker)) = state.export.replace(Export::Saving) else {
                unreachable!()
            };
            (id, worker)
        };
        self.finish_export(id, matches!(worker.join(), Ok(Ok(()))));
    }
    fn finish_export(&self, id: u64, success: bool) {
        self.0.lock().unwrap().export = Some(Export::Finished(id));
        if !success {
            error("Could not save the export. Check the destination and available space.");
        }
    }
    fn save(&self, hwnd: HWND) {
        self.finish_copy(false);
        let (id, path, name) = {
            let mut state = self.0.lock().unwrap();
            if !matches!(state.export, Some(Export::Pending(..))) {
                return;
            }
            let Some(Export::Pending(id, path, name)) = state.export.replace(Export::Saving) else {
                unreachable!()
            };
            (id, path, name)
        };
        match save::choose(hwnd, &name) {
            Ok(None) => self.finish_export(id, true),
            Ok(Some(destination)) => {
                let worker = std::thread::Builder::new()
                    .name("windows-export".into())
                    .spawn(move || save::publish(Path::new(&path), &destination));
                if let Ok(worker) = worker {
                    self.0.lock().unwrap().export = Some(Export::Copying(id, worker));
                } else {
                    self.finish_export(id, false);
                }
            }
            Err(_) => self.finish_export(id, false),
        }
    }
}

pub fn settings(uri: &'static str) -> bool {
    // SAFETY: only fixed Windows Settings pages reach the shell.
    unsafe {
        windows::Win32::UI::Shell::ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(uri),
            None,
            None,
            SW_SHOWNORMAL,
        )
        .0 as isize
            > 32
    }
}

pub fn error(text: &str) {
    // SAFETY: both strings remain valid through the synchronous dialog.
    unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(text),
            w!("Float View"),
            MB_OK | MB_ICONERROR,
        );
    }
}

// WndProc is reentrant, even during CreateWindow, COM calls and dialogs.
// Coalesce signals on this thread, then handle them outside the callback.
thread_local! {
    static RESIZE:Cell<bool>=const {Cell::new(false)};
    static FOCUS:Cell<bool>=const {Cell::new(false)};
    static ACTIVE:Cell<Option<bool>>=const {Cell::new(None)};
    static CLOSE:Cell<bool>=const {Cell::new(false)};
    static QUIT:Cell<bool>=const {Cell::new(false)};
    static DARK:Cell<bool>=const {Cell::new(false)};
    static STYLE:Cell<bool>=const {Cell::new(false)};
}
unsafe extern "system" fn events(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    // SAFETY: Windows supplies the correct window and message-specific data
    // until return. Pointers are never stored or accessed after dispatch.
    unsafe {
        if tray::message(msg, wparam, lparam) {
            return LRESULT(0);
        }
        match msg {
            #[cfg(debug_assertions)]
            WM_TIMER => save::confirm_for_test(hwnd),
            WM_SYSCOMMAND if wparam.0 & 0xfff0 == tray::EXIT => {
                QUIT.set(true);
                return LRESULT(0);
            }
            WM_ERASEBKGND => {
                let dc = HDC(wparam.0 as _);
                let mut area = RECT::default();
                if GetClientRect(hwnd, &mut area).is_ok() {
                    let old =
                        SetDCBrushColor(dc, COLORREF(if DARK.get() { 0x170602 } else { 0xfcfaf8 }));
                    FillRect(dc, &area, HBRUSH(GetStockObject(DC_BRUSH).0));
                    SetDCBrushColor(dc, old);
                    return LRESULT(1);
                }
            }
            WM_CLOSE => {
                CLOSE.set(true);
                return LRESULT(0);
            }
            WM_ENDSESSION if wparam.0 != 0 => QUIT.set(true),
            WM_SIZE | WM_MOVE => RESIZE.set(true),
            WM_SETFOCUS => FOCUS.set(true),
            WM_ACTIVATEAPP => ACTIVE.set(Some(wparam.0 != 0)),
            WM_SETTINGCHANGE | WM_THEMECHANGED => STYLE.set(true),
            WM_DPICHANGED => {
                let pos = *(lparam.0 as *const RECT);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    pos.left,
                    pos.top,
                    pos.right - pos.left,
                    pos.bottom - pos.top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
                return LRESULT(0);
            }
            WM_GETMINMAXINFO => {
                let info = &mut *(lparam.0 as *mut MINMAXINFO);
                let dpi = GetDpiForWindow(hwnd) as i32;
                info.ptMinTrackSize.x = 360 * dpi / 96;
                info.ptMinTrackSize.y = 420 * dpi / 96;
                return LRESULT(0);
            }
            _ => {}
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }
}

struct Frame(HWND);
impl Drop for Frame {
    fn drop(&mut self) {
        // SAFETY: the frame is created and disposed on this thread.
        unsafe {
            let _ = DestroyWindow(self.0);
        }
    }
}
impl Frame {
    fn new(name: &HSTRING) -> Result<Self> {
        // SAFETY: register a process-lifetime window class with shared
        // cursor/icon/brush resources before creating the single top-level frame.
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let module = GetModuleHandleW(None)?.into();
            let class = WNDCLASSW {
                hInstance: module,
                lpfnWndProc: Some(events),
                lpszClassName: PCWSTR(name.as_ptr()),
                hCursor: LoadCursorW(None, IDC_ARROW)?,
                hIcon: LoadIconW(Some(module), PCWSTR(1 as _))?,
                ..Default::default()
            };
            if RegisterClassW(&class) == 0 {
                return Err(windows::core::Error::from_thread().into());
            }
            let dpi = GetDpiForSystem() as i32;
            let mut work = RECT::default();
            SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some((&raw mut work).cast()),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )?;
            let width = (1100 * dpi / 96).min(work.right - work.left);
            let height = (760 * dpi / 96).min(work.bottom - work.top);
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                class.lpszClassName,
                w!("Float View"),
                WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                (work.left + work.right - width) / 2,
                (work.top + work.bottom - height) / 2,
                width,
                height,
                None,
                None,
                Some(module),
                None,
            )?;
            let frame = Self(hwnd);
            let menu = GetSystemMenu(hwnd, false);
            let _ = AppendMenuW(menu, MF_SEPARATOR, 0, None);
            let _ = AppendMenuW(menu, MF_STRING, tray::EXIT, w!("&Quit Float View\tCtrl+Q"));
            if SetTimer(Some(hwnd), 1, 80, None) == 0 {
                return Err("Could not start the desktop event timer".into());
            }
            Ok(frame)
        }
    }
    fn show(&self) {
        // SAFETY: the live top-level window belongs to this UI thread.
        unsafe {
            let _ = ShowWindow(
                self.0,
                if IsIconic(self.0).as_bool() {
                    SW_RESTORE
                } else {
                    SW_SHOW
                },
            );
            let _ = SetForegroundWindow(self.0);
        }
    }
    fn style(&self, status: &Status) -> bool {
        let dark = match status.theme.as_str() {
            "dark" => true,
            "light" => false,
            _ => windows::UI::ViewManagement::UISettings::new()
                .and_then(|s| s.GetColorValue(windows::UI::ViewManagement::UIColorType::Background))
                .is_ok_and(|c| u16::from(c.R) + u16::from(c.G) + u16::from(c.B) < 384),
        };
        let enabled = BOOL::from(dark);
        // SAFETY: both inputs are copied synchronously by Windows.
        unsafe {
            if DARK.replace(dark) != dark {
                let _ = InvalidateRect(Some(self.0), None, true);
            }
            let _ = SetWindowTextW(self.0, &HSTRING::from(status.label()));
            let _ = DwmSetWindowAttribute(
                self.0,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                (&raw const enabled).cast(),
                size_of::<BOOL>() as u32,
            );
        }
        dark
    }
}

// Drop the WebView before stopping the window's listener. A new view gets
// a new token. Backend remains process-owned.
struct Window {
    view: Rc<View>,
    server: Server,
}
impl Window {
    fn open(
        frame: &Frame,
        ui: &Ui,
        html: &[u8],
        backend: Arc<Backend>,
        folder: &Path,
    ) -> Result<Self> {
        let server = Server::with_backend(Platform::Windows, html, backend)
            .map_err(|_| "Could not initialize the app page")?;
        let port = server
            .start(0)
            .map_err(|_| "Could not start the local listener")?;
        let status = ui.0.lock().unwrap().status.clone();
        let dark = frame.style(&status);
        frame.show();
        ui.opened(true);
        Ok(Self {
            view: View::start(frame.0, port, folder, dark),
            server,
        })
    }
    fn close(self, ui: &Ui) -> Result<()> {
        ui.opened(false);
        drop(self.view);
        self.server
            .stop()
            .map_err(|_| "Could not stop the local listener")?;
        Ok(())
    }
}

pub fn run(
    instance: &Instance,
    ui: &Ui,
    html: &[u8],
    backend: Arc<Backend>,
    folder: PathBuf,
    stop: &AtomicBool,
) -> Result<()> {
    let frame = Frame::new(&instance.class)?;
    let open = || Window::open(&frame, ui, html, backend.clone(), &folder);
    let mut status = ui.0.lock().unwrap().status.clone();
    let mut tray = tray::Tray::new(frame.0, &status);
    let mut window = Some(open()?);
    loop {
        let mut msg = MSG::default();
        // SAFETY: dispatch the creating STA's messages without filtering
        // out hidden WebView2 windows or holding a service mutex.
        unsafe {
            match GetMessageW(&mut msg, None, 0, 0).0 {
                -1 => return Err(windows::core::Error::from_thread().into()),
                0 => break,
                _ => {}
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        let tick = msg.message == WM_TIMER && msg.hwnd == frame.0;
        if let Some(active) = ACTIVE.take()
            && window.is_some()
        {
            ui.0.lock().unwrap().active = Some(active);
        }
        let command = tray.poll(&status);
        let action = window.as_ref().and_then(|w| w.view.action.take());
        if stop.load(Ordering::Acquire)
            || QUIT.get()
            || matches!(command, Some(tray::Command::Quit))
            || action == Some(Action::Quit)
        {
            break;
        }
        if (CLOSE.take() || action == Some(Action::Close)) && window.is_some() {
            // Check registration before hiding the only way to quit.
            tray.update(&status);
            if !tray.available {
                // SAFETY: synchronous prompt outside the WebView callbacks.
                if unsafe {
                    MessageBoxW(
                        Some(frame.0),
                        w!(
                            "The system tray is unavailable. Quit Float View and stop background work?"
                        ),
                        w!("Float View"),
                        MB_YESNO | MB_DEFBUTTON2 | MB_ICONWARNING,
                    )
                } == IDYES
                {
                    break;
                }
            } else {
                // SAFETY: retain the HWND for shell messages only.
                unsafe {
                    let _ = ShowWindow(frame.0, SW_HIDE);
                }
                window.take().unwrap().close(ui)?;
            }
        }
        if let Some(current) = &window {
            current.view.open_external();
            if RESIZE.take() && current.view.size().is_err() {
                current.view.failed();
            }
            if FOCUS.take() {
                current.view.focus();
            }
            if action == Some(Action::Reload) {
                current.view.reload();
            }
            if action == Some(Action::Failed) || current.view.timed_out() {
                window.take().unwrap().close(ui)?;
                // SAFETY: synchronous recovery with a live parent on the STA.
                if unsafe {
                    MessageBoxW(
                        Some(frame.0),
                        w!(
                            "Float View could not load the app. Install or repair Microsoft Edge WebView2 Runtime, then retry.\n\nCancel quits Float View and stops any recording."
                        ),
                        w!("Float View"),
                        MB_RETRYCANCEL | MB_ICONERROR,
                    )
                } != IDRETRY
                {
                    break;
                }
                window = Some(open()?);
            }
        }
        if tick {
            let next = ui.0.lock().unwrap().status.clone();
            if STYLE.take() || next != status {
                status = next;
                tray.update(&status);
                if let Some(current) = &window {
                    current.view.theme(frame.style(&status));
                }
            }
            ui.permission(frame.0);
            ui.save(frame.0);
        }
        if matches!(command, Some(tray::Command::Open))
            || (tick && instance.requested())
            || (!tray.available && window.is_none())
        {
            if let Some(current) = &window {
                frame.show();
                current.view.focus();
            } else {
                window = Some(open()?);
            }
        }
    }
    if let Some(window) = window {
        window.close(ui)?;
    }
    Ok(())
}
