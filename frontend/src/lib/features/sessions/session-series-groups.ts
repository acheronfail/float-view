import { ENERGY_COUNTERS, type SessionFieldDescriptor } from '$lib/backend/contract';
import { sessionChartGroups } from './session-fields';

// Keep nearby plots together without making a single visible chart pay for
// a full catalog batch. A larger chart still travels as one complete request.
const TARGET_FIELDS = 4;

/** Keep every chart's inputs in one bounded request so lazy loading cannot omit a line. */
export function sessionSeriesGroups(fields: readonly SessionFieldDescriptor[]): SessionFieldDescriptor[][] {
  const energy = fields.filter((field) => ENERGY_COUNTERS.some((name) => name === field.name));
  const ordinary = fields.filter((field) => !ENERGY_COUNTERS.some((name) => name === field.name));
  const byName = new Map(ordinary.map((field) => [field.name, field]));
  const groups: SessionFieldDescriptor[][] = [];
  for (const chart of sessionChartGroups(ordinary)) {
    const inputs = chart.fields.map((field) => byName.get(field.name)!);
    // Start painting as soon as the very first chart is ready. After that
    // batch adjacent charts to amortize the cost of scrolling.
    if (groups.length < 2 || groups.at(-1)!.length + inputs.length > TARGET_FIELDS) groups.push([]);
    groups.at(-1)!.push(...inputs);
  }
  // Energy uses its own exact-counter reader rather than an ordinary series query.
  if (energy.length) groups.push(energy);
  return groups;
}
