//! Closed additive dashboard metadata; no layout or telemetry policy lives here.
use crate::{Error, Result};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashSet},
    sync::LazyLock,
};

#[derive(serde::Deserialize)]
struct Domain {
    bounds: [f64; 2],
}
#[derive(serde::Deserialize)]
struct Reading {
    domain: Option<String>,
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Presentation {
    requires_range: bool,
}
#[derive(serde::Deserialize)]
struct Slot {
    #[serde(default)]
    control: bool,
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Action {
    #[serde(default)]
    custom_only: bool,
}
type Choices = BTreeMap<String, serde::de::IgnoredAny>;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Catalog {
    max_widgets: usize,
    max_bytes: usize,
    sizes: Choices,
    visuals: Choices,
    actions: BTreeMap<String, Action>,
    presentations: BTreeMap<String, Presentation>,
    default_slots: [String; 5],
    slots: BTreeMap<String, Slot>,
    readings: BTreeMap<String, Reading>,
    domains: BTreeMap<String, Domain>,
}
static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    serde_json::from_str(include_str!("dashboard.json")).expect("dashboard catalog")
});

pub(crate) fn default_slots() -> [String; 5] {
    CATALOG.default_slots.clone()
}
pub(crate) fn valid_slot(field: &str) -> bool {
    CATALOG.readings.contains_key(field)
        || CATALOG.slots.contains_key(field)
        || CATALOG
            .actions
            .get(field)
            .is_some_and(|action| !action.custom_only)
}

fn keys(v: &Value, allowed: &[&str]) -> bool {
    v.as_object()
        .is_some_and(|o| o.keys().all(|k| allowed.contains(&k.as_str())))
}
fn one<T>(v: &Value, allowed: &BTreeMap<String, T>) -> bool {
    v.as_str().is_some_and(|s| allowed.contains_key(s))
}
fn valid_size(size: &Value) -> bool {
    one(size, &CATALOG.sizes)
        || (size.is_object()
            && keys(size, &["columns", "rows"])
            && ["columns", "rows"].iter().all(|key| {
                size[key]
                    .as_f64()
                    .is_some_and(|value| (1.0..=4.0).contains(&value) && value.fract() == 0.0)
            }))
}
pub(crate) fn validate(value: &Value) -> Result<()> {
    if value.is_null() {
        return Ok(());
    }
    let valid = || -> Option<()> {
        if !keys(value, &["version", "widgets"])
            || value["version"].as_u64()? != 1
            || serde_json::to_vec(value).ok()?.len() > CATALOG.max_bytes
        {
            return None;
        }
        let widgets = value["widgets"].as_array()?;
        if widgets.len() > CATALOG.max_widgets {
            return None;
        }
        let mut ids = HashSet::new();
        for w in widgets {
            let id = w["id"].as_str()?;
            if id.is_empty()
                || id.len() > 64
                || !id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-._".contains(&b))
                || !ids.insert(id)
                || !valid_size(&w["size"])
            {
                return None;
            }
            match w["kind"].as_str()? {
                "visual"
                    if keys(w, &["id", "size", "kind", "visual"])
                        && one(&w["visual"], &CATALOG.visuals) => {}
                "action"
                    if keys(w, &["id", "size", "kind", "action"])
                        && one(&w["action"], &CATALOG.actions) => {}
                "control"
                    if keys(w, &["id", "size", "kind", "control"])
                        && CATALOG.slots.get(w["control"].as_str()?)?.control => {}
                "reading" => {
                    let field = w["field"].as_str()?;
                    if !keys(w, &["id", "size", "kind", "field", "presentation", "range"]) {
                        return None;
                    }
                    let presentation = CATALOG.presentations.get(w["presentation"].as_str()?)?;
                    let bounds = CATALOG
                        .readings
                        .get(field)?
                        .domain
                        .as_ref()
                        .map(|key| CATALOG.domains[key].bounds);
                    if presentation.requires_range && bounds.is_none() {
                        return None;
                    }
                    if let Some(r) = w.get("range") {
                        let [low, high] = bounds?;
                        let min = r["min"].as_f64()?;
                        let max = r["max"].as_f64()?;
                        if !keys(r, &["min", "max"])
                            || !min.is_finite()
                            || !max.is_finite()
                            || min >= max
                            || min < low
                            || max > high
                        {
                            return None;
                        }
                    }
                }
                _ => return None,
            }
        }
        Some(())
    };
    valid().ok_or(Error::InvalidInput)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_reading_and_domain_is_selectable() {
        assert!(valid_slot("currentTune") && valid_slot("themeToggle"));
        assert!(!valid_slot("rideMarker"));
        for key in CATALOG.actions.keys() {
            assert!(!CATALOG.slots.contains_key(key) && !CATALOG.readings.contains_key(key));
        }
        assert!(default_slots().iter().all(|key| valid_slot(key)));
        for (field, reading) in &CATALOG.readings {
            assert!(!CATALOG.slots.contains_key(field));
            let mut widget = serde_json::json!({"id":"test","size":"compact","kind":"reading","field":field,"presentation":"number"});
            if let Some(key) = &reading.domain {
                let [min, max] = CATALOG.domains[key].bounds;
                widget["presentation"] = "gauge".into();
                widget["range"] = serde_json::json!({"min":min,"max":max});
            }
            validate(&serde_json::json!({"version":1,"widgets":[widget]})).unwrap();
        }
    }
}
