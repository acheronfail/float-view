use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::LazyLock};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoardAppearance {
    pub rail: u8,
    pub tyre: u8,
    pub fender: u8,
    pub hooks: u8,
    pub left_top: String,
    pub left_bottom: String,
    pub right_top: String,
    pub right_bottom: String,
    pub rubber: String,
    pub rim: String,
    pub fenders: String,
    pub hook_colour: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Styles {
    rail: BTreeMap<u8, String>,
    tyre: BTreeMap<u8, String>,
    fender: BTreeMap<u8, String>,
    hooks: BTreeMap<u8, String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Catalog {
    styles: Styles,
    colours: BTreeMap<String, String>,
    defaults: BoardAppearance,
}

static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    serde_json::from_str(include_str!("board-appearance.json"))
        .expect("valid board appearance catalog")
});

impl Default for BoardAppearance {
    fn default() -> Self {
        CATALOG.defaults.clone()
    }
}
impl BoardAppearance {
    pub fn validate(&self) -> Result<()> {
        let styles = &CATALOG.styles;
        if !styles.rail.contains_key(&self.rail)
            || !styles.tyre.contains_key(&self.tyre)
            || !styles.fender.contains_key(&self.fender)
            || !styles.hooks.contains_key(&self.hooks)
            || (self.hooks == 2 && self.fender == 1)
            || [
                &self.left_top,
                &self.left_bottom,
                &self.right_top,
                &self.right_bottom,
                &self.rubber,
                &self.rim,
                &self.fenders,
                &self.hook_colour,
            ]
            .iter()
            .any(|colour| !CATALOG.colours.contains_key(*colour))
        {
            return Err(Error::InvalidInput);
        }
        Ok(())
    }
}

#[test]
fn appearance_catalog_has_valid_defaults_and_one_based_styles() {
    BoardAppearance::default().validate().unwrap();
    let styles = &CATALOG.styles;
    for part in [&styles.rail, &styles.tyre, &styles.fender, &styles.hooks] {
        assert!(
            part.keys()
                .copied()
                .eq(1..=u8::try_from(part.len()).unwrap())
        );
    }
    for hex in CATALOG.colours.keys() {
        assert!(
            hex.len() == 7
                && hex.starts_with('#')
                && hex[1..].bytes().all(|b| b.is_ascii_hexdigit())
        );
        BoardAppearance {
            rim: hex.clone(),
            ..BoardAppearance::default()
        }
        .validate()
        .unwrap();
    }
}
