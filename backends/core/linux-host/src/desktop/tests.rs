use super::*;
use float_view_backend_service::BackendService;
use float_view_loopback_server::{backend::Backend, protocol::Platform, server::Server};
use gtk::glib::translate::IntoGlib;
use std::{fs, time::Instant};

#[test]
fn navigation_is_pinned() {
    let page = "http://127.0.0.1:2345/";
    assert!(app_page("http://127.0.0.1:2345/#rides", page));
    assert!(external("https://example.org/docs#help"));
    for uri in [
        "http://127.0.0.1:2345/?other",
        "http://127.0.0.1:2346/",
        "http://127.0.0.1:2345/api/bootstrap",
        "http://localhost./",
        "https://a.localhost",
        "http://[::1]/",
        "https://me@example.org/",
        "file:///tmp/",
        "data:,text",
    ] {
        assert!(!app_page(uri, page) && !external(uri), "{uri}");
    }
}

fn wait(mut ready: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(12);
    while !ready() {
        assert!(Instant::now() < deadline, "GTK operation timed out");
        gtk::main_iteration_do(false);
        std::thread::sleep(Duration::from_millis(2));
    }
}

#[test]
#[ignore = "requires a display, WebKit subprocesses and loopback sockets"]
fn webkit_recovery_and_file_leases() {
    gtk::init().unwrap();
    let root = std::env::temp_dir().join(format!("fv-window-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let service = Arc::new(Mutex::new(
        BackendService::open(&root.join("Sessions")).unwrap(),
    ));
    let html = br#"<script>
        fetch('/api/bootstrap').then(r => r.json()).then(b => document.title = b.platform)
    </script>"#;
    let server = Server::with_backend(
        Platform::Linux,
        html,
        Arc::new(Backend::with_service(service)),
    )
    .unwrap();
    let page = format!("http://127.0.0.1:{}/", server.start(0).unwrap());
    let window = gtk::Window::new(gtk::WindowType::Toplevel);
    let (stack, view) = browser(&page);
    window.add(&stack);
    window.show_all();
    view.load_uri(&page);
    wait(|| view.title().as_deref() == Some("linux"));
    view.terminate_web_process();
    wait(|| stack.visible_child_name().as_deref() == Some("failure"));
    let failure = stack
        .visible_child()
        .unwrap()
        .downcast::<gtk::Box>()
        .unwrap();
    let retry = failure
        .children()
        .into_iter()
        .find_map(|w| w.downcast::<gtk::Button>().ok())
        .unwrap();
    let loaded = Rc::new(Cell::new(false));
    let ready = loaded.clone();
    view.connect_title_notify(move |view| ready.set(view.title().as_deref() == Some("linux")));
    retry.emit_clicked();
    wait(|| loaded.get());
    assert_eq!(stack.visible_child_name().as_deref(), Some("app"));

    let ui = Ui::default();
    ui.0.lock().unwrap().window_open = true;
    let source = root.join("staged");
    fs::write(&source, b"ride").unwrap();
    for (id, response) in [
        (1, gtk::ResponseType::Cancel),
        (2, gtk::ResponseType::Accept),
    ] {
        assert!(ui.present(id, source.to_str().unwrap().into(), "ride.csv".into()));
        assert!(!ui.present(3, String::new(), String::new()));
        let dialog = ui.chooser(&window, &Rc::new(Cell::new(false))).unwrap();
        assert!(dialog.set_current_folder(&root));
        wait(|| dialog.filename() == Some(root.join("ride.csv")));
        assert!(ui.drain().is_empty());
        dialog.emit_by_name::<()>("response", &[&response.into_glib()]);
        if response == gtk::ResponseType::Accept {
            assert!(ui.drain().is_empty());
        }
        wait(
            || matches!(ui.drain().as_slice(), [Fact::PresentationFinished { id: done }] if *done == id),
        );
        dialog.destroy();
        assert_eq!(root.join("ride.csv").exists(), id == 2);
    }
    assert_eq!(fs::read(root.join("ride.csv")).unwrap(), b"ride");
    window.close();
    server.stop().unwrap();
    drop(server);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn closed_windows_decline_exports_and_quit_wins_over_activation() {
    let ui = Ui::default();
    assert!(!ui.present(1, "staged".into(), "ride.csv".into()));
    ui.command(Command::Close);
    ui.command(Command::Quit);
    ui.command(Command::Open);
    assert!(matches!(ui.0.lock().unwrap().command, Some(Command::Quit)));
}
