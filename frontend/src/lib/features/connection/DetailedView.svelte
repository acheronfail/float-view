<script lang="ts">
  import { defaultUnitPreferences } from '$lib/backend/contract';
  import { backendState } from '$lib/backend/state.svelte';
  import {
    formatDuration as duration,
    formatDistanceM,
    formatSpeedKph,
    formatTemperatureC,
  } from '$lib/features/measurements/format';
  import { bmsReadings, batteryPresentation, batteryWarningLabel } from './battery';
  import { beepReasonLabel, stopReasonLabel } from './live-status';
  import BatteryConfigurationDetails from './BatteryConfigurationDetails.svelte';
  import BatterySetupWarning from './BatterySetupWarning.svelte';
  let {
    onconfigure,
    charging = false,
    cycling = false,
    balancing = null,
    nowMs = Date.now(),
  }: {
    onconfigure?: (trigger: HTMLButtonElement) => void;
    charging?: boolean;
    cycling?: boolean;
    balancing?: boolean | null;
    nowMs?: number;
  } = $props();
  import TelemetrySection from './TelemetrySection.svelte';
  import { controllerRouteDescription, firmwareAccessDescription, readingsAreDimmed } from './live';
  import {
    currentTelemetryFields,
    extensionTelemetry,
    realtimeSampleTime,
    slowTelemetryAge,
    telemetryFlag,
    telemetryState,
  } from './telemetry';

  const connection = $derived(backendState.snapshot?.activeConnection);
  const sample = $derived(connection?.latestSample);
  const batteryEstimate = $derived(connection?.batteryEstimate);
  const battery = $derived(
    batteryPresentation(
      batteryEstimate,
      sample?.batteryLevel,
      !!connection?.savedDeviceId && connection?.deviceKind === 'board'
    )
  );
  const batteryRows = $derived.by(() => {
    let estimateDetail: string | undefined;
    if (!battery.needsSetup && batteryEstimate?.method) {
      estimateDetail =
        batteryEstimate.method === 'charge_integrated'
          ? 'Tracks charge using battery current.'
          : 'Uses smoothed voltage readings.';
      if (batteryEstimate.provisional) {
        estimateDetail +=
          ' Provisional. Leave the board idle and off the charger. The estimate needs at least 30 seconds of steady voltage and may take longer to settle.';
      }
    }
    const rows: [string, string, string?][] = [[battery.label, percentage(battery.percent), estimateDetail]];
    const readings = bmsReadings(connection, Math.max(nowMs, Date.now()));
    const warning = batteryWarningLabel(connection?.batteryWarning, readings);
    if (warning) rows.push(['Battery warning', warning]);
    if (readings?.pack)
      rows.push(
        ['BMS pack voltage', measured(readings.pack.volts, 'V', 2)],
        ['Avg cell', measured(readings.pack.average, 'V', 3)]
      );
    if (readings?.highCell)
      rows.push([
        `Cell ${readings.highCell.number} above profile full voltage`,
        measured(readings.highCell.volts, 'V', 3),
      ]);
    if (readings?.charging && readings.current != null)
      rows.push(['BMS charging current', measured(readings.current, 'A', 2)]);
    if (!battery.needsSetup) {
      const reported = sample?.batteryLevel;
      rows.push([
        'Controller-reported battery level',
        percentage(reported == null ? null : Math.round(reported * 100)),
      ]);
    }
    return rows;
  });
  const session = $derived(connection?.activeSession);
  const location = $derived(connection?.latestLocation);
  const units = $derived(backendState.settings?.unitPreferences ?? defaultUnitPreferences);
  const dimmed = $derived(connection ? readingsAreDimmed(connection) : false);
  const routeDescription = $derived(controllerRouteDescription(connection?.controllerConnection ?? null));

  function number(value: number | null | undefined, digits = 1) {
    return value == null ? '—' : value.toFixed(digits);
  }

  function percentage(value: number | null) {
    return value == null ? 'Unavailable' : `${value}%`;
  }

  function measured(value: number | null | undefined, unit: string, digits = 1) {
    return value == null ? 'Unavailable' : `${number(value, digits)} ${unit}`;
  }

  function scalar(value: number | null | undefined, digits = 1) {
    return value == null ? 'Unavailable' : number(value, digits);
  }

  function speed(value: number | null | undefined) {
    return formatSpeedKph(value, units.speed);
  }

  function temperature(value: number | null | undefined) {
    return formatTemperatureC(value, units.temperature);
  }

  function distance(value: number | null | undefined) {
    return formatDistanceM(value, units.distance);
  }

  function coordinate(value: number | null | undefined) {
    return value == null ? 'Unavailable' : value.toFixed(6);
  }
</script>

{#if connection}
  <section
    aria-label="Detailed board telemetry"
    class:opacity-45={dimmed}
    class="detailed-telemetry motion-feedback space-y-4 transition-opacity motion-reduce:transition-none"
  >
    <TelemetrySection
      title="Board state"
      note="The board retains the last reported beep reason after the beep ends."
      items={[
        ['Ride state', telemetryState(sample?.rideState)],
        ['Package state', telemetryState(sample?.packageState)],
        ['Package mode', telemetryState(sample?.packageMode)],
        ['Footpad', telemetryState(sample?.footpadState)],
        ['Wheelslip', telemetryFlag(sample?.wheelslip)],
        ['Darkride', telemetryFlag(sample?.darkride)],
        ['Charging', telemetryFlag(charging)],
        ['Charge cycling', telemetryFlag(cycling)],
        ['Cell balancing', telemetryFlag(balancing)],
        ['Refloat charging', telemetryFlag(sample?.charging)],
        ['Last stop reason', stopReasonLabel(sample?.stopCondition)],
        ['Setpoint adjustment / pushback', telemetryState(sample?.setpointAdjustment)],
        ['Last reported beep reason', beepReasonLabel(sample?.alertReason)],
        ['Fatal error latched', telemetryFlag(sample?.fatalErrorLatched)],
        [
          'Last firmware fault',
          sample?.lastFirmwareFault
            ? `${telemetryState(sample.lastFirmwareFault.reason)} (code ${sample.lastFirmwareFault.code})`
            : 'Unavailable',
        ],
        [
          'Active firmware fault',
          sample ? (sample.firmwareFault ? telemetryState(sample.firmwareFault) : 'None') : 'Unavailable',
        ],
        ['Ride time', duration(sample?.ridingElapsedMs)],
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Motion"
      items={[
        ['Speed', speed(sample?.speedKph)],
        ['ERPM', sample?.erpm == null ? 'Unavailable' : Math.round(sample.erpm).toLocaleString()],
        ['Pitch', measured(sample?.pitchDeg, '°')],
        ['Balance pitch', measured(sample?.balancePitchDeg, '°')],
        ['Roll', measured(sample?.rollDeg, '°')],
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Raw electrical load"
      items={[
        ['Controller pack voltage', measured(sample?.packVoltageV, 'V', 2)],
        ['Duty ratio', scalar(sample?.dutyCycle, 3)],
        ...currentTelemetryFields.map(({ key, label }) => [
          label,
          measured(sample?.[key] as number | null | undefined, 'A'),
        ]),
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Temperatures"
      items={[
        ['Controller', temperature(sample?.controllerTempC)],
        ['Motor', temperature(sample?.motorTempC)],
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Location"
      items={[
        ['GPS accuracy', measured(location?.accuracyM, 'm', 1)],
        ['Latitude', coordinate(location?.latitude)],
        ['Longitude', coordinate(location?.longitude)],
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Rider input"
      items={[
        ['Footpad ADC 1', measured(sample?.footpadAdc1V, 'V', 2)],
        ['Footpad ADC 2', measured(sample?.footpadAdc2V, 'V', 2)],
        ['Remote input', scalar(sample?.remoteInput, 3)],
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Control contributions"
      items={[
        ['Final setpoint', measured(sample?.setpointDeg, '°')],
        ['ATR setpoint', measured(sample?.atrSetpointDeg, '°')],
        ['Brake-tilt setpoint', measured(sample?.brakeTiltSetpointDeg, '°')],
        ['Torque-tilt setpoint', measured(sample?.torqueTiltSetpointDeg, '°')],
        ['Turn-tilt setpoint', measured(sample?.turnTiltSetpointDeg, '°')],
        ['Remote setpoint', measured(sample?.remoteSetpointDeg, '°')],
        ['ATR acceleration difference', measured(sample?.atrAccelerationDifferenceErpmPerSecond, 'ERPM/s', 0)],
        ['ATR speed boost', scalar(sample?.atrSpeedBoost, 3)],
      ] as [string, string][]}
    />
    <BatteryConfigurationDetails {connection} />
    <TelemetrySection title="Battery charge" items={batteryRows}>
      {#snippet accessory()}
        {#if battery.needsSetup && onconfigure}<BatterySetupWarning {onconfigure} />{/if}
      {/snippet}
    </TelemetrySection>
    <TelemetrySection
      title="Accumulated and charging"
      items={[
        ['Ride distance', distance(sample?.distanceM)],
        ['Odometer', distance(sample?.odometerM)],
        ['Amp-hours drawn', measured(sample?.ampHoursDrawnAh, 'Ah', 2)],
        ['Amp-hours charged', measured(sample?.ampHoursChargedAh, 'Ah', 2)],
        ['Watt-hours drawn', measured(sample?.wattHoursDrawnWh, 'Wh', 1)],
        ['Watt-hours charged', measured(sample?.wattHoursChargedWh, 'Wh', 1)],
        ['Refloat charging current', measured(sample?.chargingCurrentA, 'A')],
        ['Refloat charging voltage', measured(sample?.chargingVoltageV, 'V', 2)],
      ] as [string, string][]}
    />
    <TelemetrySection
      title="Source availability"
      items={[
        ['Realtime sample', realtimeSampleTime(sample?.observedAt)],
        ['Slow sample', slowTelemetryAge(sample?.slowObservedAt, Math.max(nowMs, Date.now()))],
        ['Negotiated extensions', sample ? Object.keys(sample.extensions).length.toString() : 'Unavailable'],
        ...extensionTelemetry(sample),
      ] as [string, string][]}
    />
    {#if connection.trackingMode === 'saved'}
      <TelemetrySection
        title="Active session"
        items={[
          ['Samples', session?.sampleCount.toLocaleString() ?? '—'],
          ['Ride time', duration(session?.ridingElapsedMs)],
          ['Total time', duration(session?.totalElapsedMs)],
          ['Distance', distance(session?.distanceM)],
          ['Max speed', session?.maxSpeedMps == null ? '—' : speed(session.maxSpeedMps * 3.6)],
          ['Max duty', session?.maxDutyCycle == null ? '—' : `${number(session.maxDutyCycle * 100)}%`],
        ] as [string, string][]}
      />
    {/if}
    <TelemetrySection
      title={connection.controllerConnection?.kind === 'can' ? 'Motor controller firmware' : 'Firmware'}
      items={[
        ['Connection', routeDescription],
        ['Hardware', connection.firmware?.hardwareName ?? '—'],
        ['VESC', connection.firmware?.vescVersion ?? '—'],
        [
          'Package',
          connection.firmware ? `${connection.firmware.packageName} ${connection.firmware.packageVersion}` : '—',
        ],
        ['Access', firmwareAccessDescription(connection.firmware)],
      ] as [string, string][]}
    />
    {#if connection.controllerConnection?.kind === 'can' && connection.transportFirmware}
      <TelemetrySection
        title="Bluetooth gateway"
        items={[
          ['Hardware', connection.transportFirmware.hardwareName ?? '—'],
          ['Firmware name', connection.transportFirmware.firmwareName ?? '—'],
          ['VESC', connection.transportFirmware.vescVersion],
          [
            'Release',
            connection.transportFirmware.testVersion === 0
              ? 'Stable'
              : `Test version ${connection.transportFirmware.testVersion}`,
          ],
        ] as [string, string][]}
      />
    {/if}
  </section>
{:else}
  <p class="text-muted">Recovering active connection…</p>
{/if}
