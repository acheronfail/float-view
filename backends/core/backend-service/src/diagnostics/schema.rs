//! Compare only validated serialized structure. This is never an admission path.
use super::*;
use float_view_application_runtime::coordinator::{
    compatibility as compat, configuration::ObservedSchema,
};

type Field = (&'static str, u8, Option<u8>, Option<u64>);
const REFERENCES: &[(&str, &[Field])] = include!(concat!(env!("OUT_DIR"), "/schema_references.rs"));
const MAX_NAMES: usize = 16;

pub(super) fn field_name(name: &str) -> bool {
    (1..=64).contains(&name.len())
        && name.split('.').all(|part| {
            part.as_bytes()
                .first()
                .is_some_and(|c| c.is_ascii_alphabetic() || *c == b'_')
                && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        })
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Changes {
    count: usize,
    names: Vec<String>,
    truncated: bool,
}
impl Changes {
    fn add(&mut self, name: &str) {
        self.count += 1;
        if self.names.len() < MAX_NAMES && field_name(name) {
            self.names.push(name.to_owned());
        } else {
            self.truncated = true;
        }
    }
    fn valid(&self) -> bool {
        self.names.len() <= MAX_NAMES
            && self.names.len() <= self.count
            && self.names.iter().all(|n| field_name(n))
            && self.truncated == (self.names.len() < self.count)
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Difference {
    reference_version: String,
    reference_fingerprint: String,
    reference_signature: u32,
    reference_field_count: usize,
    confidence: Confidence,
    added: Changes,
    removed: Changes,
    type_changed: Changes,
    encoding_or_scale_changed: Changes,
    reordered: Changes,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Confidence {
    SameRelease,
    NearestPatch,
}
impl Difference {
    pub fn valid(&self) -> bool {
        compat::AUDITED_SCHEMAS.iter().any(|r| {
            r.fingerprint == self.reference_fingerprint
                && r.wire_signature == self.reference_signature
                && r.versions.contains(&self.reference_version.as_str())
        }) && [
            &self.added,
            &self.removed,
            &self.type_changed,
            &self.encoding_or_scale_changed,
            &self.reordered,
        ]
        .into_iter()
        .all(Changes::valid)
    }
}

pub(super) fn compare(observed: &ObservedSchema, version: &str) -> Option<Difference> {
    let v = compat::parse_observed_version(version)?;
    let patch = v.patch?;
    let (reference, release, _) = compat::AUDITED_SCHEMAS
        .iter()
        .flat_map(|entry| entry.versions.iter().map(move |release| (entry, *release)))
        .filter_map(|(entry, release)| {
            let other = compat::parse_observed_version(release)?;
            if (v.major, v.minor) != (other.major, other.minor) {
                return None;
            }
            Some((
                entry,
                release,
                (
                    patch.abs_diff(other.patch?),
                    release != version,
                    !other.suffix.as_str().is_empty(),
                ),
            ))
        })
        .min_by_key(|(_, _, score)| *score)?;
    let (_, fields) = REFERENCES
        .iter()
        .find(|(fingerprint, _)| *fingerprint == reference.fingerprint)?;
    let mut diff = Difference {
        reference_version: release.to_owned(),
        reference_fingerprint: reference.fingerprint.to_owned(),
        reference_signature: reference.wire_signature,
        reference_field_count: fields.len(),
        confidence: if release == version {
            Confidence::SameRelease
        } else {
            Confidence::NearestPatch
        },
        added: Changes::default(),
        removed: Changes::default(),
        type_changed: Changes::default(),
        encoding_or_scale_changed: Changes::default(),
        reordered: Changes::default(),
    };
    let actual: BTreeMap<_, _> = observed
        .layout
        .iter()
        .map(|f| (f.name.as_str(), f))
        .collect();
    let mut expected = BTreeMap::new();
    for field in *fields {
        if actual.contains_key(field.0) {
            expected.insert(field.0, (expected.len(), field));
        } else {
            diff.removed.add(field.0);
        }
    }
    // Compare rank among shared fields so one insertion is not a mass reorder.
    let mut rank = 0;
    for field in observed.layout.iter() {
        let name = &field.name;
        let Some((index, (_, kind, wire, scale))) = expected.get(name.as_str()) else {
            diff.added.add(name);
            continue;
        };
        if *index != rank {
            diff.reordered.add(name);
        }
        rank += 1;
        if field.kind as u8 != *kind {
            diff.type_changed.add(name);
        }
        if field.encoding.map(|t| t as u8) != *wire || field.scale != *scale {
            diff.encoding_or_scale_changed.add(name);
        }
    }
    Some(diff)
}

#[cfg(test)]
mod tests {
    use super::*;
    use float_view_application_runtime::coordinator::{
        configuration::ObservedField,
        configuration_codec::{self, FieldType},
    };

    #[test]
    fn references_cover_the_audited_catalog_and_explain_bounded_structural_changes() {
        for entry in compat::AUDITED_SCHEMAS {
            assert!(REFERENCES.iter().any(|r| r.0 == entry.fingerprint));
        }
        let stock = configuration_codec::decode_qt_compressed(include_bytes!(
            "../../../../fixtures/refloat-configuration/schemas/1.3.2-beta1.qcompress"
        ))
        .unwrap();
        let mut layout: Vec<_> = stock
            .fields
            .iter()
            .map(|f| ObservedField {
                name: f.name.clone(),
                kind: f.field_type,
                encoding: f.wire_type,
                scale: f.scale.map(f64::to_bits),
            })
            .collect();
        layout.pop();
        layout.swap(0, 1);
        let changed = layout[0].name.clone();
        layout[0].kind = FieldType::String;
        layout[0].scale = Some(42);
        for i in 0..20 {
            layout.push(ObservedField {
                name: if i == 0 {
                    "PRIVATE/path".to_owned()
                } else {
                    format!("setting_{i}")
                },
                kind: FieldType::Integer,
                encoding: None,
                scale: None,
            });
        }
        let observation = ObservedSchema {
            field_count: layout.len(),
            layout: layout.into(),
            wire_signature: 0,
            fingerprint: "f".repeat(64),
            known_profile: false,
            source: float_view_application_runtime::coordinator::configuration::SchemaSource::Board,
        };
        let result = compare(&observation, "1.3.2-PRIVATE").unwrap();
        assert!(result.valid());
        assert_eq!(result.added.count, 20);
        assert_eq!(result.added.names.len(), MAX_NAMES);
        assert!(result.added.truncated);
        assert_eq!(result.removed.count, 1);
        assert_eq!(result.reordered.count, 2);
        assert_eq!(
            result.type_changed.names.as_slice(),
            std::slice::from_ref(&changed)
        );
        assert_eq!(result.encoding_or_scale_changed.names, [changed]);
        assert!(!serde_json::to_string(&result).unwrap().contains("PRIVATE"));
        assert!(compare(&observation, "1.4.0").is_none());
    }
}
