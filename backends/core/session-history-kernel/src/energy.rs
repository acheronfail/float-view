//! Energy is cumulative from the first complete counter sample. Reduce the
//! derived values together, never subtract two independently reduced curves.
use super::*;

pub const DRAWN: &str = "wattHoursDrawnWh";
pub const RECOVERED: &str = "wattHoursChargedWh";
pub const NET: &str = "netEnergyWh";

#[derive(Default)]
pub struct EnergyCounters {
    previous: Option<[f64; 2]>,
    totals: [f64; 2],
}

#[derive(Clone, Copy)]
pub struct EnergyPoint {
    pub elapsed_ms: u64,
    sequence: u64,
    phase: RidePhase,
    totals: [Option<f64>; 2],
    reset: [bool; 2],
}

impl EnergyCounters {
    pub fn totals(&self) -> Option<[f64; 2]> {
        self.previous.map(|_| self.totals)
    }

    // For a session with only one counter the second input is a constant zero.
    pub fn observe(
        &mut self,
        elapsed_ms: u64,
        sequence: u64,
        phase: RidePhase,
        raw: [Option<f64>; 2],
    ) -> EnergyPoint {
        let raw = raw.map(|v| v.filter(|v| v.is_finite() && *v >= 0.0));
        if let (None, [Some(a), Some(b)]) = (self.previous, raw) {
            self.previous = Some([a, b]);
        }
        let mut point = EnergyPoint {
            elapsed_ms,
            sequence,
            phase,
            totals: [None; 2],
            reset: [false; 2],
        };
        if let Some(last) = &mut self.previous {
            for (i, value) in raw.into_iter().enumerate() {
                if let Some(value) = value {
                    let delta = value - last[i];
                    point.reset[i] = delta < 0.0;
                    self.totals[i] += delta.max(0.0);
                    last[i] = value;
                    point.totals[i] = Some(self.totals[i]);
                }
            }
        }
        point
    }
}

pub struct EnergySeries {
    windows: Vec<SeriesAccumulator>,
    index: usize,
    last_reset: Option<(usize, usize)>,
    resets: Vec<[u64; 2]>,
}

pub struct EnergyResult {
    pub columns: Vec<SeriesColumn>,
    pub resets: Vec<[u64; 2]>,
}

impl EnergySeries {
    pub fn new(
        fields: &[String],
        intervals: &[[u64; 3]],
        gap_policy: GapPolicy,
        cadence: PersistenceCadence,
    ) -> Result<Self, HistoryError> {
        let mut fields = fields.to_vec();
        match fields.as_slice() {
            [a] if a == DRAWN || a == RECOVERED => (),
            [a, b] if a == DRAWN && b == RECOVERED => fields.push(NET.into()),
            _ => return Err(HistoryError::InvalidFields),
        }
        if intervals.is_empty() || intervals.len() > 128 {
            return Err(HistoryError::InvalidRange);
        }
        let mut windows = Vec::with_capacity(intervals.len());
        let mut remaining = MAX_BUCKETS as u64;
        let mut last = None;
        for &[start, end, count] in intervals {
            if last.is_some_and(|previous| start <= previous) {
                return Err(HistoryError::InvalidRange);
            }
            remaining = remaining
                .checked_sub(count)
                .ok_or(HistoryError::InvalidBuckets)?;
            windows.push(SeriesAccumulator::new(SeriesConfig {
                fields: fields.clone(),
                start_elapsed_ms: start,
                end_elapsed_ms: end,
                buckets: count as usize,
                gap_policy,
                cadence,
            })?);
            last = Some(end);
        }
        Ok(Self {
            windows,
            index: 0,
            resets: vec![],
            last_reset: None,
        })
    }

    pub fn append(&mut self, point: EnergyPoint) -> Result<(), HistoryError> {
        while let Some(window) = self.windows.get_mut(self.index) {
            if point.elapsed_ms < window.start_elapsed_ms {
                return Ok(());
            }
            if point.elapsed_ms > window.end_elapsed_ms {
                self.index += 1;
                continue;
            }
            let [a, b] = point.totals;
            let values = [a, b, a.zip(b).map(|(a, b)| a - b)];
            if point.reset.contains(&true) {
                for (i, generation) in window.generations[..window.fields.len()]
                    .iter_mut()
                    .enumerate()
                {
                    if i == 2 || point.reset[i] {
                        *generation = generation
                            .checked_add(1)
                            .ok_or(HistoryError::GenerationExhausted)?;
                    }
                }
                let bucket = window.bucket(point.elapsed_ms);
                if self.last_reset != Some((self.index, bucket)) {
                    self.resets.push([point.elapsed_ms, point.sequence]);
                    self.last_reset = Some((self.index, bucket));
                }
            }
            return window.append(SeriesObservation {
                elapsed_ms: point.elapsed_ms,
                sequence: point.sequence,
                ride_phase: point.phase,
                values: &values[..window.fields.len()],
            });
        }
        Ok(())
    }

    pub fn finish(self) -> Result<EnergyResult, HistoryError> {
        let mut windows = self.windows.into_iter();
        let mut columns = windows.next().ok_or(HistoryError::InvalidRange)?.finish()?;
        for window in windows {
            for (target, source) in columns.iter_mut().zip(window.finish()?) {
                let offset = target.generations.last().copied().unwrap_or(0) + 1;
                target.elapsed_ms.extend(source.elapsed_ms);
                target.sequences.extend(source.sequences);
                target.values.extend(source.values);
                target
                    .generations
                    .extend(source.generations.into_iter().map(|g| g + offset));
            }
        }
        Ok(EnergyResult {
            columns,
            resets: self.resets,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn series(intervals: &[[u64; 3]]) -> Result<EnergySeries, HistoryError> {
        EnergySeries::new(
            &[DRAWN.into(), RECOVERED.into()],
            intervals,
            GapPolicy::Automatic,
            PersistenceCadence::default(),
        )
    }

    #[test]
    fn common_baseline_independent_resets_and_gaps() {
        let mut counters = EnergyCounters::default();
        let mut series = series(&[[0, 10000, 20]]).unwrap();
        for (t, drawn, recovered) in [
            (0, 900., None),
            (1000, 20., Some(8.)),
            (2000, 23., Some(10.)),
            (3000, 24., None),
            (4000, 25., Some(-1.)),
            (5000, 26., Some(2.)),
            (6000, 27., Some(12.)),
            (10000, 28., Some(12.)),
        ] {
            series
                .append(counters.observe(t, t / 1000, RidePhase::Other, [Some(drawn), recovered]))
                .unwrap();
        }
        let result = series.finish().unwrap();
        assert_eq!(result.resets, [[5000, 5]]);
        let drawn = &result.columns[0];
        assert_eq!(drawn.values, [0., 3., 4., 5., 6., 7., 8.]);
        assert_eq!(drawn.generations[0], drawn.generations[5]);
        assert_ne!(drawn.generations[5], drawn.generations[6]);
        let net = &result.columns[2];
        assert_eq!(net.values, [0., 1., 4., -5., -4.]);
        assert_ne!(net.generations[1], net.generations[2]);
        assert_eq!(net.generations[2], net.generations[3]);
        assert_ne!(net.generations[3], net.generations[4]);
    }

    #[test]
    fn reduce_net_extrema_before_downsampling_and_bound_reset_markers() {
        let mut counters = EnergyCounters::default();
        let mut series = series(&[[0, 6, 1]]).unwrap();
        for (i, (drawn, recovered)) in [
            (100., 20.),
            (110., 20.),
            (111., 40.),
            (120., 40.),
            (10., 4.),
            (2., 1.),
            (4., 2.),
        ]
        .into_iter()
        .enumerate()
        {
            series
                .append(counters.observe(
                    i as u64,
                    i as u64,
                    RidePhase::Other,
                    [Some(drawn), Some(recovered)],
                ))
                .unwrap();
        }
        let result = series.finish().unwrap();
        assert_eq!(result.resets, [[4, 4]]);
        assert_eq!(result.columns[2].values, [0., 10., -9., 1.]);
        assert_ne!(
            result.columns[2].generations[2],
            result.columns[2].generations[3]
        );
    }

    #[test]
    fn reject_overlapping_windows_and_excess_work() {
        assert!(series(&[]).is_err());
        assert!(series(&[[0, 10, 2], [10, 20, 3]]).is_err());
        assert!(series(&[[0, 10, 1024], [11, 20, 1]]).is_err());
        assert!(series(&[[0, 10, 0]]).is_err());
    }
}
