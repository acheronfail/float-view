//! Immutable, sample-independent observations of portable Refloat settings.
use super::*;
use serde::{Deserialize, Serialize};

const MAX_BYTES: usize = 65_536;
const MAX_TUNES: usize = 128;
pub const MAX_TUNE_PAGE: usize = 3;
const SAFE: u64 = 9_007_199_254_740_991;

#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum RecordedValue {
    Number(f64),
    Boolean(bool),
    Text(String),
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RecordedSetting {
    pub name: String,
    pub label: String,
    pub value: RecordedValue,
    pub scale: f64,
    pub precision: Option<u8>,
    pub suffix: String,
    pub choice: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RecordedTune {
    pub sequence: u64,
    pub elapsed_ms: u64,
    pub settings: Vec<RecordedSetting>,
}

impl RecordedTune {
    fn valid(&self) -> bool {
        let mut names = BTreeSet::new();
        (1..=SAFE).contains(&self.sequence)
            && self.elapsed_ms <= SAFE
            && (1..=512).contains(&self.settings.len())
            && self.settings.iter().all(|s| {
                !s.name.is_empty()
                    && s.name.len() <= 256
                    && names.insert(&s.name)
                    && s.label.len() <= 1024
                    && s.suffix.len() <= 256
                    && s.choice.as_ref().is_none_or(|v| v.len() <= 1024)
                    && s.precision.is_none_or(|v| v <= 20)
                    && s.scale.is_finite()
                    && s.scale > 0.0
                    && match &s.value {
                        RecordedValue::Number(v) => (v * s.scale).is_finite(),
                        RecordedValue::Text(v) => v.len() <= 4096,
                        RecordedValue::Boolean(_) => true,
                    }
            })
    }

    fn values(&self) -> BTreeMap<&str, &RecordedValue> {
        self.settings
            .iter()
            .map(|s| (s.name.as_str(), &s.value))
            .collect()
    }
}

pub(super) fn read_tunes(
    db: &Connection,
    through: u64,
    start: u64,
    end: u64,
    after: u64,
    limit: usize,
) -> Result<Vec<RecordedTune>, WriterError> {
    let mut statement = db
        .prepare(
            "SELECT sequence,monotonic_elapsed_ms,source_sample_sequence,
        CASE WHEN length(CAST(details_json AS BLOB))<=? THEN details_json ELSE '' END
        FROM session_event WHERE kind='tuneSnapshot' AND sequence<=? AND sequence>?
        AND monotonic_elapsed_ms BETWEEN ? AND ? ORDER BY sequence LIMIT ?",
        )
        .map_err(map_sqlite)?;
    let mut rows = statement
        .query(params![MAX_BYTES, through, after, start, end, limit])
        .map_err(map_sqlite)?;
    let mut result = Vec::new();
    let mut previous = 0;
    while let Some(row) = rows.next().map_err(map_sqlite)? {
        let raw: String = row.get(3).map_err(map_sqlite)?;
        let tune: RecordedTune =
            serde_json::from_str(&raw).map_err(|_| WriterError::Incompatible)?;
        if !tune.valid()
            || tune.sequence != row.get::<_, u64>(0).map_err(map_sqlite)?
            || tune.elapsed_ms != row.get::<_, u64>(1).map_err(map_sqlite)?
            || row.get::<_, Option<u64>>(2).map_err(map_sqlite)?.is_some()
            || tune.elapsed_ms < previous
            || result.len() >= MAX_TUNES
        {
            return Err(WriterError::Incompatible);
        }
        previous = tune.elapsed_ms;
        result.push(tune);
    }
    Ok(result)
}

pub(super) fn count(db: &Connection, through: u64) -> Result<usize, WriterError> {
    let count = db
        .query_row(
            "SELECT count(*) FROM session_event WHERE kind='tuneSnapshot' AND sequence<=?",
            [through],
            |r| r.get(0),
        )
        .map_err(map_sqlite)?;
    if count > MAX_TUNES {
        return Err(WriterError::Incompatible);
    }
    Ok(count)
}

pub(super) fn validate(db: &Connection, boundary: &CommitMarker) -> Result<(), WriterError> {
    let through = boundary.committed_event_sequence;
    let tunes = read_tunes(
        db,
        through,
        0,
        boundary.committed_elapsed_ms,
        0,
        MAX_TUNES + 1,
    )?;
    if tunes.len() != count(db, through)? {
        return Err(WriterError::Incompatible);
    }
    Ok(())
}

impl SessionWriter {
    pub fn append_tune(
        &mut self,
        elapsed_ms: u64,
        at_ms: i64,
        settings: Vec<RecordedSetting>,
    ) -> Result<CommitMarker, WriterError> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(map_sqlite)?;
        let boundary = read_marker(&tx)?;
        let through = boundary.committed_event_sequence;
        let tune = RecordedTune {
            sequence: through.checked_add(1).ok_or(WriterError::InvalidInput)?,
            elapsed_ms,
            settings,
        };
        if !tune.valid() || at_ms < 0 {
            return Err(WriterError::InvalidInput);
        }
        let json = serde_json::to_string(&tune).map_err(|_| WriterError::InvalidInput)?;
        if json.len() > MAX_BYTES {
            return Err(WriterError::InvalidInput);
        }
        let last: Option<u64> = tx
            .query_row(
                "SELECT max(sequence) FROM session_event WHERE kind='tuneSnapshot' AND sequence<=?",
                [through],
                |r| r.get(0),
            )
            .map_err(map_sqlite)?;
        if let Some(last) = last {
            let previous = read_tunes(&tx, last, 0, SAFE, last.saturating_sub(1), 1)?
                .pop()
                .ok_or(WriterError::Incompatible)?;
            if previous.elapsed_ms > elapsed_ms {
                return Err(WriterError::InvalidInput);
            }
            if previous.values() == tune.values() {
                return Ok(boundary);
            }
            if count(&tx, through)? >= MAX_TUNES {
                return Err(WriterError::Full);
            }
        }
        tx.execute("INSERT INTO session_event(sequence,observed_at_ms,monotonic_elapsed_ms,kind,details_json) VALUES (?,?,?,'tuneSnapshot',?)", params![tune.sequence,at_ms,elapsed_ms,json]).map_err(map_sqlite)?;
        tx.execute("UPDATE commit_marker SET committed_event_sequence=?,committed_event_count=committed_event_count+1,committed_elapsed_ms=MAX(committed_elapsed_ms,?),committed_at_ms=? WHERE singleton=1",params![tune.sequence,elapsed_ms,at_ms]).map_err(map_sqlite)?;
        let marker = read_marker(&tx)?;
        tx.commit().map_err(map_sqlite)?;
        Ok(marker)
    }
}
