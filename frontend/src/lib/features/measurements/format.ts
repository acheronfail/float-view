import type { UnitPreference, UnitPreferences } from '$lib/backend/contract';

export const milesPerKilometre = 0.621371192237334;
export const metresPerFoot = 0.3048;

const imperialMeasurements = {
  'km/h': { kind: 'speed', unit: 'mph', convert: (value: number) => value * milesPerKilometre },
  km: { kind: 'distance', unit: 'mi', convert: (value: number) => value * milesPerKilometre },
  m: { kind: 'elevation', unit: 'ft', convert: (value: number) => value / metresPerFoot },
  '°C': { kind: 'temperature', unit: '°F', convert: (value: number) => temperatureInUnits(value, 'imperial') },
} as const;

function imperialMeasurement(unit: string, units: UnitPreferences) {
  if (!Object.hasOwn(imperialMeasurements, unit)) return undefined;
  const measurement = imperialMeasurements[unit as keyof typeof imperialMeasurements];
  return units[measurement.kind] === 'imperial' ? measurement : undefined;
}

export function displayUnit(unit: string, units: UnitPreferences): string {
  return imperialMeasurement(unit, units)?.unit ?? unit;
}

export function displayMeasurement(value: number, unit: string, units: UnitPreferences): number {
  const measurement = imperialMeasurement(unit, units);
  return measurement ? measurement.convert(value) : value;
}

export function temperatureInUnits(value: number, units: UnitPreference): number {
  return units === 'metric' ? value : value * 1.8 + 32;
}

export function formatSpeedKph(value: number | null | undefined, units: UnitPreference): string {
  if (value == null) return '—';
  return `${(value * (units === 'metric' ? 1 : milesPerKilometre)).toFixed(1)} ${units === 'metric' ? 'km/h' : 'mph'}`;
}

export function formatDistanceM(value: number | null | undefined, units: UnitPreference): string {
  if (value == null) return '—';
  return units === 'metric' ? `${(value / 1000).toFixed(2)} km` : `${(value / 1609.344).toFixed(2)} mi`;
}

export function formatTemperatureC(value: number | null | undefined, units: UnitPreference): string {
  if (value == null) return '—';
  return units === 'metric' ? `${value.toFixed(1)} °C` : `${temperatureInUnits(value, units).toFixed(1)} °F`;
}

export function formatDuration(value: number | null | undefined) {
  if (value == null) return '—';
  const seconds = Math.floor(value / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
