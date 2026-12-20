<script lang="ts">
  import type { RideFault } from '$lib/features/faults/faults';
  import type { SessionLocationPoint, SessionMetadata, RecordedTune, SessionRideMarker } from '$lib/backend/contract';
  import type { Viewport } from './viewport';
  import SessionHistoryChart from './SessionHistoryChart.svelte';

  let {
    smoothCharts = true,
    showRideTime = false,
    following = false,
    oninspect = () => {},
    liveVersion = 0,
    tunes = [],
    ontuneselect = () => {},
    markers = [],
    firmwareFaults = [],
    onfaultselect = () => {},
    selectedPoint = null,
    onmarkerselect = () => {},
    metadata,
    onfirstchart,
    onselectionchange,
    onviewportchange,
    filterByMap = false,
    intervals = null,
    filterError = null,
    ondataerror,
    initialViewport = null,
    locationTrack = null,
  }: {
    smoothCharts?: boolean;
    showRideTime?: boolean;
    following?: boolean;
    oninspect?: () => void;
    liveVersion?: number;
    tunes?: RecordedTune[];
    ontuneselect?: (tune: RecordedTune) => void;
    markers?: SessionRideMarker[];
    firmwareFaults?: RideFault[];
    onfaultselect?: (elapsedMs: number) => void;
    selectedPoint?: { elapsedMs: number } | null;
    onmarkerselect?: (group: SessionRideMarker[]) => void;
    metadata: SessionMetadata;
    onfirstchart?: () => void;
    onselectionchange?: (elapsedMs: number) => void;
    onviewportchange?: (viewport: Viewport) => void;
    filterByMap?: boolean;
    intervals?: Viewport[] | null;
    filterError?: string | null;
    ondataerror?: (reason: unknown) => void;
    initialViewport?: Viewport | null;
    locationTrack?: SessionLocationPoint[][] | null;
  } = $props();
</script>

<section aria-labelledby="history-heading">
  <SessionHistoryChart
    {smoothCharts}
    {showRideTime}
    {following}
    {oninspect}
    {liveVersion}
    {tunes}
    {ontuneselect}
    {markers}
    {firmwareFaults}
    {onfaultselect}
    {selectedPoint}
    {onmarkerselect}
    {metadata}
    {onfirstchart}
    {onselectionchange}
    {onviewportchange}
    {filterByMap}
    {intervals}
    {filterError}
    {ondataerror}
    {initialViewport}
    {locationTrack}
  />
</section>
