use super::*;
use crate::BackendService;
use std::{
    fs::{File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::Arc,
};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub report_id: String,
    pub summary: String,
    pub complete: bool,
    pub clipped: bool,
    pub dropped_records: u64,
    pub expires_in_ms: u64,
}
pub(crate) struct ReportFile {
    path: PathBuf,
    _lease: store::Lease,
    pub(crate) owner: u64,
    pub(crate) cancelled: std::sync::atomic::AtomicBool,
}
impl ReportFile {
    pub fn path(&self) -> &Path {
        &self.path
    }
    pub fn len(&self) -> float_view_product_store::Result<u64> {
        store::safe(&self.path, false).map_err(|_| float_view_product_store::Error::Io)?;
        Ok(self.path.metadata()?.len())
    }
    pub fn read(&self, offset: u64, target: &mut [u8]) -> float_view_product_store::Result<usize> {
        if target.len() > 65_536 || offset > self.len()? {
            return Err(float_view_product_store::Error::InvalidInput);
        }
        let mut f = File::open(&self.path)?;
        f.seek(SeekFrom::Start(offset))?;
        Ok(f.read(target)?)
    }
}
impl Drop for ReportFile {
    fn drop(&mut self) {
        if store::safe(&self.path, false).is_ok() {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}
pub(super) struct Prepared {
    pub owner: u64,
    pub expires: u64,
    pub generation: u64,
    pub preview: Preview,
    pub file: Arc<ReportFile>,
}
pub struct ReportWork {
    prepared: Prepared,
    incident: Option<Incident>,
    current: Vec<Record>,
    environment: Vec<Record>,
    connections: Vec<evidence::Connection>,
    current_clipped: bool,
    preparation: Value,
    tunes: float_view_product_store::Result<float_view_product_store::DiagnosticTunes>,
    identity: Option<float_view_product_store::TuneIdentity>,
    now: u64,
    epoch: i64,
    _permit: crate::files::Permit,
}
pub struct ReportCompletion(Prepared);

#[derive(Default)]
struct Aliases {
    runs: BTreeMap<u64, u64>,
    keys: BTreeMap<Key, BTreeMap<(u64, u64), u64>>,
}
impl Aliases {
    fn run(&mut self, id: u64) -> u64 {
        let next = self.runs.len() as u64 + 1;
        *self.runs.entry(id).or_insert(next)
    }
    fn key(&mut self, run: u64, key: Key, id: u64) -> u64 {
        let map = self.keys.entry(key).or_default();
        let next = map.len() as u64 + 1;
        *map.entry((run, id)).or_insert(next)
    }
    fn record(&mut self, record: &mut Record) {
        record.run = self.run(record.run);
        for (key, datum) in &mut record.facts {
            let key = match key {
                Key::Generation
                | Key::ApplicationGeneration
                | Key::Operation
                | Key::ConfigurationOperation
                | Key::ContentId => *key,
                Key::BlockingOperation => Key::Operation,
                _ => continue,
            };
            if let Datum::Count(id) = datum {
                *id = self.key(record.run, key, *id);
            }
        }
    }
    fn connections(
        &mut self,
        connections: &mut [evidence::Connection],
        at: Option<u64>,
    ) -> Vec<Value> {
        connections
            .iter_mut()
            .map(|c| {
                c.run = self.run(c.run);
                c.generation = c.generation.map(|id| self.key(c.run, Key::Generation, id));
                c.application_generation =
                    self.key(c.run, Key::ApplicationGeneration, c.application_generation);
                let mut v = c.export();
                v.as_object_mut().unwrap().remove("observedMs");
                v["ageAtSnapshotMs"] = json!(at.map(|now| now.saturating_sub(c.observed_ms)));
                v
            })
            .collect()
    }
    fn window(
        &mut self,
        events: &mut [Record],
        context: &mut [Record],
        offset: usize,
        bytes: &mut Vec<u8>,
    ) -> Result<Value, Failure> {
        let first = events.first().map_or(0, |e| e.elapsed_ms);
        let span = events
            .last()
            .map_or(0, |e| e.elapsed_ms.saturating_sub(first));
        for record in events.iter_mut() {
            self.record(record);
            record.elapsed_ms = record.elapsed_ms.saturating_sub(first);
            if !record.valid() {
                return Err(Failure::Unavailable);
            }
            serde_json::to_writer(&mut *bytes, &record).map_err(|_| Failure::Internal)?;
            bytes.push(b'\n');
        }
        let device = context.iter_mut().find(|r| r.kind == Kind::Device).map(|record| {
            self.record(record);
            json!({"run":record.run,"generation":record.facts.get(&Key::Generation),"detail":record.detail})
        });
        let environment = context
            .iter_mut()
            .filter(|r| r.kind != Kind::Device)
            .map(|r| {
                self.record(r);
                json!({"run":r.run,"kind":r.kind,"facts":r.facts})
            })
            .collect::<Vec<_>>();
        Ok(
            json!({"eventOffset":offset,"eventCount":events.len(),"spanMs":span,"environment":environment,"lastConnectionAttempt":device,
            "truncatedContents":events.iter().any(|r|matches!(r.facts.get(&Key::Truncated),Some(Datum::Flag(true))))}),
        )
    }
}

impl ReportWork {
    pub fn run(mut self) -> Result<ReportCompletion, Failure> {
        if self.prepared.file.cancelled.load(Ordering::Relaxed) {
            return Err(Failure::NotFound);
        }
        let id = self.prepared.preview.report_id.clone();
        let mut aliases = Aliases::default();
        let mut events = Vec::new();
        let mut offset = 0;
        let mut incident = Value::Null;
        if let Some(i) = &mut self.incident {
            if !i.valid() {
                return Err(Failure::Unavailable);
            }
            incident = aliases.window(&mut i.events, &mut i.context, 0, &mut events)?;
            offset = i.events.len();
            incident["ageMs"] = json!(self.epoch.checked_sub(i.created_ms).filter(|v| *v >= 0));
            incident["source"] = json!("retained_incident");
            incident["reason"] = json!(i.reason);
            incident["complete"] = json!(i.complete);
            incident["clipped"] = json!(i.clipped);
            incident["occurrences"] = json!(i.occurrences);
            incident["connectionIndex"] = json!(i.connection_index);
            incident["connections"] = json!(aliases.connections(&mut i.connections, i.captured_ms));
        }
        let mut current = aliases.window(
            &mut self.current,
            &mut self.environment,
            offset,
            &mut events,
        )?;
        current["source"] = json!("preparation");
        current["ageMs"] = json!(0);

        current["connections"] = json!(aliases.connections(&mut self.connections, Some(self.now)));
        let library = evidence::diagnostic_library(self.tunes, self.identity);
        let omitted = ["current", "defaults"].iter().any(|key| {
            self.preparation[key]["omitted"]
                .as_u64()
                .is_some_and(|n| n > 0)
        });
        let current_complete = library["status"] == "available" && !omitted;
        let current_clipped = self.current_clipped
            || omitted
            || library["truncated"] == true
            || current["truncatedContents"] == true;
        current["clipped"] = json!(current_clipped);
        current["complete"] = json!(current_complete);
        self.prepared.preview.complete &= current_complete;
        self.prepared.preview.clipped |= current_clipped || incident["truncatedContents"] == true;
        self.preparation["tunes"] = library;
        current["snapshot"] = self.preparation;
        let count = offset + self.current.len();
        let reason = incident["reason"].as_str().unwrap_or("current_context");
        let age = incident["ageMs"]
            .as_u64()
            .map_or_else(|| "unknown".to_owned(), |ms| format!("{ms} ms"));
        let retained = if incident.is_null() {
            "none".to_owned()
        } else {
            format!("{offset} events, age {age}")
        };
        let occurrences = incident["occurrences"].as_u64().unwrap_or(0);
        let build = env!("FLOAT_VIEW_BUILD_REVISION");
        let version = option_env!("FLOAT_VIEW_DIAGNOSTIC_VERSION").unwrap_or("unknown");
        let channel = if version.contains("nightly") {
            "nightly"
        } else if version.contains("rc") {
            "candidate"
        } else if version == "unknown" {
            "unknown"
        } else {
            "stable"
        };
        let preview = &mut self.prepared.preview;
        let context = if incident.is_null() {
            &current["environment"]
        } else {
            &incident["environment"]
        };
        let context = serde_json::to_string_pretty(context).map_err(|_| Failure::Internal)?;
        let summary = format!(
            "Float View diagnostic report {id}\nBuild: {build}\nVersion: {version}\nChannel: {channel}\nReason: {reason}\nEvents: {count}\nOccurrences: {occurrences}\nComplete capture: {}\nContext clipped: {}\nDropped records: {}\n\nRetained incident: {retained}. Preparation: {} recent events, state {}. See manifest.json for both windows, connection identities, configuration values, schema differences and saved Tune checks. Null facts are unknown or unavailable. A null blocker means no known block. Event offsets are zero-based and times restart at each window. Windows may overlap.\n\nIncludes Bluetooth identifiers and advertised names for connection attempts, error messages and stacks, saved board and Tune names and IDs, Tune values, configuration contents, schema identities, non-location telemetry and classified protocol payloads. VESC discovery packets can contain hardware identifiers and firmware text.\nExcludes routes traveled, credentials and unclassified or location-bearing packets.\n\nConnection correlation: generation identifies the transport connection and application_generation identifies the controller protocol generation. Run, generations, operation and configuration_operation are separate report-local namespaces. blocking_operation refers to operation.\nError text: concatenate detail.message or detail.stack by content_id and byte offset within each window.\nContent fragments: within each window group by content_id and category, order by byte offset, hex-decode and concatenate. Configuration and telemetry are UTF-8 JSON with nonempty configuration text redacted. Packets are VESC payload bytes after framing. Discovery retains outgoing CAN forwarding headers. total_bytes gives original size. truncated flags disclose the 32 KiB cap. Clipping can omit fragments.\n\nPrimary window environment:\n{context}\n",
            preview.complete,
            preview.clipped,
            preview.dropped_records,
            self.current.len(),
            current["snapshot"]["state"].as_str().unwrap_or("unknown")
        );
        if summary.len() > 8192 {
            return Err(Failure::Unavailable);
        }
        preview.summary = summary.clone();
        let manifest = json!({"version":2,"reportId":id,"complete":preview.complete,"clipped":preview.clipped,"droppedRecords":preview.dropped_records,
            "eventCount":count,"preWindowMs":30000,"postWindowMs":10000,"incident":incident,"current":current,
            "omissions":["locations","credentials","firmwareTextOutsideDiscovery","unclassifiedPackets","locationBearingPackets","tuneDescriptions"],"maxReportBytes":MAX_REPORT_BYTES});
        let path = self.prepared.file.path();
        let f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(|_| Failure::Unavailable)?;
        let mut zip = zip::ZipWriter::new(f);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored)
            .unix_permissions(0o600);
        for (name, bytes) in [
            ("report.md", summary.into_bytes()),
            ("events.jsonl", events),
            (
                "manifest.json",
                serde_json::to_vec(&manifest).map_err(|_| Failure::Internal)?,
            ),
        ] {
            zip.start_file(name, options)
                .map_err(|_| Failure::Unavailable)?;
            zip.write_all(&bytes).map_err(|_| Failure::Unavailable)?;
        }
        let file = zip.finish().map_err(|_| Failure::Unavailable)?;
        file.sync_all().map_err(|_| Failure::Unavailable)?;
        if file.metadata().map_err(|_| Failure::Unavailable)?.len() > MAX_REPORT_BYTES {
            return Err(Failure::Unavailable);
        }
        Ok(ReportCompletion(self.prepared))
    }
}
impl BackendService {
    pub fn diagnostic_list(&mut self) -> Value {
        let now = self.monotonic_ms();
        let epoch = self.epoch_ms();
        self.diagnostics.tick(now, epoch);
        let d = &self.diagnostics;
        json!({"persistence":if d.sink.as_ref().is_some_and(|s|s.available.load(Ordering::Relaxed)){"available"}else{"memoryOnly"},"droppedRecords":d.sink.as_ref().map_or(0,|s|s.dropped.load(Ordering::Relaxed)),"incidents":d.incidents.iter().rev().map(|i|json!({"incidentId":i.id.to_string(),"reason":i.reason,"complete":i.complete,"clipped":i.clipped,"ageMs":epoch.saturating_sub(i.created_ms).max(0) as u64})).collect::<Vec<_>>()})
    }
    pub fn diagnostic_capture(&mut self) -> Result<Value, Failure> {
        self.record_configuration_contents(None);
        let now = self.monotonic_ms();
        let epoch = self.epoch_ms();
        let id = self
            .diagnostics
            .capture_incident(now, epoch, Reason::Manual, true)?;
        Ok(json!({"incidentId":id.to_string(),"capturing":true}))
    }
    pub fn begin_diagnostic_report(
        &mut self,
        owner: u64,
        incident: Option<&str>,
    ) -> Result<ReportWork, Failure> {
        let now = self.monotonic_ms();
        let epoch = self.epoch_ms();
        self.diagnostics.tick(now, epoch);
        let permit = self.files.permit().map_err(crate::store_failure)?;
        if self.diagnostics.reports.len() >= 2 {
            return Err(Failure::Unavailable);
        }
        let incident = incident
            .map(|id| {
                let id = identifier(id)?;
                self.diagnostics
                    .incidents
                    .iter()
                    .find(|i| i.id == id)
                    .cloned()
                    .ok_or(Failure::NotFound)
            })
            .transpose()?;
        let app = self.runtime.snapshot().application;
        self.observe_configuration(&app);
        let mut preparation = self.preparation_snapshot(&app);
        let d = &mut self.diagnostics;
        let connections = d.connections.clone();
        let current: Vec<Record> = d
            .ring
            .iter()
            .filter(|(at, _)| now.saturating_sub(*at) <= 30_000)
            .filter_map(|(_, r)| serde_json::from_str(r).ok())
            .collect();
        let current_clipped = current.len() == MAX_EVENTS || d.connections_clipped;
        let complete = incident.as_ref().is_none_or(|i| i.complete);
        let clipped = incident.as_ref().is_some_and(|i| i.clipped) || current_clipped;
        let environment = d.context.values().filter(|r| {
            r.kind != Kind::Metadata || (d.active_connection &&
                matches!(r.facts.get(&Key::Generation),Some(Datum::Count(g)) if Some(*g)==self.policy.active.as_ref().map(|a|a.generation)))
        }).cloned().collect();
        preparation["connectionIndex"] = json!(if d.active_connection {
            connections.len().checked_sub(1)
        } else {
            None
        });
        let sink = d
            .sink
            .as_ref()
            .filter(|s| s.available.load(Ordering::Relaxed))
            .ok_or(Failure::Unavailable)?;
        let slot = d
            .report_slots
            .iter()
            .position(|s| s.upgrade().is_none())
            .ok_or(Failure::Unavailable)?;
        // Reserve before spawning work. The file lease pins its slot even after
        // a handle is cleared or native presentation outlives the frontend.
        let file = Arc::new(ReportFile {
            path: sink.root.join(format!("float-view-diagnostics-{slot}.zip")),
            _lease: sink.lease.clone(),
            owner,
            cancelled: std::sync::atomic::AtomicBool::new(false),
        });
        d.report_slots[slot] = Arc::downgrade(&file);
        let mut random = [0u8; 8];
        getrandom::fill(&mut random).map_err(|_| Failure::Unavailable)?;
        let report_id = (u64::from_le_bytes(random) & 9_007_199_254_740_991).max(1);
        if d.reports.contains_key(&report_id) {
            return Err(Failure::Unavailable);
        }
        let prepared = Prepared {
            owner,
            expires: now.saturating_add(REPORT_TTL),
            generation: d.report_generation,
            preview: Preview {
                report_id: report_id.to_string(),
                summary: String::new(),
                complete,
                clipped,
                dropped_records: sink.dropped.load(Ordering::Relaxed),
                expires_in_ms: REPORT_TTL,
            },
            file,
        };
        Ok(ReportWork {
            prepared,
            incident,
            current,
            environment,
            connections,
            current_clipped,
            preparation,
            tunes: self.store.diagnostic_tunes(),
            identity: if d.active_connection {
                evidence::tune_identity(&app)
            } else {
                None
            },
            now,
            epoch,
            _permit: permit,
        })
    }
    pub fn complete_diagnostic_report(
        &mut self,
        completion: ReportCompletion,
    ) -> Result<Preview, Failure> {
        let prepared = completion.0;
        if prepared.file.cancelled.load(Ordering::Relaxed)
            || prepared.generation != self.diagnostics.report_generation
            || self.monotonic_ms() >= prepared.expires
        {
            return Err(Failure::NotFound);
        }
        let preview = prepared.preview.clone();
        let id = identifier(&preview.report_id)?;
        self.diagnostics.reports.insert(id, prepared);
        Ok(preview)
    }
    pub fn replace_diagnostic_report(&mut self, owner: u64, id: &str) -> Result<(), Failure> {
        let id = identifier(id)?;
        if self
            .diagnostics
            .reports
            .get(&id)
            .is_none_or(|r| r.owner != owner)
        {
            return Err(Failure::NotFound);
        }
        self.diagnostics.reports.remove(&id);
        Ok(())
    }
    pub fn diagnostic_export(&mut self, owner: u64, id: &str) -> Result<(u64, String), Failure> {
        let now = self.monotonic_ms();
        let report = self
            .diagnostics
            .reports
            .get(&identifier(id)?)
            .filter(|r| r.owner == owner && now < r.expires)
            .ok_or(Failure::NotFound)?;
        let name = report
            .file
            .path()
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or(Failure::Internal)?
            .to_owned();
        let file = report.file.clone();
        let transfer = self
            .adopt_diagnostic_file(owner, file)
            .map_err(crate::store_failure)?;
        Ok((transfer, name))
    }
    pub fn diagnostic_clear(&mut self) -> Result<std::sync::mpsc::Receiver<bool>, Failure> {
        let d = &mut self.diagnostics;
        d.report_generation = d.report_generation.saturating_add(1);
        d.reports.clear();
        d.incidents.clear();
        d.incident_sizes.clear();
        d.last_telemetry_content = None;
        d.last_configuration_content = None;
        d.ring.clear();
        d.pending.clear();
        d.context.clear();
        d.connections.clear();
        d.active_connection = false;
        d.connections_clipped = false;
        d.capture_until = None;
        d.last_capture = None;
        d.last_manual = None;
        let receiver = if let Some(s) = &d.sink {
            s.clear().ok_or(Failure::Unavailable)?
        } else {
            let (tx, rx) = std::sync::mpsc::sync_channel(1);
            let _ = tx.send(true);
            rx
        };
        Ok(receiver)
    }
    pub fn diagnostic_ui_error(&mut self, client: u64, error: UiError) -> Result<(), Failure> {
        let now = self.monotonic_ms();
        let epoch = self.epoch_ms();
        let d = &mut self.diagnostics;
        if error.message.as_ref().is_some_and(|s| s.len() > 2048)
            || error.stack.as_ref().is_some_and(|s| s.len() > 8192)
        {
            return Err(Failure::InvalidRequest);
        }
        if d.ui_limits.len() >= 64 && !d.ui_limits.contains_key(&client) {
            return Err(Failure::Unavailable);
        }
        if now.saturating_sub(d.ui_window.0) >= 60_000 {
            d.ui_window = (now, 0);
            d.ui_limits.clear();
        }
        let limit = d.ui_limits.entry(client).or_insert((now, 0));
        if now.saturating_sub(limit.0) >= 60_000 {
            *limit = (now, 0);
        }
        if limit.1 >= 10 || d.ui_window.1 >= 30 {
            return Err(Failure::Unavailable);
        }
        limit.1 += 1;
        d.ui_window.1 += 1;
        d.error_details(now, epoch, error);
        d.capture(now, epoch, "ui_failure", false);
        Ok(())
    }
}
fn identifier(s: &str) -> Result<u64, Failure> {
    if s.len() > 20 || s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return Err(Failure::InvalidRequest);
    }
    s.parse()
        .ok()
        .filter(|id| *id > 0)
        .ok_or(Failure::InvalidRequest)
}
