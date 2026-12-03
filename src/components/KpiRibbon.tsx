import { Info } from 'lucide-react';
import type { IngestionMode, KpiMetrics } from '../analytics/types';

interface KpiRibbonProps {
  kpis: KpiMetrics;
  hasHistoryTelemetry: boolean;
  ingestionMode: IngestionMode;
}

export function KpiRibbon({ kpis, hasHistoryTelemetry, ingestionMode }: KpiRibbonProps) {
  const isApiMode = ingestionMode === 'api';
  const hasPlaybackTelemetry = !isApiMode && hasHistoryTelemetry;

  const archetypeDetail = isApiMode
    ? `Top-5 catalog share (${kpis.top5SharePct}%)`
    : kpis.archetype === 'Loyalist'
      ? `Top-5 artists ≥ 50% (${kpis.top5SharePct}%)`
      : kpis.archetype === 'Balanced'
        ? `Top-5 share 20–49% (${kpis.top5SharePct}%)`
        : `Top-5 share < 20% (${kpis.top5SharePct}%)`;

  const archetypeTone =
    kpis.archetype === 'Loyalist'
      ? 'text-[#1DB954]'
      : kpis.archetype === 'Balanced'
        ? 'text-cyan-400'
        : 'text-amber-400';

  const metrics: Array<{
    label: string;
    value: string;
    sub: string;
    tone: string;
    tooltip?: string;
  }> = [
    {
      label: isApiMode ? 'Catalog Runtime' : 'Total Listening Hours',
      value: `${kpis.totalHours.toLocaleString()} hrs`,
      sub: isApiMode ? 'Summed track duration · not actual plays' : kpis.dateSpanLabel,
      tone: 'text-white',
      tooltip: isApiMode
        ? 'Summed track duration from saved library and playlist items — not actual playback hours.'
        : undefined,
    },
    {
      label: isApiMode ? 'Catalog Items' : 'Total Streams',
      value: kpis.totalStreams.toLocaleString(),
      sub: isApiMode
        ? 'Saved tracks + playlist entries'
        : kpis.excludedSub30sCount > 0
          ? `${kpis.excludedSub30sCount.toLocaleString()} sub-30s excluded`
          : `${kpis.activeDays} active days`,
      tone: 'text-white',
    },
    {
      label: 'Catalog Breadth',
      value: `${kpis.uniqueArtists.toLocaleString()} / ${kpis.uniqueTracks.toLocaleString()}`,
      sub: 'Unique artists / unique tracks',
      tone: 'text-white',
    },
    {
      label: 'Average Daily Listening',
      value: hasPlaybackTelemetry ? `${kpis.avgDailyMinutes} min` : 'N/A',
      sub: hasPlaybackTelemetry ? 'Calendar-span daily mean' : 'Requires Extended History JSON',
      tone: hasPlaybackTelemetry ? 'text-white' : 'text-slate-400',
    },
    {
      label: '<30s Bounce Rate',
      value: hasPlaybackTelemetry ? `${kpis.bounceRatePct}%` : 'N/A',
      sub: hasPlaybackTelemetry ? 'Sub-qualification skips' : 'Requires Extended History JSON',
      tone: !hasPlaybackTelemetry
        ? 'text-slate-400'
        : kpis.bounceRatePct >= 25
          ? 'text-amber-400'
          : 'text-[#1DB954]',
    },
    {
      label: 'Listener Archetype',
      value: kpis.archetype,
      sub: archetypeDetail,
      tone: archetypeTone,
    },
  ];

  return (
    <section aria-label="Executive KPI Summary" className="bg-[#12161C] border border-slate-800/80 rounded-lg">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-800/70">
        {metrics.map((m) => (
          <div
            key={m.label}
            title={m.tooltip}
            className="p-4 flex flex-col justify-between gap-1.5 min-w-0"
          >
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 min-w-0">
              <span className="truncate">{m.label}</span>
              {m.tooltip && (
                <Info
                  className="w-3.5 h-3.5 text-slate-500 shrink-0"
                  aria-label={m.tooltip}
                />
              )}
            </span>
            <span className={`font-mono tabular-nums text-xl font-semibold tracking-tight truncate ${m.tone}`}>
              {m.value}
            </span>
            <span className="text-[11px] text-slate-500 truncate" title={m.sub}>
              {m.sub}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
