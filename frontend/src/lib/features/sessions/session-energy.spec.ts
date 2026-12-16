import { describe, expect, it, vi } from 'vitest';
import type { SessionMetadata } from '$lib/backend/contract';
import type { SessionReviewController } from '$lib/backend/session-controller';
import type { SessionSamplesRequest } from '$lib/backend/session-data';
import { ENERGY_COUNTERS, loadSessionEnergy } from './session-energy';

type Row = [number, number | null, number | null];
function fixture(rows: Row[], pageSize = 2, gapsAfter: number[] = []) {
  const metadata = {
    summary: { sessionId: 'session', totalElapsedMs: rows.at(-1)?.[0] ?? 0 },
    fields: ENERGY_COUNTERS.map((name) => ({ name, source: 'stable' })),
    storedSampleCount: rows.length,
    prune: { targetResolutionSeconds: null },
    snapshot: {},
  } as SessionMetadata;
  const loadSamples = vi.fn(async (request: SessionSamplesRequest) => {
    const filtered = rows
      .map((row, sequence) => ({ row, sequence }))
      .filter(({ row }) => row[0] <= request.range.endElapsedMs);
    const start = Number(request.cursor ?? 0);
    const page = filtered.slice(start, start + pageSize);
    return {
      automaticGapAfter: page.map(({ sequence }) => gapsAfter.includes(sequence)),
      sequence: page.map(({ sequence }) => sequence),
      elapsedMs: page.map(({ row }) => row[0]),
      values: Object.fromEntries(ENERGY_COUNTERS.map((name, i) => [name, page.map(({ row }) => row[i + 1])])),
      nextCursor: start + page.length < filtered.length ? String(start + page.length) : null,
    };
  });
  return { metadata, loadSamples, controller: { loadSamples } as unknown as SessionReviewController };
}

describe('session energy', () => {
  it('subtracts a shared initial baseline across pages without changing stored counters', async () => {
    const rows: Row[] = [
      [0, 800, 100],
      [1000, 820, 105],
      [2000, 850, 110],
      [3000, 850, 120],
    ];
    const { controller, metadata, loadSamples } = fixture(rows);
    const result = await loadSessionEnergy(
      controller,
      metadata,
      [{ startElapsedMs: 0, endElapsedMs: 3000 }],
      100,
      null
    );
    expect(result.columns.wattHoursDrawnWh!.values).toEqual([0, 20, 50, 50]);
    expect(result.columns.wattHoursChargedWh!.values).toEqual([0, 5, 10, 20]);
    expect(result.columns.netEnergyWh!.values).toEqual([0, 15, 40, 30]);
    expect(loadSamples.mock.calls[1]![0].cursor).toBe('2');
    expect(rows[0]).toEqual([0, 800, 100]);
  });

  it('uses the preceding page for automatic gaps and overrides them in explicit mode', async () => {
    const { controller, metadata } = fixture(
      [
        [0, 100, 10],
        [2000, 110, 12],
        [4000, 120, 14],
        [8000, 130, 16],
      ],
      2,
      [1]
    );
    const range = [{ startElapsedMs: 0, endElapsedMs: 8000 }];
    for (const [threshold, breaks] of [
      [null, [false, true, false]],
      [2, [false, false, true]],
    ] as const) {
      const result = await loadSessionEnergy(controller, metadata, range, 100, threshold);
      for (const { generations } of Object.values(result.columns)) {
        expect(generations.slice(1).map((g, i) => g !== generations[i])).toEqual(breaks);
      }
    }
  });

  it('retains net extrema before reduction and allows net recovery', async () => {
    const { controller, metadata } = fixture([
      [0, 100, 20],
      [1000, 110, 20],
      [2000, 111, 40],
      [3000, 120, 40],
    ]);
    const result = await loadSessionEnergy(controller, metadata, [{ startElapsedMs: 0, endElapsedMs: 3000 }], 1, null);
    expect(result.columns.netEnergyWh!.values).toEqual([0, 10, -9, 0]);
  });

  it('keeps the session baseline when zoomed or filtered and breaks disjoint map intervals', async () => {
    const { controller, metadata, loadSamples } = fixture([
      [0, 100, 20],
      [1000, 110, 20],
      [2000, 120, 21],
      [3000, 130, 22],
    ]);
    const result = await loadSessionEnergy(
      controller,
      metadata,
      [
        { startElapsedMs: 1000, endElapsedMs: 1500 },
        { startElapsedMs: 2500, endElapsedMs: 3000 },
      ],
      100,
      null
    );
    expect(loadSamples.mock.calls[0]![0].range).toEqual({ startElapsedMs: 0, endElapsedMs: 3000 });
    expect(result.columns.netEnergyWh!.values).toEqual([10, 28]);
    expect(new Set(result.columns.netEnergyWh!.generations).size).toBe(2);
  });

  it('waits for matching available counters and breaks traces at missing readings and time gaps', async () => {
    const { controller, metadata } = fixture(
      [
        [0, 100, null],
        [1000, 110, 20],
        [2000, null, 21],
        [3000, 130, 22],
        [10000, 140, 22],
      ],
      2,
      [3]
    );
    const result = await loadSessionEnergy(
      controller,
      metadata,
      [{ startElapsedMs: 0, endElapsedMs: 10000 }],
      100,
      null
    );
    expect(result.columns.netEnergyWh!.values).toEqual([0, 18, 28]);
    expect(new Set(result.columns.netEnergyWh!.generations).size).toBe(3);
  });

  it('resumes an independent counter at a page boundary without interrupting the other', async () => {
    const { controller, metadata } = fixture([
      [0, 100, 20],
      [1000, 120, 22],
      [2000, 0, 23],
      [3000, 150, 24],
    ]);
    const result = await loadSessionEnergy(
      controller,
      metadata,
      [{ startElapsedMs: 0, endElapsedMs: 3000 }],
      100,
      null
    );
    expect(result.columns.wattHoursDrawnWh!.values).toEqual([0, 20, 20, 170]);
    expect(result.columns.netEnergyWh!.values).toEqual([0, 18, 17, 166]);
    expect(result.columns.wattHoursChargedWh!.values).toEqual([0, 2, 3, 4]);
    expect(result.energyResets).toEqual([{ elapsedMs: 2000, sequence: 2 }]);
    for (const name of ['wattHoursDrawnWh', 'netEnergyWh']) {
      const { generations } = result.columns[name]!;
      expect(generations[1]).not.toBe(generations[2]);
      expect(generations[2]).toBe(generations[3]);
    }
    expect(new Set(result.columns.wattHoursChargedWh!.generations).size).toBe(1);
  });

  it('carries totals through repeated nonzero resets, including outside the visible intervals', async () => {
    const { controller, metadata } = fixture([
      [0, 900, null],
      [10, 80, 30],
      [20, 90, 34],
      [30, 5, 2],
      [40, 25, 8],
      [50, 0, 0],
      [60, 7, 1],
    ]);
    const full = await loadSessionEnergy(controller, metadata, [{ startElapsedMs: 0, endElapsedMs: 60 }], 100, null);
    expect(full.columns.wattHoursDrawnWh!.values).toEqual([0, 10, 10, 30, 30, 37]);
    expect(full.columns.wattHoursChargedWh!.values).toEqual([0, 4, 4, 10, 10, 11]);
    expect(full.columns.netEnergyWh!.values).toEqual([0, 6, 6, 20, 20, 26]);
    expect(full.energyResets.map((r) => r.elapsedMs)).toEqual([30, 50]);
    const filtered = await loadSessionEnergy(
      controller,
      metadata,
      [
        { startElapsedMs: 39, endElapsedMs: 41 },
        { startElapsedMs: 59, endElapsedMs: 60 },
      ],
      100,
      null
    );
    expect(filtered.columns.netEnergyWh!.values).toEqual([20, 26]);
    expect(filtered.energyResets).toEqual([]);
    const reduced = await loadSessionEnergy(controller, metadata, [{ startElapsedMs: 0, endElapsedMs: 60 }], 1, null);
    expect(reduced.energyResets).toHaveLength(1);
    expect(reduced.columns.netEnergyWh!.values.at(-1)).toBe(26);
  });

  it('recognizes a recovery reset after missing and invalid readings', async () => {
    const { controller, metadata } = fixture([
      [0, 20, 8],
      [10, 23, 10],
      [20, 24, null],
      [30, 25, -1],
      [40, 26, 2],
      [50, 27, 12],
    ]);
    const result = await loadSessionEnergy(controller, metadata, [{ startElapsedMs: 0, endElapsedMs: 50 }], 100, null);
    expect(result.energyResets.map((r) => r.elapsedMs)).toEqual([40]);
    expect(result.columns.wattHoursChargedWh!.values).toEqual([0, 2, 2, 12]);
    expect(result.columns.netEnergyWh!.values).toEqual([0, 1, 4, -5]);
  });

  it('supports a lone counter without inventing net consumption', async () => {
    const { controller, metadata } = fixture([
      [0, 100, null],
      [1000, 120, null],
    ]);
    metadata.fields = [metadata.fields[0]!];
    const result = await loadSessionEnergy(
      controller,
      metadata,
      [{ startElapsedMs: 0, endElapsedMs: 1000 }],
      100,
      null
    );
    expect(result.columns.wattHoursDrawnWh!.values).toEqual([0, 20]);
    expect(result.columns.netEnergyWh).toBeUndefined();
  });

  it('bounds output and rejects oversized or nonadvancing history', async () => {
    const { controller, metadata, loadSamples } = fixture(
      Array.from({ length: 1000 }, (_, i) => [i, 100 + i, 20 + i / 2]),
      100
    );
    const result = await loadSessionEnergy(controller, metadata, [{ startElapsedMs: 0, endElapsedMs: 1000 }], 10, null);
    expect(Object.values(result.columns).every((column) => column.values.length <= 40)).toBe(true);
    await expect(
      loadSessionEnergy(
        controller,
        { ...metadata, storedSampleCount: 1_000_001 },
        [{ startElapsedMs: 0, endElapsedMs: 1000 }],
        10,
        null
      )
    ).rejects.toThrow('too large');
    loadSamples.mockResolvedValue({
      automaticGapAfter: [],
      sequence: [],
      elapsedMs: [],
      values: {},
      nextCursor: 'again',
    });
    await expect(
      loadSessionEnergy(controller, metadata, [{ startElapsedMs: 0, endElapsedMs: 1000 }], 10, null)
    ).rejects.toThrow('display limits');
  });
});
