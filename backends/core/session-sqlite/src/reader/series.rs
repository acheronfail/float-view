//! A window contains exact source observations. Bucket roles and continuity
//! are computed afresh for every request, including a change of gap policy.
use super::*;
use std::collections::VecDeque;

const MAX_BYTES: usize = 40 * 1024 * 1024;
const MAX_ENTRIES: usize = 12;
const MAX_WINDOW_BYTES: usize = 12 * 1024 * 1024;

#[derive(Default)]
pub(super) struct Windows(VecDeque<Arc<Window>>);

impl Windows {
    pub(super) fn find(
        &mut self,
        boundary: PublishedBoundary,
        fields: &[String],
        start: u64,
        end: u64,
    ) -> Option<Arc<Window>> {
        let pos = self.0.iter().position(|w| {
            w.boundary == boundary && w.fields == fields && w.start <= start && w.end >= end
        })?;
        let window = self.0.remove(pos)?;
        self.0.push_front(window.clone());
        Some(window)
    }

    pub(super) fn insert(&mut self, window: Window) {
        if self.0.iter().any(|w| {
            w.boundary == window.boundary
                && w.fields == window.fields
                && w.start <= window.start
                && w.end >= window.end
        }) {
            return;
        }
        self.0
            .retain(|w| w.boundary == window.boundary && w.fields != window.fields);
        self.0.push_front(Arc::new(window));
        while self.0.len() > MAX_ENTRIES
            || self.0.iter().map(|w| w.bytes()).sum::<usize>() > MAX_BYTES
        {
            self.0.pop_back();
        }
    }
}

#[derive(Clone, Copy)]
pub(super) struct Row {
    pub elapsed_ms: u64,
    pub sequence: u64,
    pub phase: RidePhase,
    pub boundary: bool,
    pub unsampled: u16,
}

impl Row {
    pub(super) fn append(
        self,
        values: &[Option<f64>],
        accumulator: &mut SeriesAccumulator,
    ) -> Result<(), ReaderError> {
        if self.boundary {
            accumulator
                .break_segment()
                .map_err(|_| ReaderError::Incompatible)?;
        }
        accumulator
            .append_sparse(
                SeriesObservation {
                    elapsed_ms: self.elapsed_ms,
                    sequence: self.sequence,
                    ride_phase: self.phase,
                    values,
                },
                self.unsampled,
            )
            .map_err(|_| ReaderError::Incompatible)
    }
}

pub(super) struct Window {
    boundary: PublishedBoundary,
    fields: Vec<String>,
    start: u64,
    end: u64,
    rows: Vec<Row>,
    // Only finite measurements are valid, so NaN can represent a missing
    // reading here without doubling the size of every stored value.
    values: Vec<f64>,
}

impl Window {
    pub(super) fn new(
        boundary: PublishedBoundary,
        fields: &[String],
        start: u64,
        end: u64,
    ) -> Self {
        Self {
            boundary,
            fields: fields.to_vec(),
            start,
            end,
            rows: Vec::new(),
            values: Vec::new(),
        }
    }
    fn bytes(&self) -> usize {
        self.rows.capacity() * size_of::<Row>() + self.values.capacity() * size_of::<f64>()
    }
    pub(super) fn push(&mut self, row: Row, values: &[Option<f64>]) -> bool {
        self.rows.push(row);
        self.values
            .extend(values.iter().map(|v| v.unwrap_or(f64::NAN)));
        self.bytes() <= MAX_WINDOW_BYTES
    }
    pub(super) fn reduce(
        &self,
        start: u64,
        end: u64,
        cancelled: &AtomicBool,
        accumulator: &mut SeriesAccumulator,
    ) -> Result<usize, ReaderError> {
        let first = self.rows.partition_point(|r| r.elapsed_ms < start);
        let after = self.rows.partition_point(|r| r.elapsed_ms <= end);
        let width = self.fields.len();
        let mut values = [None; MAX_QUERY_FIELDS];
        let values = &mut values[..width];
        for (&row, raw) in self.rows[first..after]
            .iter()
            .zip(self.values[first * width..].chunks_exact(width))
        {
            if cancelled.load(Ordering::Relaxed) {
                return Err(ReaderError::Cancelled);
            }
            for (out, &value) in values.iter_mut().zip(raw) {
                *out = value.is_finite().then_some(value);
            }
            row.append(values, accumulator)?;
        }
        Ok(after - first)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOUNDARY: PublishedBoundary = PublishedBoundary {
        history_revision: 1,
        sample_sequence: 10,
        event_sequence: 1,
        location_sequence: 0,
    };

    #[test]
    fn reuse_requires_matching_fields_snapshot_and_coverage() {
        let mut windows = Windows::default();
        let fields = ["speed".to_string(), "current".to_string()];
        windows.insert(Window::new(BOUNDARY, &fields, 10, 30));
        assert!(windows.find(BOUNDARY, &fields, 10, 30).is_some());
        assert!(windows.find(BOUNDARY, &fields, 12, 29).is_some());
        assert!(windows.find(BOUNDARY, &fields, 9, 30).is_none());
        assert!(windows.find(BOUNDARY, &fields, 10, 31).is_none());
        assert!(windows.find(BOUNDARY, &fields[..1], 10, 30).is_none());
        let mut reversed = fields.clone();
        reversed.reverse();
        assert!(windows.find(BOUNDARY, &reversed, 10, 30).is_none());
        let newer = PublishedBoundary {
            sample_sequence: 11,
            ..BOUNDARY
        };
        assert!(windows.find(newer, &fields, 10, 30).is_none());
        windows.insert(Window::new(BOUNDARY, &fields, 12, 29));
        assert!(windows.find(BOUNDARY, &fields, 10, 30).is_some());
    }

    #[test]
    fn evicts_least_recently_used_windows_by_count_and_capacity() {
        let mut windows = Windows::default();
        let window = |i: usize| Window::new(BOUNDARY, &[i.to_string()], 0, 30);
        for i in 0..MAX_ENTRIES {
            windows.insert(window(i));
        }
        assert!(windows.find(BOUNDARY, &window(0).fields, 0, 30).is_some());
        windows.insert(window(MAX_ENTRIES));
        assert_eq!(windows.0.len(), MAX_ENTRIES);
        assert!(windows.find(BOUNDARY, &window(1).fields, 0, 30).is_none());
        let mut windows = Windows::default();
        let count = MAX_BYTES / MAX_WINDOW_BYTES;
        for i in 0..=count {
            let mut large = window(i);
            large.values = Vec::with_capacity(MAX_WINDOW_BYTES / size_of::<f64>());
            windows.insert(large);
        }
        assert_eq!(windows.0.len(), count);
        assert!(windows.find(BOUNDARY, &window(0).fields, 0, 30).is_none());
    }

    #[test]
    fn cancellation_interrupts_in_memory_reduction() {
        let fields = ["speedKph".to_string()];
        let mut window = Window::new(BOUNDARY, &fields, 0, 30);
        assert!(window.push(
            Row {
                elapsed_ms: 20,
                sequence: 1,
                phase: RidePhase::Other,
                unsampled: 0,
                boundary: false
            },
            &[Some(1.)]
        ));
        let mut accumulator = SeriesAccumulator::new(SeriesConfig {
            fields: fields.to_vec(),
            start_elapsed_ms: 0,
            end_elapsed_ms: 30,
            buckets: 1,
            gap_policy: GapPolicy::Automatic,
            cadence: PersistenceCadence::default(),
        })
        .unwrap();
        assert!(matches!(
            window.reduce(0, 30, &AtomicBool::new(true), &mut accumulator),
            Err(ReaderError::Cancelled)
        ));
    }
}
