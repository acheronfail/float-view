import { MAX_BMS_CELLS } from '$lib/backend/contract';

export type KnownSessionFieldName = keyof typeof sessionFieldMetadata;

export type SessionAxisPolicy =
  | { readonly kind: 'auto' }
  | { readonly kind: 'fixed'; readonly min: number; readonly max: number };

export type SessionFieldValueFormat = 'number' | 'percent';

export interface SessionChartGroupDefinition {
  readonly title: string;
}

export interface SessionFieldChartMetadata {
  readonly group?: keyof typeof sessionChartGroupMetadata | `bmsCells${number}`;
  readonly color?: string;
  readonly axis?: SessionAxisPolicy;
  readonly format?: SessionFieldValueFormat;
  readonly precision?: number;
}

export interface SessionFieldDefinition {
  readonly displayName: string;
  readonly unit: string;
  readonly chartable?: boolean;
  readonly chart?: SessionFieldChartMetadata;
}

export interface SessionChartField {
  readonly name: string;
  readonly displayName: string;
  readonly unit: string | null;
  readonly group: string;
  readonly color: string;
  readonly axis: SessionAxisPolicy;
  readonly format: SessionFieldValueFormat;
  readonly precision: number;
}

export const sessionChartGroupMetadata = {
  load: { title: 'Load' },
  temperature: { title: 'Temperature' },
  current: { title: 'Current' },
  torqueControl: { title: 'Torque control' },
  fieldWeakening: { title: 'Field weakening' },
  imu: { title: 'IMU' },
  footpads: { title: 'Footpads' },
  voltage: { title: 'Voltage' },
  setpoints: { title: 'Setpoints' },
  energy: { title: 'Energy' },
  bmsVoltage: { title: 'BMS voltage' },
  bmsCurrent: { title: 'BMS current' },
  bmsCellRange: { title: 'BMS cell voltage range' },
  bmsState: { title: 'BMS charge and health' },
  bmsStatus: { title: 'BMS charging status' },
} satisfies Record<string, SessionChartGroupDefinition>;

export interface SessionChartGroup {
  readonly id: string;
  readonly title: string;
  readonly unit: string | null;
  readonly fields: readonly SessionChartField[];
  readonly axis: SessionAxisPolicy;
  readonly format: SessionFieldValueFormat;
  readonly precision: number;
}

/**
 * Note order of this defines the order of the charts in the session view!
 * Order of fields in the same group determines their order rendered on the chart.
 */
export const sessionFieldMetadata = {
  // Refloat's onboard diagnostic buffer status is independent of session recording.
  'refloat.data_recording': {
    displayName: 'Refloat diagnostic recording',
    unit: '',
    chartable: false,
  },
  batteryLevel: {
    displayName: 'Controller-reported battery level',
    unit: '%',
    chartable: false,
  },
  estimatedBatteryLevel: {
    displayName: 'Estimated battery level',
    unit: '%',
    chart: {
      axis: { kind: 'fixed', min: 0, max: 1 },
      color: 'var(--app-success)',
      format: 'percent',
      precision: 0,
    },
  },
  packVoltageV: {
    displayName: 'Pack voltage',
    unit: 'V',
    chart: {
      group: 'voltage',
      color: 'var(--app-accent)',
      precision: 2,
    },
  },
  motorCurrentA: {
    displayName: 'Motor current (draw/regen)',
    unit: 'A',
    chart: {
      group: 'current',
      color: 'var(--app-warning)',
      precision: 2,
    },
  },
  batteryCurrentA: {
    displayName: 'Battery current',
    unit: 'A',
    chart: {
      group: 'current',
      color: 'var(--app-danger)',
      precision: 2,
    },
  },
  dutyCycle: {
    displayName: 'Duty cycle',
    unit: '%',
    chart: {
      group: 'load',
      axis: { kind: 'fixed', min: 0, max: 1 },
      color: 'var(--app-duty)',
      format: 'percent',
      precision: 0,
    },
  },
  motorLoad: {
    displayName: 'Motor load',
    unit: '%',
    chart: {
      group: 'load',
      axis: { kind: 'fixed', min: 0, max: 1 },
      color: 'var(--app-danger)',
      format: 'percent',
      precision: 0,
    },
  },
  batteryLoad: {
    displayName: 'Battery load',
    unit: '%',
    chart: {
      group: 'load',
      axis: { kind: 'fixed', min: 0, max: 1 },
      color: 'var(--app-success)',
      format: 'percent',
      precision: 0,
    },
  },
  speedKph: {
    displayName: 'Speed',
    unit: 'km/h',
    chart: {
      color: 'var(--app-success)',
      precision: 1,
    },
  },
  erpm: {
    displayName: 'ERPM',
    unit: 'electrical rpm',
    chart: {
      color: 'var(--app-accent)',
      precision: 0,
    },
  },
  controllerTempC: {
    displayName: 'Controller temp',
    unit: '°C',
    chart: {
      group: 'temperature',
      color: 'var(--app-warning)',
      precision: 1,
    },
  },
  motorTempC: {
    displayName: 'Motor temp',
    unit: '°C',
    chart: {
      group: 'temperature',
      color: 'var(--app-danger)',
      precision: 1,
    },
  },
  bmsCircuitryTempC: {
    displayName: 'BMS temp',
    unit: '°C',
    chart: {
      group: 'temperature',
      color: '#a78bfa',
      precision: 1,
    },
  },
  bmsHighestCellTempC: {
    displayName: 'Cells temp',
    unit: '°C',
    chart: {
      group: 'temperature',
      color: '#2dd4bf',
      precision: 1,
    },
  },
  pitchDeg: {
    displayName: 'Pitch',
    unit: 'deg',
    chart: {
      group: 'imu',
      color: 'var(--app-success)',
      precision: 1,
    },
  },
  balancePitchDeg: {
    displayName: 'Balance pitch',
    unit: 'deg',

    chart: {
      group: 'imu',
      color: 'var(--app-danger)',
      precision: 1,
    },
  },
  rollDeg: {
    displayName: 'Roll',
    unit: 'deg',

    chart: {
      group: 'imu',
      color: 'var(--app-warning)',
      precision: 1,
    },
  },
  directionalMotorCurrentA: {
    displayName: 'Torque-producing current',
    unit: 'A',
    chart: {
      group: 'torqueControl',
      color: 'var(--app-accent)',
      precision: 2,
    },
  },
  filteredMotorCurrentA: {
    displayName: 'Smoothed torque current',
    unit: 'A',
    chart: {
      group: 'torqueControl',
      color: 'var(--app-success)',
      precision: 2,
    },
  },
  requestedBalanceCurrentA: {
    displayName: 'Balance current request',
    unit: 'A',
    chart: {
      group: 'torqueControl',
      color: 'var(--app-warning)',
      precision: 2,
    },
  },
  boosterCurrentA: {
    displayName: 'Booster contribution',
    unit: 'A',
    chartable: false,
  },
  fieldWeakeningCurrentA: {
    displayName: 'Field-weakening d-axis current',
    unit: 'A',
    chart: {
      group: 'fieldWeakening',
      color: 'var(--app-danger)',
      precision: 2,
    },
  },
  footpadAdc1V: {
    displayName: 'Footpad ADC 1',
    unit: 'V',
    chart: {
      group: 'footpads',
      color: 'var(--app-success)',
      precision: 2,
    },
  },
  footpadAdc2V: {
    displayName: 'Footpad ADC 2',
    unit: 'V',
    chart: {
      group: 'footpads',
      color: 'var(--app-warning)',
      precision: 2,
    },
  },
  remoteInput: {
    displayName: 'Remote input',
    unit: '%',
    chart: {
      axis: { kind: 'fixed', min: -1, max: 1 },
      color: 'var(--app-accent)',
      format: 'percent',
      precision: 0,
    },
  },
  setpointDeg: {
    displayName: 'Final setpoint',
    unit: 'deg',
    chart: {
      group: 'setpoints',
      color: 'var(--app-accent)',
      precision: 1,
    },
  },
  atrSetpointDeg: {
    displayName: 'ATR setpoint',
    unit: 'deg',
    chart: {
      group: 'setpoints',
      color: 'var(--app-success)',
      precision: 1,
    },
  },
  brakeTiltSetpointDeg: {
    displayName: 'Brake-tilt setpoint',
    unit: 'deg',
    chart: {
      group: 'setpoints',
      color: 'var(--app-warning)',
      precision: 1,
    },
  },
  torqueTiltSetpointDeg: {
    displayName: 'Torque-tilt setpoint',
    unit: 'deg',
    chart: {
      group: 'setpoints',
      color: 'var(--app-danger)',
      precision: 1,
    },
  },
  turnTiltSetpointDeg: {
    displayName: 'Turn-tilt setpoint',
    unit: 'deg',
    chart: {
      group: 'setpoints',
      color: 'var(--app-warning)',
      precision: 1,
    },
  },
  remoteSetpointDeg: {
    displayName: 'Remote setpoint',
    unit: 'deg',
    chart: {
      group: 'setpoints',
      color: 'var(--app-success)',
      precision: 1,
    },
  },
  atrAccelerationDifferenceErpmPerSecond: {
    displayName: 'ATR acceleration difference',
    unit: 'electrical rpm/s',
    chart: {
      color: 'var(--app-accent)',
      precision: 0,
    },
  },
  atrSpeedBoost: {
    displayName: 'ATR speed boost',
    unit: '%',
    chart: {
      axis: { kind: 'fixed', min: 0, max: 1 },
      color: 'var(--app-warning)',
      format: 'percent',
      precision: 0,
    },
  },
  distanceM: {
    displayName: 'Trip distance',
    unit: 'm',
    chartable: false,
  },
  odometerM: {
    displayName: 'Odometer',
    unit: 'm',
    chartable: false,
  },
  ampHoursDrawnAh: {
    displayName: 'Amp-hours drawn',
    unit: 'Ah',
    chartable: false,
  },
  ampHoursChargedAh: {
    displayName: 'Amp-hours charged',
    unit: 'Ah',
    chartable: false,
  },
  wattHoursDrawnWh: {
    displayName: 'Consumed',
    unit: 'Wh',
    chart: {
      group: 'energy',
      color: 'var(--app-warning)',
      precision: 1,
    },
  },
  wattHoursChargedWh: {
    displayName: 'Recovered',
    unit: 'Wh',
    chart: {
      group: 'energy',
      color: 'var(--app-success)',
      precision: 1,
    },
  },
  netEnergyWh: {
    displayName: 'Net consumed',
    unit: 'Wh',
    chart: {
      group: 'energy',
      color: 'var(--app-accent)',
      precision: 1,
    },
  },
  chargingCurrentA: {
    displayName: 'Charging current',
    unit: 'A',
    chart: {
      group: 'current',
      color: 'var(--app-success)',
      precision: 2,
    },
  },
  chargingVoltageV: {
    displayName: 'Charging voltage',
    unit: 'V',
    chart: {
      group: 'voltage',
      color: 'var(--app-success)',
      precision: 2,
    },
  },
  bmsTotalVoltageV: {
    displayName: 'BMS pack voltage',
    unit: 'V',
    chart: { group: 'bmsVoltage', color: '#a78bfa', precision: 2 },
  },
  bmsChargeVoltageV: {
    displayName: 'BMS charger voltage',
    unit: 'V',
    chart: { group: 'bmsVoltage', color: '#2dd4bf', precision: 2 },
  },
  bmsInputCurrentA: {
    displayName: 'BMS input current',
    unit: 'A',
    chart: { group: 'bmsCurrent', color: 'var(--app-accent)', precision: 2 },
  },
  bmsInputIcCurrentA: {
    displayName: 'BMS IC current',
    unit: 'A',
    chart: { group: 'bmsCurrent', color: 'var(--app-warning)', precision: 2 },
  },
  bmsCharging: {
    displayName: 'Charging',
    unit: '',
    chart: { group: 'bmsStatus', color: 'var(--app-success)', precision: 0, axis: { kind: 'fixed', min: 0, max: 1 } },
  },
  bmsChargeOvercurrent: {
    displayName: 'Charge overcurrent',
    unit: '',
    chart: { group: 'bmsStatus', color: 'var(--app-danger)', precision: 0, axis: { kind: 'fixed', min: 0, max: 1 } },
  },
  bmsStateOfCharge: {
    displayName: 'BMS state of charge',
    unit: '%',
    chart: {
      group: 'bmsState',
      color: 'var(--app-accent)',
      precision: 1,
      axis: { kind: 'fixed', min: 0, max: 1 },
      format: 'percent',
    },
  },
  bmsStateOfHealth: {
    displayName: 'BMS state of health',
    unit: '%',
    chart: {
      group: 'bmsState',
      color: 'var(--app-success)',
      precision: 1,
      axis: { kind: 'fixed', min: 0, max: 1 },
      format: 'percent',
    },
  },
  bmsMinCellVoltageV: {
    displayName: 'Lowest cell voltage',
    unit: 'V',
    chart: { group: 'bmsCellRange', color: 'var(--app-accent)', precision: 3 },
  },
  bmsMaxCellVoltageV: {
    displayName: 'Highest cell voltage',
    unit: 'V',
    chart: { group: 'bmsCellRange', color: 'var(--app-warning)', precision: 3 },
  },
  bmsCellVoltageSpreadV: {
    displayName: 'BMS cell voltage spread',
    unit: 'V',
    chart: { color: 'var(--app-warning)', precision: 3 },
  },
  bmsBalancingCount: {
    displayName: 'BMS cells balancing',
    unit: '',
    chart: { color: 'var(--app-success)', precision: 0 },
  },
  bmsSessionAmpHoursAh: {
    displayName: 'BMS session charge',
    unit: 'Ah',
    chart: { color: 'var(--app-accent)', precision: 3 },
  },
  bmsSessionWattHoursWh: {
    displayName: 'BMS session energy',
    unit: 'Wh',
    chart: { color: 'var(--app-accent)', precision: 3 },
  },
  bmsLifetimeChargeAmpHoursAh: { displayName: 'BMS lifetime charge', unit: 'Ah', chartable: false },
  bmsLifetimeChargeWattHoursWh: { displayName: 'BMS lifetime charge energy', unit: 'Wh', chartable: false },
  bmsLifetimeDischargeAmpHoursAh: { displayName: 'BMS lifetime discharge', unit: 'Ah', chartable: false },
  bmsLifetimeDischargeWattHoursWh: { displayName: 'BMS lifetime discharge energy', unit: 'Wh', chartable: false },
  bmsObservationAgeMs: { displayName: 'BMS reading age', unit: 'ms', chartable: false },
  bmsBalancingMask: { displayName: 'BMS balancing mask', unit: '', chartable: false },
} satisfies Record<string, SessionFieldDefinition>;

const sessionFieldMetadataOrder = new Map(Object.keys(sessionFieldMetadata).map((name, index) => [name, index]));

const cellColors = ['var(--app-accent)', 'var(--app-success)', 'var(--app-warning)', 'var(--app-danger)', '#a78bfa'];
const cells = new Map<string, SessionFieldDefinition & { cellNumber: number }>();
for (let index = 0; index < MAX_BMS_CELLS; index++) {
  const name = `bmsCell${String(index + 1).padStart(2, '0')}V`;
  sessionFieldMetadataOrder.set(name, sessionFieldMetadataOrder.size);
  cells.set(name, {
    cellNumber: index + 1,
    displayName: `Cell ${index + 1}`,
    unit: 'V',
    chart: {
      group: `bmsCells${Math.floor(index / cellColors.length)}`,
      color: cellColors[index % cellColors.length]!,
      precision: 3,
    },
  });
}

const DEFAULT_AXIS: SessionAxisPolicy = { kind: 'auto' };
const DEFAULT_COLOR = 'var(--app-warning)';
const DEFAULT_PRECISION = 2;
const MAX_PRECISION = 6;

function definitionFor(name: string): SessionFieldDefinition | null {
  return Object.hasOwn(sessionFieldMetadata, name)
    ? sessionFieldMetadata[name as KnownSessionFieldName]
    : (cells.get(name) ?? null);
}

export function sessionFieldIsChartable(name: string): boolean {
  return definitionFor(name)?.chartable !== false;
}

export function sortSessionFields<T extends { readonly name: string }>(fields: readonly T[]): T[] {
  return fields
    .map((field, index) => ({ field, index }))
    .sort((left, right) => {
      const leftOrder = sessionFieldMetadataOrder.get(left.field.name) ?? Infinity;
      const rightOrder = sessionFieldMetadataOrder.get(right.field.name) ?? Infinity;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.index - right.index;
    })
    .map(({ field }) => field);
}

function sameAxis(left: SessionAxisPolicy, right: SessionAxisPolicy): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === 'auto' || right.kind === 'auto') return true;
  return left.min === right.min && left.max === right.max;
}

export function sessionChartField(name: string): SessionChartField {
  const definition = definitionFor(name);
  const chart = definition?.chart;
  const group = chart?.group ?? name;
  return {
    name,
    displayName: definition?.displayName ?? name,
    unit: definition?.unit ?? null,
    group,
    color: chart?.color ?? DEFAULT_COLOR,
    axis: chart?.axis ?? DEFAULT_AXIS,
    format: chart?.format ?? 'number',
    precision: Math.max(0, Math.min(MAX_PRECISION, Math.round(chart?.precision ?? DEFAULT_PRECISION))),
  };
}

export function sessionChartGroups(fields: readonly { name: string }[]): SessionChartGroup[] {
  const groups = new Map<string, SessionChartField[]>();
  const chartFields =
    fields.some((field) => field.name === 'wattHoursDrawnWh') &&
    fields.some((field) => field.name === 'wattHoursChargedWh') &&
    !fields.some((field) => field.name === 'netEnergyWh')
      ? [...fields, { name: 'netEnergyWh' }]
      : fields;
  for (const field of sortSessionFields(chartFields)) {
    if (!sessionFieldIsChartable(field.name)) continue;
    const chartField = sessionChartField(field.name);
    const group = groups.get(chartField.group);
    if (group) group.push(chartField);
    else groups.set(chartField.group, [chartField]);
  }

  return [...groups.entries()].map(([id, groupFields]) => {
    const first = groupFields[0]!;
    const axis = groupFields.every((field) => sameAxis(field.axis, first.axis)) ? first.axis : DEFAULT_AXIS;
    const format = groupFields.every((field) => field.format === first.format) ? first.format : 'number';
    const unit = groupFields.every((field) => field.unit === first.unit) ? first.unit : null;
    const precision = groupFields.every((field) => field.precision === first.precision)
      ? first.precision
      : Math.max(...groupFields.map((field) => field.precision));
    const groupDefinition = sessionChartGroupMetadata[id as keyof typeof sessionChartGroupMetadata];
    const firstCell = cells.get(first.name)?.cellNumber;
    const lastCell = cells.get(groupFields.at(-1)!.name)?.cellNumber;
    return {
      id,
      title:
        firstCell && lastCell
          ? groupFields.length === 1
            ? `BMS cell ${firstCell}`
            : `BMS cells ${firstCell}–${lastCell}`
          : (groupDefinition?.title ?? first.displayName),
      unit,
      fields: groupFields,
      axis,
      format,
      precision,
    };
  });
}

export function sessionFieldDisplayName(name: string): string {
  return definitionFor(name)?.displayName ?? name;
}

export function sessionFieldUnit(name: string): string | null {
  return definitionFor(name)?.unit ?? null;
}

export function sessionFieldValueFormat(name: string): SessionFieldValueFormat {
  return sessionChartField(name).format;
}

export function formatSessionFieldValue(name: string, value: number): string {
  if (!Number.isFinite(value)) return '';
  const precision = sessionChartField(name).precision;
  const scaled = sessionFieldValueFormat(name) === 'percent' ? value * 100 : value;
  const rounded = scaled.toFixed(precision);
  const compact = Number(rounded) === 0 ? (0).toFixed(precision) : rounded;
  return sessionFieldValueFormat(name) === 'percent' ? `${compact}%` : compact;
}
