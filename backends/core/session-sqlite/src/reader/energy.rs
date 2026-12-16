use super::*;
use float_view_session_history_kernel::energy::{
    EnergyCounters, EnergyPoint, EnergyResult, EnergySeries,
};

// Keep at most one bounded prefix per validated database. Long sessions beyond
// this budget still stream through the reducer without retaining more rows.
const INDEX_ROWS: usize = 131_072;
const MAX_ROWS: usize = 1_000_000;

pub(super) struct EnergyIndex {
    boundary: PublishedBoundary,
    fields: Vec<String>,
    end: u64,
    points: Vec<EnergyPoint>,
}

impl SessionReader {
    pub fn reduce_energy(
        &mut self,
        fields: &[String],
        intervals: &[[u64; 3]],
        policy: GapPolicy,
        boundary: PublishedBoundary,
    ) -> Result<EnergyResult, ReaderError> {
        let validated = self.validated.clone();
        let cancelled = self.cancelled.clone();
        let tx = self.deferred()?;
        validate_boundary(&tx, boundary)?;
        let mut series =
            EnergySeries::new(fields, intervals, policy, read_metadata(&tx)?.cadence())
                .map_err(|_| ReaderError::InvalidInput)?;
        let start = intervals[0][0];
        let end = intervals.last().ok_or(ReaderError::InvalidInput)?[1];
        let validated = validated.filter(|entry| entry.unchanged());
        let cached = validated
            .as_ref()
            .and_then(|entry| entry.energy.lock().ok()?.clone())
            .filter(|index| {
                index.boundary == boundary && index.fields == fields && index.end >= end
            });
        if let Some(index) = cached {
            let begin = index.points.partition_point(|p| p.elapsed_ms < start);
            for point in index.points[begin..]
                .iter()
                .take_while(|p| p.elapsed_ms <= end)
            {
                if cancelled.load(Ordering::Relaxed) {
                    return Err(ReaderError::Cancelled);
                }
                series
                    .append(*point)
                    .map_err(|_| ReaderError::Incompatible)?;
            }
        } else {
            let mut counters = EnergyCounters::default();
            let mut points = Vec::new();
            let mut keep = validated.is_some();
            let resolved = resolve_fields(&tx, fields)?;
            let mut params = Vec::new();
            let expressions = field_expressions(&resolved, &mut params)?;
            let sql = format!(
                "SELECT monotonic_elapsed_ms,sequence,ride_state,{} FROM sample WHERE monotonic_elapsed_ms<=? AND sequence<=? ORDER BY monotonic_elapsed_ms,sequence LIMIT ?",
                expressions.join(",")
            );
            params.extend([
                Value::Integer(to_i64(end)?),
                Value::Integer(to_i64(boundary.sample_sequence)?),
                Value::Integer((MAX_ROWS + 1) as i64),
            ]);
            let mut statement = tx.prepare(&sql).map_err(map_sqlite)?;
            let mut rows = statement
                .query(params_from_iter(params))
                .map_err(map_sqlite)?;
            let mut count = 0;
            while let Some(row) = rows.next().map_err(map_sqlite)? {
                count += 1;
                if count > MAX_ROWS {
                    return Err(ReaderError::InvalidInput);
                }
                let elapsed_ms = from_i64(row.get(0).map_err(map_sqlite)?)?;
                let sequence = from_i64(row.get(1).map_err(map_sqlite)?)?;
                let phase = ride_phase(
                    row.get_ref(2)
                        .map_err(map_sqlite)?
                        .as_str()
                        .map_err(|_| ReaderError::Corrupt)?,
                )?;
                let first = row.get(3).map_err(map_sqlite)?;
                let second = if fields.len() == 2 {
                    row.get(4).map_err(map_sqlite)?
                } else {
                    Some(0.0)
                };
                let point = counters.observe(elapsed_ms, sequence, phase, [first, second]);
                if elapsed_ms >= start {
                    series
                        .append(point)
                        .map_err(|_| ReaderError::Incompatible)?;
                }
                if keep && count <= INDEX_ROWS {
                    points.push(point)
                } else if keep {
                    keep = false;
                    points = Vec::new();
                }
            }
            if keep
                && let Some(entry) = validated
                && entry.unchanged()
                && let Ok(mut slot) = entry.energy.lock()
            {
                *slot = Some(Arc::new(EnergyIndex {
                    boundary,
                    fields: fields.to_vec(),
                    end,
                    points,
                }));
            }
        }
        tx.commit().map_err(map_sqlite)?;
        series.finish().map_err(|_| ReaderError::Incompatible)
    }
}
