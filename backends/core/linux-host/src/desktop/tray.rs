//! StatusNotifierItem and the flat subset of DBusMenu used by the desktop shell.
//! No GTK objects cross the bus callbacks. Re-register when a watcher appears.
use super::{Command, ICON, Status, Ui};
use gtk::{
    gdk_pixbuf::{InterpType, Pixbuf},
    gio,
    glib::{self, Variant, variant::ObjectPath},
    prelude::*,
};
use std::{cell::Cell, collections::HashMap, rc::Rc};

const ITEM: &str = "/StatusNotifierItem";
const MENU: &str = "/MenuBar";
const WATCHER: &str = "org.kde.StatusNotifierWatcher";
const MENU_IFACE: &str = "com.canonical.dbusmenu";
const ITEM_IFACE: &str = "org.kde.StatusNotifierItem";

type Props = HashMap<&'static str, Variant>;
type Entry = (i32, Props, Vec<Variant>);

fn entry(id: i32, status: Status) -> Entry {
    let mut props = Props::new();
    let label = match id {
        1 => "Open Float View",
        2 => {
            props.insert("enabled", false.to_variant());
            if status.connected {
                "Connected"
            } else {
                "Disconnected"
            }
        }
        3 => {
            props.insert("enabled", false.to_variant());
            if status.recording {
                "Recording"
            } else {
                "Not recording"
            }
        }
        4 => "Quit Float View",
        _ => {
            props.insert("children-display", "submenu".to_variant());
            return (0, props, Vec::new());
        }
    };
    props.insert("label", label.to_variant());
    (id, props, Vec::new())
}

fn layout(id: i32, depth: i32, status: Status) -> Entry {
    let mut root = entry(id, status);
    if id == 0 && depth != 0 {
        root.2 = (1..=4).map(|id| entry(id, status).to_variant()).collect();
    }
    root
}

fn event(ui: &Ui, id: i32, name: &str) {
    if name == "clicked" {
        match id {
            1 => ui.command(Command::Open),
            4 => ui.command(Command::Quit),
            _ => (),
        }
    }
}

fn menu_call(ui: &Ui, revision: u32, method: &str, params: Variant) -> Option<Variant> {
    let status = ui.0.lock().unwrap().status;
    let id = || params.child_get::<i32>(0);
    match method {
        "GetLayout" => Some((revision, layout(id(), params.child_get(1), status)).to_variant()),
        "AboutToShow" => Some((false,).to_variant()),
        "Event" => {
            event(ui, id(), &params.child_get::<String>(1));
            None
        }
        "EventGroup" => {
            for item in params.child_value(0).iter().take(16) {
                event(ui, item.child_get(0), &item.child_get::<String>(1));
            }
            Some((Vec::<i32>::new(),).to_variant())
        }
        "GetGroupProperties" => {
            let ids = params.child_value(0);
            let rows: Vec<_> = (0..=4)
                .filter(|id| {
                    ids.n_children() == 0
                        || ids.iter().take(16).any(|i| i.get::<i32>() == Some(*id))
                })
                .map(|id| (id, entry(id, status).1))
                .collect();
            Some((rows,).to_variant())
        }
        _ => None,
    }
}

fn icon() -> Variant {
    // SNI uses network-order ARGB. Supply pixels even before an icon theme is installed.
    let mut images = Vec::new();
    if let Ok(icon) = Pixbuf::from_read(ICON) {
        for size in [22, 32, 64] {
            let width = (size * icon.width() / icon.height()).max(1);
            if let Some(image) = icon.scale_simple(width, size, InterpType::Bilinear) {
                let mut pixels = Vec::with_capacity((size * size * 4) as usize);
                let left = (size - width) / 2;
                for row in image.read_pixel_bytes().chunks(image.rowstride() as usize) {
                    pixels.resize(pixels.len() + (left * 4) as usize, 0);
                    for pixel in row
                        .chunks_exact(image.n_channels() as usize)
                        .take(width as usize)
                    {
                        pixels.extend_from_slice(&[
                            pixel.get(3).copied().unwrap_or(255),
                            pixel[0],
                            pixel[1],
                            pixel[2],
                        ]);
                    }
                    pixels.resize(pixels.len() + ((size - width - left) * 4) as usize, 0);
                }
                images.push((size, size, pixels));
            }
        }
    }
    images.to_variant()
}

pub(super) struct Tray {
    bus: gio::DBusConnection,
    registrations: Option<(gio::RegistrationId, gio::RegistrationId, gio::WatcherId)>,
    revision: Rc<Cell<u32>>,
}

impl Tray {
    pub(super) fn new(bus: &gio::DBusConnection, ui: Ui) -> Result<Self, glib::Error> {
        let node = gio::DBusNodeInfo::for_xml(include_str!("tray.xml"))?;
        let icons = icon();
        let open = ui.clone();
        let item = bus
            .register_object(ITEM, &node.lookup_interface(ITEM_IFACE).unwrap())
            .method_call(move |_, _, _, _, method, _, invocation| {
                if method == "Activate" {
                    open.command(Command::Open);
                }
                invocation.return_value(None);
            })
            .property(move |_, _, _, _, property| match property {
                "Category" => "ApplicationStatus".to_variant(),
                "Id" => "float-view".to_variant(),
                "Title" => "Float View".to_variant(),
                "Status" => "Active".to_variant(),
                "IconPixmap" => icons.clone(),
                "Menu" => ObjectPath::try_from(MENU).unwrap().to_variant(),
                "ItemIsMenu" => false.to_variant(),
                "WindowId" => 0u32.to_variant(),
                _ => "".to_variant(),
            })
            .build()?;
        let revision = Rc::new(Cell::new(1));
        let version = revision.clone();
        let menu = match bus
            .register_object(MENU, &node.lookup_interface(MENU_IFACE).unwrap())
            .method_call(move |_, _, _, _, method, params, invocation| {
                let response = menu_call(&ui, version.get(), method, params);
                invocation.return_value(response.as_ref());
            })
            .property(|_, _, _, _, prop| match prop {
                "Version" => 3u32.to_variant(),
                "TextDirection" => "ltr".to_variant(),
                "IconThemePath" => Vec::<String>::new().to_variant(),
                _ => "normal".to_variant(),
            })
            .build()
        {
            Ok(id) => id,
            Err(e) => {
                let _ = bus.unregister_object(item);
                return Err(e);
            }
        };
        let watcher = gio::bus_watch_name_on_connection(
            bus,
            WATCHER,
            gio::BusNameWatcherFlags::NONE,
            |bus, _, owner| {
                bus.call(
                    Some(owner),
                    "/StatusNotifierWatcher",
                    WATCHER,
                    "RegisterStatusNotifierItem",
                    Some(&(ITEM,).to_variant()),
                    None,
                    gio::DBusCallFlags::NONE,
                    1200,
                    gio::Cancellable::NONE,
                    |_| {},
                );
            },
            |_, _| {},
        );
        Ok(Self {
            bus: bus.clone(),
            registrations: Some((item, menu, watcher)),
            revision,
        })
    }

    pub(super) fn update(&mut self) {
        let next = self.revision.get().wrapping_add(1);
        self.revision.set(next);
        let _ = self.bus.emit_signal(
            None,
            MENU,
            MENU_IFACE,
            "LayoutUpdated",
            Some(&(next, 0i32).to_variant()),
        );
    }
}

impl Drop for Tray {
    fn drop(&mut self) {
        let (item, menu, watcher) = self.registrations.take().unwrap();
        gio::bus_unwatch_name(watcher);
        let _ = self.bus.unregister_object(menu);
        let _ = self.bus.unregister_object(item);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_menu_reports_both_states_and_only_dispatches_actions() {
        let ui = Ui::default();
        ui.status("system".into(), true, true);
        let request = (0i32, -1i32, Vec::<String>::new()).to_variant();
        let menu = menu_call(&ui, 2, "GetLayout", request).unwrap();
        assert_eq!(menu.type_().as_str(), "(u(ia{sv}av))");
        let entries = menu.child_value(1).child_value(2);
        assert_eq!(entries.n_children(), 4);
        for (id, label) in [(2, "Connected"), (3, "Recording")] {
            let props = entries.child_get::<Variant>(id - 1).child_value(1);
            let values = props.get::<HashMap<String, Variant>>().unwrap();
            assert_eq!(values["label"].str(), Some(label));
            assert_eq!(values["enabled"].get::<bool>(), Some(false));
            event(&ui, id as i32, "clicked");
        }
        assert!(ui.0.lock().unwrap().command.is_none());
        event(&ui, 1, "clicked");
        assert!(matches!(ui.0.lock().unwrap().command, Some(Command::Open)));
        event(&ui, 4, "clicked");
        assert!(matches!(ui.0.lock().unwrap().command, Some(Command::Quit)));
    }
}
