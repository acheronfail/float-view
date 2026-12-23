//! Connection facts survive ring eviction. Never retain frontend lookup text,
//! descriptions, or arbitrary firmware suffixes.
use super::*;
use float_view_application_runtime::coordinator as c;
use float_view_product_store::{TuneIdentity, TuneMetadata};

pub(super) const MAX_CONNECTIONS: usize = 4;

fn valid_id(s: &str) -> bool {
    (1..=128).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
}
fn valid_name(s: &str) -> bool {
    (1..=128).contains(&s.len()) && !s.chars().any(char::is_control) && !s.contains(['/', '\\'])
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Selection {
    reason: SelectionBlock,
    tune_id: Option<String>,
    tune_version: Option<Version>,
    pub(super) tune_name: Option<String>,
}
impl Selection {
    pub fn valid(&self) -> bool {
        self.tune_id.as_deref().is_none_or(valid_id)
            && self.tune_name.as_deref().is_none_or(valid_name)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Version {
    pub major: u8,
    pub minor: u8,
    pub patch: Option<u8>,
    pub suffix: Code,
}
pub(super) fn version(text: &str) -> Option<Version> {
    let v = c::compatibility::parse_observed_version(text)?;
    let suffix = match (v.major, v.minor, v.patch, v.suffix.as_str()) {
        (_, _, None, _) => Code::Unknown,
        (_, _, _, "") => Code::StableRelease,
        (1, 3, Some(1), "beta2") => Code::Beta2,
        (1, 3, Some(1), "beta3") => Code::Beta3,
        (1, 3, Some(2), "beta1") => Code::Beta1,
        (_, _, Some(p), s) if p.to_string() == s => Code::PatchArtifact,
        _ => Code::Custom,
    };
    Some(Version {
        major: v.major,
        minor: v.minor,
        patch: v.patch,
        suffix,
    })
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Schema {
    fingerprint: String,
    wire_signature: u32,
    field_count: usize,
    from_cache: bool,
    #[serde(default)]
    bundled: bool,
    recognized_identity: bool,
    known_profile: bool,
    comparison: Option<schema::Difference>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Connection {
    pub run: u64,
    pub generation: Option<u64>,
    pub application_generation: u64,
    pub observed_ms: u64,
    state: Code,
    board_id: Option<String>,
    saved_device_id: Option<String>,
    board_name: Option<String>,
    reported_version: Option<Version>,
    configuration_version: Option<Version>,
    git_hash: Option<u32>,
    schema: Option<Schema>,
    current_loaded: bool,
    defaults_loaded: bool,
    read_block: Option<Code>,
    write_block: Option<Code>,
    tune_apply_block: Option<Code>,
}
impl Connection {
    pub fn valid(&self) -> bool {
        self.board_id
            .as_deref()
            .is_none_or(|id| id.strip_prefix("vesc-v1-").is_some_and(fingerprint_valid))
            && self.saved_device_id.as_deref().is_none_or(valid_id)
            && self.board_name.as_deref().is_none_or(valid_name)
            && self.schema.as_ref().is_none_or(|s| {
                fingerprint_valid(&s.fingerprint)
                    && s.field_count <= c::configuration_codec::MAX_FIELDS
                    && s.comparison.as_ref().is_none_or(schema::Difference::valid)
            })
    }
    pub fn export(&self) -> Value {
        let mut out = json!(self);
        out["gitHash"] = json!(self.git_hash.map(|hash| format!("{hash:08x}")));
        out["readEligible"] = json!(self.read_block.is_none());
        out["writeEligible"] = json!(self.write_block.is_none());
        out["tuneApplyEligible"] = json!(self.tune_apply_block.is_none());
        if let Some(s) = &self.schema {
            out["schema"]["source"] = json!(if s.bundled {
                "bundle"
            } else if s.from_cache {
                "cache"
            } else {
                "board"
            });
            out["schema"]["comparisonStatus"] = json!(if s.recognized_identity {
                "recognized"
            } else if s.comparison.is_some() {
                "compared"
            } else {
                "unavailable"
            });
        }
        out
    }
}

pub(super) fn tune_identity(app: &c::Snapshot) -> Option<TuneIdentity> {
    if app.standalone_bms || app.phase != c::Phase::Ready {
        return None;
    }
    let id = app.configuration.identity.as_ref()?;
    Some(TuneIdentity {
        package_name: id.package_name.into(),
        package_version: id.package_version.clone(),
        schema_fingerprint: id.fingerprint.clone(),
        wire_signature: id.wire_signature,
    })
}

fn tune_summary(tune: TuneMetadata, board: Option<&TuneIdentity>) -> Value {
    let id = &tune.identity;
    let checks = board.map(|b| b.compare(id));
    let mut reasons = Vec::new();
    if let Some(m) = checks {
        if !m.package_matches {
            reasons.push("package_mismatch");
        }
        if !m.version_matches {
            reasons.push("version_mismatch");
        }
        if !m.fingerprint_matches {
            reasons.push("fingerprint_mismatch");
        }
        if !m.signature_matches {
            reasons.push("wire_signature_mismatch");
        }
    } else {
        reasons.push("board_identity_unavailable");
    }
    use float_view_product_store::TuneValue;
    let count = tune.values.len();
    let mut values = serde_json::Map::new();
    for (key, value) in tune.values {
        if !schema::field_name(&key) {
            continue;
        }
        let value = match value {
            TuneValue::String(text) if !text.is_empty() => json!({"redacted":true,"type":"text"}),
            TuneValue::String(text) => json!(text),
            TuneValue::Double(v) => json!(v),
            TuneValue::Integer(v) => json!(v),
            TuneValue::Boolean(v) => json!(v),
        };
        values.insert(key, value);
    }
    json!({"tuneId":valid_id(&tune.id).then_some(&tune.id),"name":valid_name(&tune.name).then_some(&tune.name),
        "version":version(&id.package_version),"schemaFingerprint":id.schema_fingerprint,
        "wireSignature":id.wire_signature,"valueCount":count,"omitted":count-values.len(),"values":values,
        "compatible":checks.map(|m|m.compatible()),"checks":checks,"reasons":reasons,
        "auditedFingerprintAlias":board.zip(checks).is_some_and(|(b,m)|m.fingerprint_matches && b.schema_fingerprint!=id.schema_fingerprint)})
}

pub(super) fn diagnostic_library(
    reader: float_view_product_store::Result<float_view_product_store::DiagnosticTunes>,
    board: Option<TuneIdentity>,
) -> Value {
    let Ok((items, truncated)) = reader.and_then(|r| r.read(None)) else {
        return json!({"status":"unavailable","included":0,"truncated":null});
    };

    let items: Vec<_> = items
        .into_iter()
        .map(|t| tune_summary(t, board.as_ref()))
        .collect();
    let truncated = truncated || items.iter().any(|t| t["omitted"] != 0);
    let matching = items.iter().filter(|t| t["compatible"] == true).count();
    json!({"status":"available","included":items.len(),"compatibleCount":board.map(|_|matching),
            "truncated":truncated,"items":items})
}

impl BackendService {
    // A lost link can leave a ready runtime in place until the next Begin.
    // Do not attach that runtime to the replacement transport.
    pub(super) fn diagnostic_link_pending(&self) -> bool {
        self.policy.active.as_ref().is_some_and(|a| {
            a.reconnect_started.is_some()
                || !matches!(
                    a.state,
                    crate::os::LinkState::Ready | crate::os::LinkState::Failed
                )
        })
    }

    /// Avoid recomputing identifiers and checking both mutation policies on
    /// every packet. Explicit captures and preparation always refresh.
    pub(crate) fn sample_configuration(&mut self, app: &c::Snapshot) {
        if self.diagnostics.active_connection
            && app.phase == c::Phase::Ready
            && self.diagnostics.connections.last().is_some_and(|last| {
                last.application_generation == app.generation.0
                    && last.generation == self.policy.active.as_ref().map(|a| a.generation)
                    && last.state == Code::Ready
                    && self.monotonic_ms().saturating_sub(last.observed_ms) < 1000
                    && last.current_loaded == app.configuration.current.is_some()
                    && last.defaults_loaded == app.configuration.defaults.is_some()
                    && last.schema.is_some() == app.configuration.observed_schema.is_some()
                    && last.write_block
                        == app
                            .configuration_write_block_reason
                            .and_then(|r| Code::parse(operations::block_code(r)))
            })
        {
            return;
        }
        self.observe_configuration(app);
    }

    pub(crate) fn observe_configuration(&mut self, app: &c::Snapshot) {
        use c::mutation::ConfigurationMutation as M;
        let now = self.monotonic_ms();
        let active = self.policy.active.as_ref();
        let generation = active.map(|a| a.generation);
        if app.phase == c::Phase::Disconnected
            || app.standalone_bms
            || self.diagnostic_link_pending()
        {
            self.diagnostics.active_connection = false;
            return;
        }
        let cfg = &app.configuration;
        let busy = self
            .pending
            .values()
            .any(|p| p.kind.board_timeout_ms().is_some());
        let read_block = if app.phase != c::Phase::Ready {
            Some(Code::DetailReconnecting)
        } else if cfg.availability == c::configuration::Availability::Loading {
            Some(Code::DetailLoading)
        } else if cfg.identity.is_none() {
            Some(Code::ApiUnavailable)
        } else if !cfg.current_mode_allowed || !self.runtime.current_configuration_allowed(now) {
            Some(Code::DetailModeNotNormal)
        } else if busy || cfg.pending.is_some() {
            Some(Code::DetailBusy)
        } else {
            None
        };
        let blocker = |m| {
            self.runtime
                .configuration_mutation_block_reason(m, now)
                .map(|r| Code::parse(operations::block_code(r)).unwrap_or(Code::Unknown))
                .or(busy.then_some(Code::DetailBusy))
        };
        let write_block = blocker(M::Write);
        let tune_apply_block = blocker(M::TuneApply);
        let d = &mut self.diagnostics;
        d.active_connection = true;
        let same = d.connections.last().is_some_and(|last| {
            last.generation == generation && last.application_generation == app.generation.0
        });
        if !same && d.context.get(&Kind::Metadata).is_some_and(|m|
                !matches!(m.facts.get(&Key::ApplicationGeneration),Some(Datum::Count(g)) if *g==app.generation.0)) {
            d.context.remove(&Kind::Metadata);
        }
        let mut schema = if same {
            d.connections.pop().and_then(|last| last.schema)
        } else {
            None
        };
        if let Some(s) = &cfg.observed_schema
            && schema.as_ref().is_none_or(|old| {
                old.fingerprint != s.fingerprint
                    || old.from_cache != (s.source == c::configuration::SchemaSource::Cache)
                    || old.bundled != (s.source == c::configuration::SchemaSource::Bundle)
            })
        {
            let recognized = s.layout.is_empty();
            schema = Some(Schema {
                fingerprint: s.fingerprint.clone(),
                wire_signature: s.wire_signature,
                field_count: s.field_count,
                from_cache: s.source == c::configuration::SchemaSource::Cache,
                bundled: s.source == c::configuration::SchemaSource::Bundle,
                recognized_identity: recognized,
                known_profile: s.known_profile,
                comparison: if recognized {
                    None
                } else {
                    app.reported_refloat_version
                        .as_deref()
                        .and_then(|v| schema::compare(s, v))
                },
            });
        }
        let board_id = app.discovery.selected.as_ref().and_then(|b| {
            float_view_product_store::board_identity(Some(&b.identity.controller_uuid))
        });
        let board = active
            .and_then(|a| a.board.as_ref())
            .filter(|b| Some(&b.device_history_id) == board_id.as_ref());
        let saved = board.and_then(|b| {
            self.policy
                .boards
                .iter()
                .find(|s| s.saved_device_id == b.saved_device_id)
        });
        let board_name = match saved {
            Some(s) => s.custom_display_name.as_ref(),
            None => board.and_then(|b| b.custom_display_name.as_ref()),
        };
        let observation = Connection {
            run: d.run,
            generation,
            application_generation: app.generation.0,
            observed_ms: now,
            state: Code::parse(operations::phase_code(app.phase)).unwrap_or(Code::Unknown),
            board_id,
            saved_device_id: board
                .map(|b| b.saved_device_id.clone())
                .filter(|s| valid_id(s)),
            board_name: board_name.filter(|s| valid_name(s)).cloned(),
            reported_version: app.reported_refloat_version.as_deref().and_then(version),
            configuration_version: cfg
                .identity
                .as_ref()
                .and_then(|id| version(&id.package_version)),
            git_hash: app.refloat_git_hash,
            schema,
            current_loaded: cfg.current.is_some(),
            defaults_loaded: cfg.defaults.is_some(),
            read_block,
            write_block,
            tune_apply_block,
        };
        if d.connections.len() == MAX_CONNECTIONS {
            d.connections.remove(0);
            d.connections_clipped = true;
        }
        d.connections.push(observation);
    }

    pub fn report_unavailable_tune(&mut self, id: &str, reason: SelectionBlock) {
        let now = self.monotonic_ms();
        if !self.admit_tune_report(now) {
            return;
        }
        let epoch = self.epoch_ms();
        let app = self.runtime.snapshot().application;
        self.observe_configuration(&app);
        let lookup = self.store.diagnostic_tunes().and_then(|r| r.read(Some(id)));
        let lookup_failed = lookup.is_err();
        let tune = lookup.ok().and_then(|(mut items, _)| items.pop());
        let d = &mut self.diagnostics;
        let mut facts = BTreeMap::from([(
            Key::TuneFound,
            if lookup_failed {
                Datum::Code(Code::Unknown)
            } else {
                Datum::Flag(tune.is_some())
            },
        )]);
        if d.active_connection {
            facts.insert(Key::ApplicationGeneration, Datum::Count(app.generation.0));
        }
        if let Some(active) = &self.policy.active {
            facts.insert(Key::Generation, Datum::Count(active.generation));
        }
        if let Some(t) = &tune {
            facts.insert(
                Key::RequestedSchemaFingerprint,
                Datum::Fingerprint(t.identity.schema_fingerprint.clone()),
            );
            facts.insert(
                Key::RequestedWireSignature,
                Datum::Count(t.identity.wire_signature.into()),
            );
            if d.active_connection
                && let Some(board) = tune_identity(&app)
            {
                let m = board.compare(&t.identity);
                facts.extend([
                    (Key::Compatible, Datum::Flag(m.compatible())),
                    (Key::VersionMatches, Datum::Flag(m.version_matches)),
                    (Key::PackageMatches, Datum::Flag(m.package_matches)),
                    (Key::SignatureMatches, Datum::Flag(m.signature_matches)),
                    (Key::SchemaMatches, Datum::Flag(m.fingerprint_matches)),
                ]);
            }
        }
        if d.active_connection
            && let Some(block) = d
                .connections
                .last()
                .filter(|last| last.application_generation == app.generation.0)
                .and_then(|last| last.tune_apply_block)
        {
            facts.insert(Key::WriteBlock, Datum::Code(block));
        }
        d.sequence = d.sequence.saturating_add(1);
        d.retain_record(
            Record {
                run: d.run,
                sequence: d.sequence,
                elapsed_ms: now,
                kind: Kind::TuneReview,
                facts,
                content: None,
                detail: None,
                selection: Some(Selection {
                    reason,
                    tune_version: tune
                        .as_ref()
                        .and_then(|t| version(&t.identity.package_version)),
                    tune_name: tune
                        .as_ref()
                        .map(|t| t.name.clone())
                        .filter(|s| valid_name(s)),
                    tune_id: tune.map(|t| t.id).filter(|id| valid_id(id)),
                }),
            },
            epoch,
            true,
        );
        d.capture(now, epoch, "configuration_failure", false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_custom_suffix_without_exporting_firmware_text() {
        let value = json!(version("1.3.2-PRIVATE"));
        assert_eq!(value["suffix"], "custom");
        assert_eq!(value["patch"], 2);
        assert!(!value.to_string().contains("PRIVATE"));
        assert_eq!(json!(version("1.3.2-beta1"))["suffix"], "beta1");
        assert_eq!(json!(version("1.3.2-2"))["suffix"], "patch_artifact");
        assert!(version("PRIVATE").is_none());
        assert!(!valid_name("/PRIVATE/path"));
        assert!(!valid_name("PRIVATE\nname"));
    }
}
