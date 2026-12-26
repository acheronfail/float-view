import { describe, expect, it } from 'vitest';
import { liveWidgetFields, dashboardReadings, dashboardCatalog } from '$lib/backend/contract';
import { dashboardDomain, validCustomDashboard } from '$lib/backend/custom-dashboard';
import { liveField, slotWidgets, pickerGroups, readingCategories, widgetCatalog } from './widget-catalog';
describe('widget discovery', () => {
  it('makes every reading discoverable exactly once with a valid Number/1×1 default', () => {
    const expected = dashboardReadings;
    expect(new Set(Object.values(dashboardCatalog.readings).map(({ order }) => order)).size).toBe(expected.length);
    const actual = readingCategories.flatMap((category) => category.fields);
    expect([...actual].sort()).toEqual([...expected].sort());
    for (const entry of widgetCatalog) {
      expect(validCustomDashboard({ version: 1, widgets: [entry.widget] }), entry.name).toBe(true);
      if (entry.widget.kind === 'reading') {
        const domain = dashboardDomain(entry.widget.field);
        if (domain) {
          const gauge = { ...entry.widget, presentation: 'gauge', range: domain.initial };
          expect(validCustomDashboard({ version: 1, widgets: [gauge] }), entry.name).toBe(true);
        }
        expect(entry.widget.presentation).toBe('number');
        expect(entry.widget.size).toEqual({ columns: 1, rows: 1 });
      }
    }
  });
  it('offers every non-empty normal slot once and maps it back to its custom default', () => {
    for (const action of Object.values(dashboardCatalog.actions)) {
      if ('customOnly' in action) expect(action.customOnly).toBe(true);
    }
    const entries = pickerGroups('', true, true).flatMap((group) => group.entries);
    const keys = entries.map((entry) => liveField(entry.widget));
    expect(keys.sort()).toEqual(liveWidgetFields.filter((key) => key !== 'empty').sort());
    for (const { widget } of entries) expect(slotWidgets.get(liveField(widget)!)).toEqual(widget);
    for (const query of ['ride marker', 'battery panel', 'speed and load'])
      expect(pickerGroups(query, true, true)).toEqual([]);
    expect(pickerGroups('appearance', true, true)[0]?.entries[0]?.name).toBe('Light / dark mode');
    for (const presentation of ['gauge', 'bar', 'trend'] as const)
      expect(liveField({ kind: 'reading', field: 'speedKph', id: 'test', size: 'compact', presentation })).toBeNull();
  });
  it('starts new combined gauges at 3×3', () => {
    expect(
      widgetCatalog.find((entry) => entry.widget.kind === 'visual' && entry.widget.visual === 'speedGauge')?.widget.size
    ).toEqual({ columns: 3, rows: 3 });
  });
  it('searches descriptive values and keeps battery sources and visual panels distinct', () => {
    const names = (query: string) =>
      pickerGroups(query, false).flatMap((group) => group.entries.map((entry) => entry.name));
    expect(names('battery level')).toEqual(
      expect.arrayContaining(['Estimated battery level', 'Controller-reported battery level', 'BMS battery level'])
    );
    expect(names('net wh')).toEqual(['Net watt-hours']);
    expect(names('net ah')).toEqual(['Net amp-hours']);
    expect(names('cell voltage spread')).toEqual(['Cell voltage spread']);
    expect(names('battery panel')).toEqual(['Battery panel']);
    expect(names('ride marker')).toEqual(['Save ride marker']);
    expect(names('button')).toEqual(['Light / dark mode', 'Current Tune', 'Save ride marker']);
    expect(names('theme')).toEqual(['Light / dark mode']);
    expect(names('nonexistent reading')).toEqual([]);
    expect(pickerGroups('', false).map((group) => group.name)).toEqual(['Values', 'Visual widgets', 'Controls']);
    expect(pickerGroups('', true).flatMap((group) => group.entries)).toHaveLength(widgetCatalog.length);
  });
});
