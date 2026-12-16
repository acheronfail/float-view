//! Cell curves and their provenance live together in battery-profile-data.json.
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Curve {
    pub current_a: f64,
    pub volts: [f64; 11],
}

#[derive(Deserialize)]
pub struct Profile {
    pub id: String,
    pub label: String,
    pub curves: Vec<Curve>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub catalog_version: String,
    pub profiles: Vec<Profile>,
}

pub static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    serde_json::from_str(include_str!("battery-profile-data.json")).expect("checked-in cell curves")
});

pub fn profile(id: &str) -> Option<&'static Profile> {
    CATALOG.profiles.iter().find(|p| p.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unique_profiles_have_ordered_finite_curves() {
        let mut ids = std::collections::HashSet::new();
        assert!(!CATALOG.profiles.is_empty());
        assert!((1..=64).contains(&CATALOG.catalog_version.len()));
        for p in &CATALOG.profiles {
            assert!(ids.insert(&p.id) && !p.id.is_empty() && !p.label.is_empty());
            assert_eq!(p.curves.first().map(|c| c.current_a), Some(0.), "{}", p.id);
            assert!(p.curves.windows(2).all(|c| c[0].current_a < c[1].current_a));
            for curve in &p.curves {
                assert!(curve.current_a.is_finite());
                assert!(curve.volts.iter().all(|v| v.is_finite()));
                assert!(curve.volts.windows(2).all(|v| v[0] > v[1]), "{}", p.id);
            }
        }
    }
}
