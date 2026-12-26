import {
  dashboardCatalog,
  compactActions,
  type LiveWidgetField,
  dashboardControls,
  type DashboardAction,
  type DashboardVisual,
  dashboardReadings,
  type DashboardReading,
  type DashboardWidget,
} from '$lib/backend/contract';
import { liveValueCatalog } from './live-values';

const groups = new Map<string, DashboardReading[]>();
for (const field of [...dashboardReadings].sort(
  (a, b) => dashboardCatalog.readings[a].order - dashboardCatalog.readings[b].order
)) {
  const { category } = dashboardCatalog.readings[field];
  const group = groups.get(category);
  if (group) group.push(field);
  else groups.set(category, [field]);
}
export const readingCategories = Array.from(groups, ([name, fields]) => ({ name, fields }));
export type WidgetCatalogEntry = {
  name: string;
  category: string;
  section: 'Values' | 'Visual widgets' | 'Controls';
  description: string;
  widget: DashboardWidget;
};
const popular: DashboardReading[] = ['speedKph', 'estimatedBatteryLevel', 'packVoltageV', 'motorCurrentA', 'driveLoad'];
export const visuals = Object.keys(dashboardCatalog.visuals) as DashboardVisual[];
export const actions = Object.keys(dashboardCatalog.actions) as DashboardAction[];
export const widgetCatalog: WidgetCatalogEntry[] = [
  ...readingCategories.flatMap(({ name: category, fields }) =>
    fields.map(
      (field): WidgetCatalogEntry => ({
        name: liveValueCatalog[field].name,
        category,
        section: 'Values',
        description: 'Number · 1 × 1',
        widget: {
          id: `reading-${field}`,
          kind: 'reading',
          field,
          presentation: 'number',
          size: { columns: 1, rows: 1 },
        },
      })
    )
  ),
  ...visuals.map((visual): WidgetCatalogEntry => {
    const entry = dashboardCatalog.visuals[visual];
    const { columns, rows } = entry.size;
    return {
      name: 'pickerName' in entry ? entry.pickerName : entry.name,
      category: 'Visual widgets',
      section: 'Visual widgets',
      description: `${columns} × ${rows} · Combined display`,
      widget: { id: `visual-${visual}`, kind: 'visual', visual, size: { columns, rows } },
    };
  }),
  ...actions.map(
    (action): WidgetCatalogEntry => ({
      name: dashboardCatalog.actions[action].name,
      category: 'Controls',
      section: 'Controls',
      description: `Button · 1 × 1 · ${dashboardCatalog.actions[action].description}`,
      widget: { id: `action-${action}`, kind: 'action', action, size: { columns: 1, rows: 1 } },
    })
  ),
  ...dashboardControls.map(
    (control): WidgetCatalogEntry => ({
      name: liveValueCatalog[control].name,
      category: 'Controls',
      section: 'Controls',
      description: 'Switch · 1 × 1',
      widget: { id: `control-${control}`, kind: 'control', control, size: { columns: 1, rows: 1 } },
    })
  ),
];
export function liveField(widget: DashboardWidget): LiveWidgetField | null {
  switch (widget.kind) {
    case 'reading':
      return widget.presentation === 'number' ? widget.field : null;
    case 'control':
      return widget.control;
    case 'action':
      return compactActions.find((action) => action === widget.action) ?? null;
    case 'visual':
      return null;
  }
}

// Seed Custom View with the same default widget offered by the picker.
export const slotWidgets = new Map<LiveWidgetField, DashboardWidget>();
for (const { widget } of widgetCatalog) {
  const field = liveField(widget);
  if (field) slotWidgets.set(field, widget);
}

export function pickerGroups(query: string, browseAll: boolean, live = false) {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const all = words.length > 0 || browseAll;
  const entries = widgetCatalog.filter((entry) => {
    const field = liveField(entry.widget);
    if (live && !field) return false;
    const reading = field ? liveValueCatalog[field] : null;
    const text = [
      entry.name,
      entry.category,
      entry.description,
      reading?.label ?? '',
      reading?.unit ?? '',
      entry.section === 'Values' ? 'text value number reading' : '',
      reading?.unit === '%' ? 'percent percentage' : '',
    ]
      .join(' ')
      .toLocaleLowerCase();
    if (words.length) return words.every((word) => text.includes(word));
    return all || entry.widget.kind !== 'reading' || popular.includes(entry.widget.field);
  });
  const groups = new Map<string, WidgetCatalogEntry[]>();
  for (const entry of entries) {
    const name = entry.section === 'Values' && all ? entry.category : entry.section;
    const group = groups.get(name) ?? [];
    group.push(entry);
    groups.set(name, group);
  }
  return [...groups].map(([name, entries]) => ({ name, entries }));
}
