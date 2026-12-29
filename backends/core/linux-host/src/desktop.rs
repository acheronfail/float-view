//! The application owns the GTK loop. A window owns one disposable listener and WebView.
mod power;
mod tray;
use float_view_backend_service::os::Fact;
use float_view_loopback_server::{backend::Backend, protocol::Platform, server::Server};
use gtk::{gdk, gio, glib, prelude::*};
use std::{
    cell::Cell,
    rc::Rc,
    sync::{Arc, Mutex},
    time::Duration,
};
use webkit2gtk::{
    NavigationPolicyDecision, NavigationPolicyDecisionExt, NavigationType, NetworkError,
    PermissionRequestExt, PolicyDecisionExt, PolicyDecisionType, ResponsePolicyDecision,
    ResponsePolicyDecisionExt, URIRequestExt, URIResponseExt, WebContext, WebContextExt, WebView,
    WebViewExt,
};

fn testing() -> bool {
    cfg!(debug_assertions) && std::env::var_os("FLOAT_VIEW_LINUX_TEST").is_some()
}
const ICON: &[u8] = include_bytes!("../../../../tools/icon/icon.svg");

pub fn application() -> Result<Option<gtk::Application>, Box<dyn std::error::Error>> {
    glib::set_application_name("Float View");
    gtk::init()?;
    let id = if testing() {
        "fail.acheron.floatview.Test"
    } else {
        "fail.acheron.floatview"
    };
    let app = gtk::Application::new(Some(id), gio::ApplicationFlags::empty());
    // Resolve remote activation before trying to acquire the process storage lease.
    app.register(gio::Cancellable::NONE)?;
    if app.is_remote() {
        app.run_with_args(&["float-view"]);
        return Ok(None);
    }
    Ok(Some(app))
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
struct Status {
    connected: bool,
    recording: bool,
}

impl Status {
    fn label(self) -> &'static str {
        match (self.connected, self.recording) {
            (_, true) => "Recording",
            (true, false) => "Connected",
            (false, false) => "Disconnected",
        }
    }
}

#[derive(Clone, Copy)]
enum Command {
    Open,
    Close,
    Quit,
}

struct Window {
    window: gtk::Window,
    bar: gtk::HeaderBar,
    view: WebView,
    server: Server,
    chooser: Option<gtk::FileChooserNative>,
    dark: Option<bool>,
}

impl Window {
    fn open(
        app: &gtk::Application,
        ui: &Ui,
        html: &[u8],
        backend: Arc<Backend>,
    ) -> Result<Self, &'static str> {
        let server = Server::with_backend(Platform::Linux, html, backend)
            .map_err(|_| "Cannot initialize listener")?;
        let port = server.start(0).map_err(|_| "Cannot start listener")?;
        let window: gtk::Window = gtk::ApplicationWindow::new(app).upcast();
        window.set_title("Float View");
        window.set_default_size(1100, 760);
        if let Ok(icon) = gtk::gdk_pixbuf::Pixbuf::from_read(ICON) {
            window.set_icon(Some(&icon));
        }
        let bar = gtk::HeaderBar::new();
        bar.set_title(Some("Float View"));
        bar.set_show_close_button(true);
        let quit = gtk::Button::with_label("Quit");
        quit.set_tooltip_text(Some("Quit Float View and stop background work (Ctrl+Q)"));
        quit.set_action_name(Some("app.quit"));
        bar.pack_start(&quit);
        window.set_titlebar(Some(&bar));
        let active = ui.clone();
        window.connect_is_active_notify(move |win| {
            active.0.lock().unwrap().active = Some(win.is_active());
        });
        let page = format!("http://127.0.0.1:{port}/");
        let (stack, view) = browser(&page);
        window.add(&stack);
        {
            let mut state = ui.0.lock().unwrap();
            state.window_open = true;
            state.active = Some(true);
        }
        window.show_all();
        if testing() {
            // Let the native test wait for WebKit as well as the bound listener.
            let announced = Cell::new(false);
            view.connect_load_changed(move |_, event| {
                if event == webkit2gtk::LoadEvent::Finished && !announced.replace(true) {
                    println!("http://127.0.0.1:{port}");
                }
            });
        }
        view.load_uri(&page);
        Ok(Self {
            window,
            bar,
            view,
            server,
            chooser: None,
            dark: None,
        })
    }

    fn close(mut self, ui: &Ui) -> Result<(), &'static str> {
        if let Some(dialog) = self.chooser.take() {
            dialog.destroy();
        }
        let mut state = ui.0.lock().unwrap();
        state.window_open = false;
        state.active = Some(false);
        if let Some(Export::Pending(id, ..) | Export::Saving(id)) = state.export {
            state.export = Some(Export::Finished(id));
        }
        drop(state);
        if self.window.is_visible() {
            self.view.stop_loading();
            self.window.close();
        }
        self.server
            .stop()
            .map(drop)
            .map_err(|_| "Listener shutdown failed")
    }
}

#[derive(Default, Clone)]
pub struct Ui(Arc<Mutex<State>>);

#[derive(Default)]
struct State {
    window_open: bool,
    theme: String,
    status: Status,
    command: Option<Command>,
    active: Option<bool>,
    export: Option<Export>,
}

enum Export {
    Pending(u64, String, String),
    Saving(u64),
    Finished(u64),
}

impl Ui {
    pub fn status(&self, theme: String, connected: bool, recording: bool) {
        let mut state = self.0.lock().unwrap();
        state.theme = theme;
        state.status = Status {
            connected,
            recording,
        };
    }

    fn command(&self, command: Command) {
        let mut state = self.0.lock().unwrap();
        if !matches!(state.command, Some(Command::Quit)) {
            state.command = Some(command);
        }
    }

    pub fn present(&self, id: u64, path: String, file_name: String) -> bool {
        let mut state = self.0.lock().unwrap();
        if !state.window_open || state.export.is_some() {
            return false;
        }
        state.export = Some(Export::Pending(id, path, file_name));
        true
    }

    pub fn drain(&self) -> Vec<Fact> {
        let mut state = self.0.lock().unwrap();
        let mut facts = Vec::new();
        if let Some(foreground) = state.active.take() {
            facts.push(Fact::Foreground { foreground });
        }
        if let Some(Export::Finished(id)) = state.export {
            state.export = None;
            facts.push(Fact::PresentationFinished { id });
        }
        facts
    }

    pub fn run(
        self,
        app: gtk::Application,
        html: Vec<u8>,
        backend: Arc<Backend>,
        stopped: impl Fn() -> bool + 'static,
    ) -> Result<(), &'static str> {
        let ui = self.clone();
        app.connect_activate(move |_| ui.command(Command::Open));
        for (name, command, key) in [
            ("quit", Command::Quit, "<Primary>q"),
            ("close-window", Command::Close, "<Primary>w"),
        ] {
            let action = gio::SimpleAction::new(name, None);
            let ui = self.clone();
            action.connect_activate(move |_, _| ui.command(command));
            app.add_action(&action);
            app.set_accels_for_action(&format!("app.{name}"), &[key]);
        }
        let _hold = app.hold();
        let bus = app.dbus_connection();
        let mut tray = bus
            .as_ref()
            .and_then(|bus| tray::Tray::new(bus, self.clone()).ok());
        let power = power::Power::new();
        let settings = gtk::Settings::default().unwrap();
        let system_dark = settings.is_gtk_application_prefer_dark_theme();
        let copying = Rc::new(Cell::new(false));
        let error = Rc::new(Cell::new(None));
        let failed = error.clone();
        let main = app.clone();
        let mut current: Option<Window> = None;
        let mut quitting = false;
        let mut previous = Status::default();
        let mut pending = None;
        let tick = glib::timeout_add_local(Duration::from_millis(40), move || {
            let (command, status, dark) = {
                let mut state = self.0.lock().unwrap();
                let dark = match state.theme.as_str() {
                    "dark" => true,
                    "light" => false,
                    _ => system_dark,
                };
                (state.command.take(), state.status, dark)
            };
            if previous != status {
                if let Some(tray) = &mut tray {
                    tray.update();
                }
                if previous.recording != status.recording {
                    power.recording(status.recording);
                }
                previous = status;
            }
            quitting |= stopped() || matches!(command, Some(Command::Quit));
            // Keep an accepted copy and its lease alive until GIO completes it.
            // A single activation can be retained while waiting for the copy.
            pending = command.or(pending);
            let closed = current.as_ref().is_some_and(|w| !w.window.is_visible());
            let closing = closed || matches!(pending, Some(Command::Close));
            if closing && bus.as_ref().is_none_or(|bus| bus.is_closed()) {
                quitting = true;
            }
            if closing || quitting {
                if copying.get() {
                    return glib::ControlFlow::Continue;
                }
                if let Some(window) = current.take()
                    && let Err(e) = window.close(&self)
                {
                    failed.set(Some(e));
                    quitting = true;
                }
            }
            if !quitting && matches!(pending.take(), Some(Command::Open)) {
                match &current {
                    Some(w) => w.window.present(),
                    None => match Window::open(&main, &self, &html, backend.clone()) {
                        Ok(w) => current = Some(w),
                        Err(e) => {
                            failed.set(Some(e));
                            quitting = true;
                        }
                    },
                }
            }
            if quitting {
                main.quit();
                return glib::ControlFlow::Continue;
            }
            if let Some(w) = &mut current {
                if w.dark != Some(dark) {
                    settings.set_gtk_application_prefer_dark_theme(dark);
                    let color = if dark { "#020617" } else { "#f8fafc" };
                    w.view
                        .set_background_color(&color.parse::<gdk::RGBA>().unwrap());
                    w.dark = Some(dark);
                }
                if w.bar.subtitle().as_deref() != Some(status.label()) {
                    w.bar.set_subtitle(Some(status.label()));
                }
                if let Some(dialog) = self.chooser(&w.window, &copying) {
                    w.chooser = Some(dialog);
                }
            }
            glib::ControlFlow::Continue
        });
        app.run_with_args(&["float-view"]);
        tick.remove();
        error.take().map_or(Ok(()), Err)
    }

    fn chooser(
        &self,
        window: &gtk::Window,
        copying: &Rc<Cell<bool>>,
    ) -> Option<gtk::FileChooserNative> {
        let (id, path, name) = {
            let mut state = self.0.lock().unwrap();
            let Some(Export::Pending(id, path, name)) = &mut state.export else {
                return None;
            };
            let request = (*id, std::mem::take(path), std::mem::take(name));
            state.export = Some(Export::Saving(request.0));
            request
        };
        let copying = copying.clone();
        let dialog = gtk::FileChooserNative::new(
            Some("Save export"),
            Some(window),
            gtk::FileChooserAction::Save,
            Some("Save"),
            Some("Cancel"),
        );
        dialog.set_modal(true);
        dialog.set_current_name(&name);
        dialog.set_do_overwrite_confirmation(true);
        let ui = self.clone();
        let parent = window.downgrade();
        dialog.connect_response(move |dialog, response| {
            let ui = ui.clone();
            let finish = move || ui.0.lock().unwrap().export = Some(Export::Finished(id));
            let Some(destination) = dialog
                .file()
                .filter(|_| response == gtk::ResponseType::Accept)
            else {
                return finish();
            };
            copying.set(true);
            let copying = copying.clone();
            let parent = parent.clone();
            gio::File::for_path(&path).copy_async(
                &destination,
                gio::FileCopyFlags::OVERWRITE,
                glib::Priority::DEFAULT,
                None::<&gio::Cancellable>,
                None,
                move |result| {
                    copying.set(false);
                    finish();
                    if result.is_err()
                        && let Some(parent) = parent.upgrade()
                    {
                        let error = gtk::MessageDialog::new(
                            Some(&parent),
                            gtk::DialogFlags::MODAL,
                            gtk::MessageType::Error,
                            gtk::ButtonsType::Close,
                            "Could not save the export. Check the destination and available space.",
                        );
                        error.connect_response(|dialog, _| dialog.close());
                        error.show();
                    }
                },
            );
        });
        dialog.show();
        Some(dialog)
    }
}

fn external(uri: &str) -> bool {
    let Ok(url) = glib::Uri::parse(uri, glib::UriFlags::NONE) else {
        return false;
    };
    let Some(host) = url.host() else { return false };
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    matches!(url.scheme().as_str(), "http" | "https")
        && url.userinfo().is_none()
        && !host.is_empty()
        && host != "localhost"
        && !host.ends_with(".localhost")
        && !host.starts_with("127.")
        && host != "::1"
        && !host.starts_with("::ffff:127.")
}

fn app_page(uri: &str, page: &str) -> bool {
    uri.split('#').next() == Some(page)
}

fn browser(page: &str) -> (gtk::Stack, WebView) {
    let context = WebContext::new_ephemeral();
    context.set_sandbox_enabled(true);
    let view = WebView::with_context(&context);
    view.connect_permission_request(|_, request| {
        request.deny();
        true
    });
    view.connect_context_menu(|_, _, _, _| true);
    let stack = gtk::Stack::new();
    stack.add_named(&view, "app");
    let weak = stack.downgrade();
    let root = page.to_owned();
    view.connect_decide_policy(move |_, decision, kind| {
        if let Some(response) = decision.downcast_ref::<ResponsePolicyDecision>() {
            if !response.is_main_frame_main_resource() {
                return false;
            }
            if response.response().is_some_and(|r| {
                r.status_code() == 200 && r.uri().is_some_and(|uri| app_page(&uri, &root))
            }) {
                return false;
            }
            decision.ignore();
            if let Some(stack) = weak.upgrade() {
                stack.set_visible_child_name("failure");
            }
            return true;
        }
        if let Some(action) = decision
            .downcast_ref::<NavigationPolicyDecision>()
            .and_then(|d| d.navigation_action())
            && let Some(uri) = action.request().and_then(|r| r.uri())
        {
            if kind == PolicyDecisionType::NavigationAction && app_page(&uri, &root) {
                return false;
            }
            if action.is_user_gesture()
                && action.navigation_type() == NavigationType::LinkClicked
                && external(&uri)
            {
                let _ = gio::AppInfo::launch_default_for_uri(&uri, None::<&gio::AppLaunchContext>);
            }
        }
        decision.ignore();
        true
    });
    let failure = gtk::Box::new(gtk::Orientation::Vertical, 16);
    failure.set_valign(gtk::Align::Center);
    failure.set_halign(gtk::Align::Center);
    failure.add(&gtk::Label::new(Some("Float View couldn’t load the app.")));
    let retry = gtk::Button::with_label("Try again");
    failure.add(&retry);
    stack.add_named(&failure, "failure");
    let weak = stack.downgrade();
    view.connect_load_failed(move |_, _, _, error| {
        if !error.matches(NetworkError::Cancelled)
            && let Some(stack) = weak.upgrade()
        {
            stack.set_visible_child_name("failure");
        }
        true
    });
    let weak = stack.downgrade();
    view.connect_web_process_terminated(move |_, _| {
        if let Some(stack) = weak.upgrade() {
            stack.set_visible_child_name("failure");
        }
    });
    let weak = stack.downgrade();
    let page = page.to_owned();
    let web = view.downgrade();
    retry.connect_clicked(move |_| {
        if let (Some(stack), Some(view)) = (weak.upgrade(), web.upgrade()) {
            stack.set_visible_child_name("app");
            view.load_uri(&page);
        }
    });
    (stack, view)
}

#[cfg(test)]
mod tests;
