//! Every controller and callback is confined to the window's STA. Callbacks
//! refer weakly to this view, so a late completion can't attach to a reopen.
use crate::navigation::{Navigation, decide};
use std::{
    cell::{Cell, OnceCell},
    path::Path,
    rc::Rc,
    time::{Duration, Instant},
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Win32::{
        Foundation::{HWND, RECT},
        UI::{
            Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL, VK_F5},
            Shell::ShellExecuteW,
            WindowsAndMessaging::*,
        },
    },
    core::{BOOL, HSTRING, Interface, PCWSTR, PWSTR, Result, w},
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Close,
    Quit,
    Reload,
    Failed,
}

pub struct View {
    hwnd: HWND,
    page: String,
    controller: OnceCell<ICoreWebView2Controller>,
    pub action: Cell<Option<Action>>,
    external: Cell<Option<String>>,
    started: Instant,
    ready: Cell<bool>,
    dark: Cell<bool>,
}

impl Drop for View {
    fn drop(&mut self) {
        if let Some(controller) = self.controller.take() {
            // SAFETY: still on the creating thread, before the HWND is destroyed.
            let _ = unsafe { controller.Close() };
        }
    }
}

impl View {
    pub fn start(hwnd: HWND, port: u16, folder: &Path, dark: bool) -> Rc<Self> {
        let view = Rc::new(Self {
            hwnd,
            page: format!("http://127.0.0.1:{port}/"),
            controller: OnceCell::new(),
            action: Cell::new(None),
            external: Cell::new(None),
            started: Instant::now(),
            ready: Cell::new(false),
            dark: Cell::new(dark),
        });
        let weak = Rc::downgrade(&view);
        let callback =
            CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |result, env| {
                if let Some(view) = weak.upgrade()
                    && (result.is_err() || env.is_none_or(|env| view.create(env).is_err()))
                {
                    view.failed();
                }
                Ok(())
            }));
        // SAFETY: default installed runtime, app-owned per-user folder, live COM handler.
        if unsafe {
            CreateCoreWebView2EnvironmentWithOptions(
                PCWSTR::null(),
                &HSTRING::from(folder.as_os_str()),
                None,
                &callback,
            )
        }
        .is_err()
        {
            view.failed();
        }
        view
    }

    fn create(self: &Rc<Self>, env: ICoreWebView2Environment) -> Result<()> {
        let weak = Rc::downgrade(self);
        let callback = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(
            move |result, controller| {
                let Some(view) = weak.upgrade() else {
                    if let Some(c) = controller {
                        // SAFETY: the parent window has already closed.
                        let _ = unsafe { c.Close() };
                    }
                    return Ok(());
                };
                if result.is_err() || controller.is_none_or(|c| view.attach(c).is_err()) {
                    view.failed();
                }
                Ok(())
            },
        ));
        let env = env.cast::<ICoreWebView2Environment10>()?;
        // SAFETY: all operations remain on the UI thread. No script, cookies or
        // permissions survive the view via its private browser profile.
        unsafe {
            let options = env.CreateCoreWebView2ControllerOptions()?;
            options.SetIsInPrivateModeEnabled(true)?;
            env.CreateCoreWebView2ControllerWithOptions(self.hwnd, &options, &callback)
        }
    }

    fn attach(self: &Rc<Self>, ctl: ICoreWebView2Controller) -> Result<()> {
        let controller = self.controller.get_or_init(|| ctl);
        let mut token = 0;
        // SAFETY: valid STA objects and out parameters. WebView2 owns each
        // registration until Close. No callback spins a nested message loop.
        unsafe {
            controller
                .cast::<ICoreWebView2Controller4>()?
                .SetAllowExternalDrop(false)?;
            let web = controller.CoreWebView2()?;
            let settings = web.Settings()?;
            settings.SetAreDefaultContextMenusEnabled(false)?;
            settings.SetAreDevToolsEnabled(false)?;
            settings.SetAreHostObjectsAllowed(false)?;
            settings.SetIsWebMessageEnabled(false)?;
            settings.SetIsStatusBarEnabled(false)?;
            settings
                .cast::<ICoreWebView2Settings3>()?
                .SetAreBrowserAcceleratorKeysEnabled(false)?;
            let weak = Rc::downgrade(self);
            web.add_NavigationStarting(
                &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                    if let Some(args) = args {
                        args.SetCancel(true)?;
                        let Some(view) = weak.upgrade() else {
                            return Ok(());
                        };
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        let (mut user, mut redirect) = (BOOL::default(), BOOL::default());
                        args.IsUserInitiated(&mut user)?;
                        args.IsRedirected(&mut redirect)?;
                        match decide(
                            &view.page,
                            &uri,
                            user.as_bool() && !redirect.as_bool(),
                            false,
                        ) {
                            Navigation::App => args.SetCancel(false)?,
                            Navigation::External => view.external.set(Some(uri)),
                            Navigation::Block => {}
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            web.add_FrameNavigationStarting(
                &NavigationStartingEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        args.SetCancel(true)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            let weak = Rc::downgrade(self);
            web.add_NewWindowRequested(
                &NewWindowRequestedEventHandler::create(Box::new(move |_, args| {
                    if let Some(args) = args {
                        args.SetHandled(true)?;
                        let Some(view) = weak.upgrade() else {
                            return Ok(());
                        };
                        let mut user = BOOL::default();
                        args.IsUserInitiated(&mut user)?;
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        if decide(&view.page, &uri, user.as_bool(), true) == Navigation::External {
                            view.external.set(Some(uri));
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            web.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            web.cast::<ICoreWebView2_4>()?.add_DownloadStarting(
                &DownloadStartingEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        args.SetCancel(true)?;
                        args.SetHandled(true)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            web.cast::<ICoreWebView2_18>()?
                .add_LaunchingExternalUriScheme(
                    &LaunchingExternalUriSchemeEventHandler::create(Box::new(|_, args| {
                        if let Some(args) = args {
                            args.SetCancel(true)?;
                        }
                        Ok(())
                    })),
                    &mut token,
                )?;
            let weak = Rc::downgrade(self);
            web.add_NavigationCompleted(
                &NavigationCompletedEventHandler::create(Box::new(move |_, args| {
                    if let (Some(view), Some(args)) = (weak.upgrade(), args) {
                        let mut success = BOOL::default();
                        let mut status = 0;
                        args.IsSuccess(&mut success)?;
                        args.cast::<ICoreWebView2NavigationCompletedEventArgs2>()?
                            .HttpStatusCode(&mut status)?;
                        if success.as_bool() && status == 200 {
                            if !view.ready.replace(true) && crate::host::testing() {
                                println!("{}", view.page.trim_end_matches('/'));
                            }
                        } else {
                            let mut error = COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN;
                            args.WebErrorStatus(&mut error)?;
                            if error != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED {
                                view.failed();
                            }
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            let weak = Rc::downgrade(self);
            web.add_ProcessFailed(
                &ProcessFailedEventHandler::create(Box::new(move |_, args| {
                    if let (Some(view), Some(args)) = (weak.upgrade(), args) {
                        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
                        args.ProcessFailedKind(&mut kind)?;
                        if matches!(
                            kind,
                            COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                                | COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                        ) {
                            view.failed();
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            let weak = Rc::downgrade(self);
            controller.add_AcceleratorKeyPressed(
                &AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                    if let (Some(view), Some(args)) = (weak.upgrade(), args) {
                        let mut kind = COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN;
                        let mut key = 0;
                        args.KeyEventKind(&mut kind)?;
                        args.VirtualKey(&mut key)?;
                        if kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN {
                            let ctrl = GetKeyState(VK_CONTROL.0 as i32) < 0;
                            let action = match key as u16 {
                                k if k == VK_F5.0 => Some(Action::Reload),
                                0x52 if ctrl => Some(Action::Reload),
                                0x51 if ctrl => Some(Action::Quit),
                                0x57 if ctrl => Some(Action::Close),
                                _ => None,
                            };
                            if action.is_some() {
                                args.SetHandled(true)?;
                                view.action.set(action);
                            }
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            self.theme(self.dark.get());
            self.size()?;
            self.focus();
            web.Navigate(&HSTRING::from(&self.page))
        }
    }

    pub fn theme(&self, dark: bool) {
        self.dark.set(dark);
        if let Some(c) = self.controller.get()
            && let Ok(c) = c.cast::<ICoreWebView2Controller2>()
        {
            let (r, g, b) = if dark { (2, 6, 23) } else { (248, 250, 252) };
            // SAFETY: a fully opaque color is valid for every controller.
            let _ = unsafe {
                c.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                    A: 255,
                    R: r,
                    G: g,
                    B: b,
                })
            };
        }
    }

    pub fn size(&self) -> Result<()> {
        if let Some(c) = self.controller.get() {
            let mut rect = RECT::default();
            // SAFETY: the window owns this controller and is still live.
            unsafe {
                GetClientRect(self.hwnd, &mut rect)?;
                c.SetIsVisible(!IsIconic(self.hwnd).as_bool())?;
                c.SetBounds(rect)?;
                c.NotifyParentWindowPositionChanged()?;
            }
        }
        Ok(())
    }

    pub fn focus(&self) {
        if let Some(c) = self.controller.get() {
            // SAFETY: request focus only on the owning thread.
            let _ = unsafe { c.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC) };
        }
    }

    pub fn reload(&self) {
        // SAFETY: reload the current application document on its UI thread.
        if let Some(c) = self.controller.get()
            && unsafe { c.CoreWebView2().and_then(|web| web.Reload()) }.is_err()
        {
            self.failed();
        }
    }
    pub fn open_external(&self) {
        // Shell activation can pump messages. Dispatch after WebView2 has
        // returned from the navigation callback, discarding work on close.
        if let Some(uri) = self.external.take() {
            launch(self.hwnd, &uri);
        }
    }
    pub fn timed_out(&self) -> bool {
        !self.ready.get() && self.started.elapsed() > Duration::from_secs(30)
    }
    pub fn failed(&self) {
        self.action.set(Some(Action::Failed));
    }
}

fn launch(hwnd: HWND, uri: &str) {
    // SAFETY: only a canonical, gesture-authorized external web URL reaches the shell.
    unsafe {
        ShellExecuteW(
            Some(hwnd),
            w!("open"),
            &HSTRING::from(uri),
            None,
            None,
            SW_SHOWNORMAL,
        );
    }
}
