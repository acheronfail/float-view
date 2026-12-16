import type { RecordedSetting, RecordedTune } from '$lib/backend/contract';

function display(setting?: RecordedSetting, exact = false) {
  if (!setting) return 'Not recorded';
  if (setting.choice) return setting.choice;
  const { value, scale, precision, suffix } = setting;
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (typeof value !== 'number') return value;
  const scaled = value * scale;
  const number = exact || precision === null ? String(scaled) : scaled.toFixed(precision);
  return suffix ? number + ' ' + suffix : number;
}

export function tuneDifferences(tune: RecordedTune, prior?: RecordedTune) {
  const before = new Map(prior?.settings.map((s) => [s.name, s]));
  const after = new Map(tune.settings.map((s) => [s.name, s]));
  const names = new Set([...after.keys(), ...before.keys()]);
  return [...names].flatMap((name) => {
    const a = before.get(name);
    const b = after.get(name);
    if (a?.value === b?.value) return [];
    const left = display(a);
    const right = display(b);
    // Preserve small differences hidden by the firmware's editor precision.
    const exact = left === right;
    return [
      {
        name,
        label: b?.label || a?.label || name,
        before: exact ? display(a, true) : left,
        after: exact ? display(b, true) : right,
      },
    ];
  });
}
