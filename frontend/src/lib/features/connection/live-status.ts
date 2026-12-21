import type { ActiveConnection, AlertReason, BatteryWarning, LiveSample, StopCondition } from '$lib/backend/contract';
import type { ChargeActivity } from './charge-activity.svelte';
import { batteryWarningLabel, type BmsReadings } from './battery';
import { telemetryState } from './telemetry';

export function stopReasonLabel(reason: StopCondition | null | undefined): string {
  const labels: Record<StopCondition, string> = {
    none: 'None',
    pitch: 'Pitch limit',
    roll: 'Roll limit',
    switchHalf: 'One footpad',
    switchFull: 'Both footpads',
    reverseStop: 'Reverse stop',
    quickStop: 'Quick stop',
    imuTimeout: 'IMU timeout',
    unknown: 'Unknown',
  };
  return reason == null ? 'Unavailable' : labels[reason];
}

export function beepReasonLabel(reason: AlertReason | null | undefined): string {
  return reason === 'sensors' ? 'Footpad contact lost' : telemetryState(reason);
}

type StatusSample = Pick<
  LiveSample,
  | 'packageState'
  | 'stopCondition'
  | 'setpointAdjustment'
  | 'wheelslip'
  | 'charging'
  | 'firmwareFault'
  | 'imuTimeoutActive'
  | 'imuTimeoutHistory'
  | 'fatalErrorLatched'
  | 'lastFirmwareFault'
>;

export function liveStatus(
  state: ActiveConnection['state'] | undefined,
  sample: StatusSample | null | undefined,
  activity: ChargeActivity = sample?.charging ? 'Charging' : null,
  warning?: BatteryWarning | null,
  bms?: BmsReadings
): { display: string; safetyStateActive: boolean } {
  if (state !== 'ready') {
    return { display: state?.replaceAll('_', ' ') ?? 'Connecting', safetyStateActive: false };
  }

  // The firmware retains beep reasons after the beep ends. They cannot establish an active warning.
  const fault = firmwareFaultWarning(sample);
  if (sample?.imuTimeoutActive)
    return { display: fault ? `${fault.title} · IMU timeout` : 'IMU timeout', safetyStateActive: true };
  if (fault) return { display: fault.title, safetyStateActive: true };
  if (sample?.packageState === 'running') {
    const conditions: string[] = [];
    if (sample.wheelslip) conditions.push('Wheelslip');
    const adjustment = sample.setpointAdjustment;
    if (adjustment && adjustment !== 'none' && adjustment !== 'centering') {
      conditions.push(adjustment === 'reverseStop' ? 'Reverse stop' : `Pushback · ${telemetryState(adjustment)}`);
    }
    return { display: ['Riding', ...conditions].join(' · '), safetyStateActive: conditions.length > 0 };
  }

  const warningLabel = batteryWarningLabel(warning, bms);
  if ((activity || bms?.highCell || bms?.overcurrent) && warningLabel)
    return { display: warningLabel, safetyStateActive: true };
  if (activity) return { display: activity, safetyStateActive: false };
  if (!sample) return { display: 'Connected', safetyStateActive: false };

  // Stop reasons and setpoint adjustments can remain populated while disengaged.
  if (sample.packageState === 'ready') {
    const reason = sample.stopCondition;
    return {
      display: reason && reason !== 'none' ? `Stopped · ${stopReasonLabel(reason)}` : 'Ready',
      safetyStateActive: false,
    };
  }
  return {
    display:
      sample.packageState === 'disabled'
        ? 'Balancing disabled'
        : sample.packageState === 'startup'
          ? 'Starting up'
          : 'Connected',
    safetyStateActive: false,
  };
}

/** A retained beep reason alone cannot establish an active or latched warning. */
export function firmwareFaultWarning(
  sample: Pick<LiveSample, 'firmwareFault' | 'fatalErrorLatched' | 'lastFirmwareFault'> | null | undefined
): { title: string; description: string } | null {
  if (!sample?.firmwareFault && sample?.fatalErrorLatched !== true) return null;
  const reason = sample.firmwareFault ?? sample.lastFirmwareFault?.reason;
  const code = sample.lastFirmwareFault?.code;
  const label = reason
    ? telemetryState(reason) + (reason === 'unknown' && code != null ? ` (code ${code})` : '')
    : 'Reason unavailable';
  return {
    title: `Firmware fault · ${label}`,
    description: sample.firmwareFault
      ? 'Step off the board. This controller fault is still active.'
      : reason
        ? 'The fault has ended, but Refloat has kept the error latched.'
        : 'Refloat has not provided the cause. Step off the board and check the fault log in VESC Tool before riding again.',
  };
}

/** Retained occurrences keep history discoverable after the warning clears. */
export function hasFaultHistory(
  sample:
    | Pick<
        LiveSample,
        | 'firmwareFault'
        | 'lastFirmwareFault'
        | 'fatalErrorLatched'
        | 'faultHistory'
        | 'imuTimeoutActive'
        | 'imuTimeoutHistory'
      >
    | null
    | undefined
): boolean {
  return (
    sample?.imuTimeoutActive === true ||
    firmwareFaultWarning(sample) !== null ||
    (sample?.faultHistory?.length ?? 0) > 0 ||
    (sample?.imuTimeoutHistory?.length ?? 0) > 0
  );
}
