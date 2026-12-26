import { driveLoad } from './gauge';
import { freshBmsSnapshot } from './bms';
import { footpadPresentation } from './footpads';
import { displayMeasurement, displayUnit } from '$lib/features/measurements/format';
import {
  dashboardCatalog,
  compactActions,
  type CompactAction,
  defaultUnitPreferences,
  type BmsState,
  type LiveLocation,
  type LiveSample,
  type LiveWidgetField,
  type UnitPreferences,
} from '$lib/backend/contract';

export type LocationElevation = Pick<LiveLocation, 'altitudeM' | 'observedAt'>;
const maxElevationAgeMs = 10_000;

const actionLabels = Object.fromEntries(
  compactActions.map((key) => {
    const action = dashboardCatalog.actions[key];
    return [key, { name: action.name, label: 'label' in action ? action.label : action.name, unit: '', digits: 0 }];
  })
) as Record<CompactAction, { name: string; label: string; unit: string; digits: number }>;
export const liveValueCatalog = { ...dashboardCatalog.slots, ...actionLabels, ...dashboardCatalog.readings };

export function liveValue(
  field: LiveWidgetField,
  sample: LiveSample | null | undefined,
  units: UnitPreferences,
  estimatedLevel?: number | null,

  bms?: BmsState | null,
  nowMs: number = Date.now(),
  location?: LocationElevation | null
) {
  const load = field === 'driveLoad' ? driveLoad(sample) : null;
  const snapshot = freshBmsSnapshot(bms, nowMs);
  const cells = snapshot?.cellVoltagesV.filter(Number.isFinite) ?? [];
  const hottest = field === 'highestTempC' ? highestTemperature(sample, bms, nowMs) : null;
  const netValues = {
    ampHoursNetAh: netCounter(sample?.ampHoursDrawnAh, sample?.ampHoursChargedAh),
    wattHoursNetWh: netCounter(sample?.wattHoursDrawnWh, sample?.wattHoursChargedWh),
  };
  const bmsValues = {
    bmsStateOfCharge: snapshot?.stateOfCharge == null ? null : snapshot.stateOfCharge * 100,
    bmsStateOfHealth: snapshot?.stateOfHealth == null ? null : snapshot.stateOfHealth * 100,
    bmsTotalVoltageV: snapshot?.totalVoltageV,
    bmsInputCurrentA: snapshot?.inputCurrentA,
    bmsChargeVoltageV: snapshot?.chargeVoltageV,
    bmsMinCellVoltageV: cells.length ? Math.min(...cells) : null,
    bmsMaxCellVoltageV: cells.length ? Math.max(...cells) : null,
    bmsCellVoltageSpreadV: cells.length ? Math.max(...cells) - Math.min(...cells) : null,
    bmsHighestCellTempC: snapshot?.highestCellTemperatureC,
    bmsIcTempC: snapshot?.icTemperatureC,
    bmsHumidityPercent: snapshot?.humidityPercent,
  };
  const definition = {
    ...liveValueCatalog[field],
    // Explicit controller channels keep their raw values alongside the BMS summary.
    ...(snapshot && field === 'batteryCurrentA' ? { label: 'VESC batt' } : {}),
    ...(snapshot && field === 'packVoltageV' ? { label: 'VESC pack' } : {}),
    ...(hottest ? { label: hottest.label } : {}),
    ...(load ? { label: { duty: 'Duty', motor: 'Motor', battery: 'Battery' }[load.source] } : {}),
  };
  let value =
    field === 'altitudeM'
      ? currentAltitude(location, nowMs)
      : field in netValues
        ? netValues[field as keyof typeof netValues]
        : field === 'elapsedMs'
          ? sample?.ridingElapsedMs
          : field === 'highestTempC'
            ? hottest?.value
            : field in bmsValues
              ? bmsValues[field as keyof typeof bmsValues]
              : field === 'driveLoad'
                ? load?.percentage
                : field === 'powerW'
                  ? sample?.packVoltageV == null || sample.batteryCurrentA == null
                    ? null
                    : sample.packVoltageV * sample.batteryCurrentA
                  : field === 'estimatedBatteryLevel'
                    ? estimatedLevel
                    : !Object.hasOwn(dashboardCatalog.readings, field)
                      ? null
                      : (sample?.[field as keyof LiveSample] as number | null | undefined);
  const unit = displayUnit(definition.unit, units);
  if (value == null || !Number.isFinite(value)) return { ...definition, value: null, unit };
  if (field === 'batteryLevel' || field === 'estimatedBatteryLevel' || field === 'dutyCycle') value *= 100;
  if (definition.unit === 'km') value /= 1000;
  if (definition.unit === 'km/h') value = Math.abs(value);
  return { ...definition, value: displayMeasurement(value, definition.unit, units), unit };
}

function currentAltitude(location: LocationElevation | null | undefined, nowMs: number) {
  if (location?.altitudeM == null) return null;
  const age = nowMs - Date.parse(location.observedAt);
  // A fix can arrive between the dashboard's one-second clock ticks.
  return age >= -1_000 && age <= maxElevationAgeMs ? location.altitudeM : null;
}

function netCounter(drawn: number | null | undefined, charged: number | null | undefined) {
  return drawn == null || charged == null || !Number.isFinite(drawn) || !Number.isFinite(charged)
    ? null
    : drawn - charged;
}

export function liveValueText(field: LiveWidgetField, value: number | null, digits: number) {
  if (value == null) return '—';
  if (field === 'elapsedMs') {
    const seconds = Math.floor(value / 1000);
    return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }
  const text = value.toFixed(digits);
  // Avoid negative zero during interpolation.
  return field === 'powerW' && Number(text) > 0 ? `+${text}` : Number(text) === 0 ? (0).toFixed(digits) : text;
}

export function liveValueColor(
  field: LiveWidgetField,
  value: number | null,
  sample?: LiveSample | null,
  units: UnitPreferences = defaultUnitPreferences
) {
  if (value == null) return 'text-foreground';
  if (field === 'driveLoad') {
    const load = driveLoad(sample);
    return load
      ? { duty: 'text-duty', motor: 'text-motor', battery: 'text-battery-current' }[load.source]
      : 'text-muted';
  }
  if (field === 'powerW')
    return Math.round(value) > 0 ? 'text-power-draw' : Math.round(value) < 0 ? 'text-success' : 'text-foreground';
  if (field === 'footpadAdc1V' || field === 'footpadAdc2V')
    return footpadPresentation(sample, field === 'footpadAdc1V' ? 'left' : 'right').text;
  if (field === 'dutyCycle') return 'text-duty';
  if (field === 'speedKph' || field === 'erpm') return 'text-accent';
  if (field === 'batteryLevel' || field === 'estimatedBatteryLevel' || field === 'bmsStateOfCharge')
    return Math.round(value) <= 20 ? 'text-danger' : Math.round(value) < 50 ? 'text-warning' : 'text-success';
  if (liveValueCatalog[field].unit === '°C') {
    const celsius = units.temperature === 'imperial' ? (value - 32) / 1.8 : value;
    return celsius >= 60 ? 'text-danger' : celsius > 30 ? 'text-warning' : 'text-success';
  }
  if (
    [
      'motorCurrentA',
      'directionalMotorCurrentA',
      'filteredMotorCurrentA',
      'requestedBalanceCurrentA',
      'boosterCurrentA',
    ].includes(field)
  )
    return 'text-motor';
  if (field === 'batteryCurrentA' || field === 'bmsInputCurrentA')
    return value > 0 ? 'text-power-draw' : value < 0 ? 'text-success' : 'text-foreground';
  if (field === 'ampHoursNetAh' || field === 'wattHoursNetWh') {
    const rounded = Number(value.toFixed(liveValueCatalog[field].digits));
    return rounded > 0 ? 'text-power-draw' : rounded < 0 ? 'text-success' : 'text-foreground';
  }
  if (field === 'ampHoursDrawnAh' || field === 'wattHoursDrawnWh') return 'text-power-draw';
  if (field === 'ampHoursChargedAh' || field === 'wattHoursChargedWh' || field === 'chargingCurrentA')
    return 'text-success';
  return 'text-foreground';
}

export function liveValueStatus(field: LiveWidgetField, sample: LiveSample | null | undefined) {
  if ((field === 'footpadAdc1V' || field === 'footpadAdc2V') && sample?.[field] != null)
    return footpadPresentation(sample, field === 'footpadAdc1V' ? 'left' : 'right').label;
  return '';
}

function highestTemperature(sample: LiveSample | null | undefined, bms: BmsState | null | undefined, nowMs: number) {
  const snapshot = freshBmsSnapshot(bms, nowMs);
  const candidates = [
    { label: 'ESC temp', value: sample?.controllerTempC },
    { label: 'Motor temp', value: sample?.motorTempC },
    { label: 'Battery temp', value: snapshot?.highestCellTemperatureC },
    { label: 'BMS temp', value: snapshot?.highestCircuitryTemperatureC },
    { label: 'Humidity temp', value: snapshot?.humiditySensorTemperatureC },
  ].filter(
    (reading): reading is { label: string; value: number } => reading.value != null && Number.isFinite(reading.value)
  );
  // Stable sensor order resolves ties, and also handles readings below freezing.
  return candidates.reduce<{ label: string; value: number } | null>(
    (highest, reading) => (!highest || reading.value > highest.value ? reading : highest),
    null
  );
}
