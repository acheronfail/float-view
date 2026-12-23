//! Connection- and client-scoped joystick gestures. The board owns UART input.
use crate::{
    BackendService,
    operations::{Failure, RemoteTiltInput},
};
use float_view_application_runtime::coordinator::{Generation, RemoteTiltAvailability};

const UPDATE_INTERVAL_MS: u64 = 50;
const EXPIRY_MS: u64 = 250;

#[derive(Default)]
pub(crate) struct State {
    gesture: Option<Gesture>,
    neutral: Option<(Generation, u64)>,
}

struct Gesture {
    id: String,
    owner: u64,
    generation: Generation,
    updated_at: u64,
    sent_at: Option<u64>,
    sent_nonzero: bool,
}

impl BackendService {
    pub(crate) fn remote_tilt_input(
        &mut self,
        owner: u64,
        id: String,
        phase: RemoteTiltInput,
    ) -> Result<(), Failure> {
        let now = self.policy.exchange.now;
        let runtime = self.runtime.snapshot().application;
        let generation = runtime.generation;
        if self
            .policy
            .remote_tilt
            .gesture
            .as_ref()
            .is_some_and(|held| {
                held.generation != generation || now.saturating_sub(held.updated_at) > EXPIRY_MS
            })
        {
            self.cancel_remote_tilt()?;
        }

        let matches_gesture = self
            .policy
            .remote_tilt
            .gesture
            .as_ref()
            .is_some_and(|held| {
                held.owner == owner && held.id == id && held.generation == generation
            });
        let input = match phase {
            RemoteTiltInput::Begin { input } | RemoteTiltInput::Update { input } => input,
            RemoteTiltInput::End => {
                if matches_gesture {
                    return self.cancel_remote_tilt();
                }
                return match self.runtime.remote_tilt_availability(now) {
                    Some(
                        RemoteTiltAvailability::Ready
                        | RemoteTiltAvailability::NotBalancing
                        | RemoteTiltAvailability::WaitingForTelemetry,
                    ) => Ok(()),
                    _ => Err(Failure::InvalidState),
                };
            }
        };
        if !(-100..=100).contains(&input) {
            return Err(Failure::InvalidRequest);
        }
        let availability = self.runtime.remote_tilt_availability(now);
        let paused_update = availability == Some(RemoteTiltAvailability::WaitingForTelemetry)
            && matches!(phase, RemoteTiltInput::Update { .. })
            && matches_gesture;
        if !self.policy.foreground
            || (availability != Some(RemoteTiltAvailability::Ready) && !paused_update)
        {
            if matches_gesture {
                self.cancel_remote_tilt()?;
            }
            return Err(Failure::InvalidState);
        }

        match phase {
            RemoteTiltInput::Begin { .. }
                if self.policy.remote_tilt.gesture.is_none()
                    && self.policy.remote_tilt.neutral.is_none() =>
            {
                self.policy.remote_tilt.gesture = Some(Gesture {
                    id,
                    owner,
                    generation,
                    updated_at: now,
                    sent_at: None,
                    sent_nonzero: false,
                });
            }
            RemoteTiltInput::Update { .. } if matches_gesture => {}
            _ => return Err(Failure::InvalidState),
        }

        let gesture = self
            .policy
            .remote_tilt
            .gesture
            .as_mut()
            .ok_or(Failure::InvalidState)?;
        gesture.updated_at = now;
        if input == 0 {
            if gesture.sent_nonzero {
                gesture.sent_nonzero = false;
                self.policy.remote_tilt.neutral = Some((generation, now));
                self.emit_ble_write()?;
            }
            return Ok(());
        }
        if paused_update
            || self.policy.remote_tilt.neutral.is_some()
            || !runtime.scheduler.in_flight.is_empty()
            || runtime.scheduler.queued_count != 0
            || gesture
                .sent_at
                .is_some_and(|at| now.saturating_sub(at) < UPDATE_INTERVAL_MS)
        {
            return Ok(());
        }
        let frame = self
            .runtime
            .remote_tilt_frame(input, now)
            .ok_or(Failure::InvalidState)?;
        if self.policy.ble.admit_remote_tilt(&frame) {
            gesture.sent_at = Some(now);
            gesture.sent_nonzero = true;
            self.emit_ble_write()?;
        }
        Ok(())
    }

    pub(crate) fn disconnect_remote_tilt_client(&mut self, owner: u64) {
        if self
            .policy
            .remote_tilt
            .gesture
            .as_ref()
            .is_some_and(|held| held.owner == owner)
        {
            let _ = self.cancel_remote_tilt();
        }
    }

    pub(crate) fn reconcile_remote_tilt(&mut self) -> Result<(), Failure> {
        if self.policy.remote_tilt.gesture.is_some()
            && !matches!(
                self.runtime
                    .remote_tilt_availability(self.policy.exchange.now),
                Some(RemoteTiltAvailability::Ready | RemoteTiltAvailability::WaitingForTelemetry)
            )
        {
            self.cancel_remote_tilt()?;
        }
        Ok(())
    }

    pub(crate) fn cancel_remote_tilt(&mut self) -> Result<(), Failure> {
        if let Some(held) = self.policy.remote_tilt.gesture.take()
            && held.sent_nonzero
        {
            self.policy.remote_tilt.neutral = Some((held.generation, self.policy.exchange.now));
            self.emit_ble_write()?;
        }
        Ok(())
    }

    // Called before the writer hands off a frame. A queued frame, including a
    // partial telemetry write, always finishes before the neutral slot.
    pub(crate) fn offer_remote_tilt_neutral(&mut self) {
        let Some((generation, requested)) = self.policy.remote_tilt.neutral else {
            return;
        };
        let now = self.policy.exchange.now;
        if self.runtime.snapshot().application.generation != generation
            || now.saturating_sub(requested) > EXPIRY_MS
        {
            self.policy.remote_tilt.neutral = None;
            return;
        }
        if let Some(frame) = self.runtime.remote_tilt_frame(0, now)
            && self.policy.ble.admit_remote_tilt(&frame)
        {
            self.policy.remote_tilt.neutral = None;
        }
    }
}
