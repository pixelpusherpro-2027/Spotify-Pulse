import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DiscoveryMetrics,
  DriftClassification,
  LibraryAnalyticsMetrics,
  RankDriftAndEraMetrics,
} from '../analytics/types';
import { LibraryAnalyticsSection } from './LibraryAnalyticsSection';

interface RankDriftModuleProps {
  rankDrift: RankDriftAndEraMetrics;
  discovery: DiscoveryMetrics | null;
  libraryAnalytics: LibraryAnalyticsMetrics | null;
  onSelectArtist: (artist: string) => void;
}

const BUMP_COLORS = [
  '#1DB954',
  '#06B6D4',
  '#F59E0B',
  '#A78BFA',
  '#F43F5E',
  '#34D399',
  '#38BDF8',
  '#FB923C',
];

export function RankDriftModule({
  rankDrift,
  discovery,
  libraryAnalytics,
  onSelectArtist,
}: RankDriftModuleProps) {
  const [driftFilter, setDriftFilter] = useState<'all' | DriftClassification>('all');

  const filteredArtists = rankDrift.artists.filter((a) =>
    driftFilter === 'all' ? true : a.classification === driftFilter
  );

  // Pick up to 8 compelling artists (mix of Rising, Evergreen, Decaying) for the Bump Chart
  const bumpCandidates = [
    ...rankDrift.artists.filter((a) => a.classification === 'Evergreen Anchor').slice(0, 3),
    ...rankDrift.artists.filter((a) => a.classification === 'Rising').slice(0, 3),
    ...rankDrift.artists.filter((a) => a.classification === 'Decaying').slice(0, 2),
  ].slice(0, 8);

  const bumpChartData = [
    {
      window: 'Long Term',
      ...Object.fromEntries(bumpCandidates.map((a) => [a.name, a.longRank])),
    },
    {
      window: 'Medium Term',
      ...Object.fromEntries(bumpCandidates.map((a) => [a.name, a.mediumRank])),
    },
    {
      window: 'Short Term',
      ...Object.fromEntries(bumpCandidates.map((a) => [a.name, a.shortRank])),
    },
  ];

  const driftTone = (c: DriftClassification) => {
    if (c === 'Rising') return 'text-[#1DB954]';
    if (c === 'Evergreen Anchor') return 'text-cyan-400';
    if (c === 'Decaying') return 'text-rose-400';
    return 'text-slate-400';
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/70">
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Rising Artists</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-[#1DB954] mt-1">
              {rankDrift.risersCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Gained ≥5 ranks or new top 20</div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Evergreen Anchors</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-cyan-400 mt-1">
              {rankDrift.evergreenCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Top 15 across all 3 windows</div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Decaying Artists</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-rose-400 mt-1">
              {rankDrift.decayingCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Dropped ≥5 ranks or exited</div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Avg Monthly Discovery</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-amber-400 mt-1">
              {discovery ? `${discovery.avgDiscoveryRatePct}%` : 'Deep Dive'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {discovery ? 'Streams to first-time artists' : 'Requires Streaming History JSON'}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Retention Half-Life</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-100 mt-1">
              {discovery?.retentionHalfLifeMonths !== null && discovery
                ? `${discovery.retentionHalfLifeMonths} mo`
                : 'N/A'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {discovery
                ? `Median active lifespan (${discovery.cohortEvaluatedCount} cohorts)`
                : 'Median era: ' + (rankDrift.medianReleaseYear ?? '—')}
            </div>
          </div>
        </div>
      </section>

      {/* Full-Library Deduplicated Totals, Curation Velocity & Artist Catalog Depth */}
      {libraryAnalytics && (
        <LibraryAnalyticsSection
          library={libraryAnalytics}
          onSelectArtist={onSelectArtist}
        />
      )}

      {/* Module 4: Rank-Drift Bump Chart + Era Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
          <div className="pb-4 border-b border-slate-800/70 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Throwbacks &amp; Trends — Artist Rank Trajectory
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Long Term → Medium Term → Short Term rank trajectory (Rank #1 at top).
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
              Source: {rankDrift.source === 'api' ? 'Spotify API' : 'History Windows'}
            </span>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] pt-4 pb-2">
            {bumpCandidates.map((a, idx) => (
              <span key={a.name} className="inline-flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2.5 h-0.5 inline-block"
                  style={{ backgroundColor: BUMP_COLORS[idx % BUMP_COLORS.length] }}
                />
                {a.name}
              </span>
            ))}
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={bumpChartData} margin={{ top: 12, right: 20, bottom: 8, left: 4 }}>
                <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" />
                <XAxis
                  dataKey="window"
                  stroke="#64748B"
                  tick={{ fill: '#CBD5E1', fontSize: 12 }}
                />
                <YAxis
                  reversed
                  domain={[1, 25]}
                  allowDecimals={false}
                  stroke="#64748B"
                  tickFormatter={(v) => `#${v}`}
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F1318',
                    borderColor: '#334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(v: unknown) => [`Rank #${v}`, '']}
                />
                {bumpCandidates.map((a, idx) => (
                  <Line
                    key={a.name}
                    type="monotone"
                    dataKey={a.name}
                    stroke={BUMP_COLORS[idx % BUMP_COLORS.length]}
                    strokeWidth={2.2}
                    dot={{ r: 4, strokeWidth: 1.5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Catalog Era Distribution Histogram */}
        <section className="xl:col-span-5 bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
          <div className="pb-4 border-b border-slate-800/70 flex items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Catalog Era Distribution</h2>
              <p className="text-xs text-slate-400 mt-1">
                Release decade histogram across saved library and top tracks.
              </p>
            </div>
            {rankDrift.medianReleaseYear && (
              <span className="font-mono tabular-nums text-xs text-cyan-400 whitespace-nowrap shrink-0">
                Median: {rankDrift.medianReleaseYear}
              </span>
            )}
          </div>

          {rankDrift.eraDistribution.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-xs text-slate-500 text-center px-6">
              Release year metadata is populated via Live Spotify API (Mode A) or Demo Dataset.
              Extended Streaming History JSON exports do not include track release years natively.
            </div>
          ) : (
            <div className="h-72 w-full pt-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rankDrift.eraDistribution}
                  margin={{ top: 10, right: 12, bottom: 8, left: 0 }}
                >
                  <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="decade"
                    stroke="#64748B"
                    tick={{ fill: '#CBD5E1', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F1318',
                      borderColor: '#334155',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontFamily: 'JetBrains Mono',
                    }}
                    formatter={(value: unknown, _name: unknown, props: { payload?: { sharePct?: number } }) => [
                      `${value} items (${props?.payload?.sharePct ?? 0}%)`,
                      'Catalog Count',
                    ]}
                  />
                  <Bar dataKey="count" fill="#06B6D4" radius={[3, 3, 0, 0]} maxBarSize={42} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Module 5: Discovery Velocity & Retention Decay (Mode B) */}
      {discovery && discovery.monthlySeries.length > 0 && (
        <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-800/70">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Discovery Velocity &amp; Monthly Volume
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Dual-axis tracking of Monthly Total Listening Hours (bars) vs. New-Artist Discovery Share % (amber line).
              </p>
            </div>
            <div className="font-mono tabular-nums text-xs text-slate-300">
              Mean Discovery (post-baseline):{' '}
              <strong className="text-amber-400">{discovery.avgDiscoveryRatePct}%</strong>
              {discovery.retentionHalfLifeMonths !== null && (
                <>
                  {' · '}Half-life:{' '}
                  <strong className="text-cyan-400">{discovery.retentionHalfLifeMonths} months</strong>
                </>
              )}
            </div>
          </div>

          <div className="h-72 w-full pt-5">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={discovery.monthlySeries}
                margin={{ top: 10, right: 16, bottom: 8, left: 4 }}
              >
                <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                />
                <YAxis
                  yAxisId="hours"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  label={{ value: 'Hours', angle: -90, position: 'insideLeft', fill: '#94A3B8', fontSize: 11 }}
                />
                <YAxis
                  yAxisId="disc"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  stroke="#64748B"
                  tick={{ fill: '#F59E0B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F1318',
                    borderColor: '#334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(value: unknown, name: unknown) => {
                    const num = Number(value ?? 0);
                    if (name === 'discoveryRatePct') return [`${num.toFixed(1)}%`, 'New-Artist Discovery %'];
                    return [`${num.toFixed(1)} hrs`, 'Total Listening Hours'];
                  }}
                />
                <Bar
                  yAxisId="hours"
                  dataKey="totalHours"
                  fill="#1DB954"
                  fillOpacity={0.8}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="disc"
                  type="monotone"
                  dataKey="discoveryRatePct"
                  stroke="#F59E0B"
                  strokeWidth={2.2}
                  dot={{ r: 3, fill: '#F59E0B' }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Full Rank Drift Classification Ledger */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-100">Artist Rank-Drift Ledger</h3>
          <div className="inline-flex items-center p-1 bg-[#0B0E11] border border-slate-800 rounded-md self-start">
            {(['all', 'Rising', 'Evergreen Anchor', 'Decaying'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setDriftFilter(status)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  driftFilter === status
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {status === 'all' ? 'All' : status}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                <th className="py-2.5 pl-5 pr-2">Artist</th>
                <th className="py-2.5 px-2">Trajectory Status</th>
                <th className="py-2.5 px-2 text-right">Long Term</th>
                <th className="py-2.5 px-2 text-right">Medium Term</th>
                <th className="py-2.5 px-2 text-right">Short Term</th>
                <th className="py-2.5 pl-2 pr-5 text-right">Net Drift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50 text-xs">
              {filteredArtists.slice(0, 25).map((a) => (
                <tr key={a.name} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 pl-5 pr-2">
                    <button
                      type="button"
                      onClick={() => onSelectArtist(a.name)}
                      className="font-medium text-slate-100 hover:text-[#1DB954] transition-colors text-left"
                    >
                      {a.name}
                    </button>
                    {a.sublabel && (
                      <span className="text-[11px] text-slate-500 ml-2">· {a.sublabel}</span>
                    )}
                  </td>
                  <td className={`py-2.5 px-2 font-medium ${driftTone(a.classification)}`}>
                    {a.classification}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                    {a.longRank ? `#${a.longRank}` : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                    {a.mediumRank ? `#${a.mediumRank}` : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-100">
                    {a.shortRank ? `#${a.shortRank}` : '—'}
                  </td>
                  <td
                    className={`py-2.5 pl-2 pr-5 text-right font-mono tabular-nums font-medium ${
                      a.deltaLongToShort === null
                        ? 'text-slate-500'
                        : a.deltaLongToShort > 0
                          ? 'text-[#1DB954]'
                          : a.deltaLongToShort < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                    }`}
                  >
                    {a.deltaLongToShort === null
                      ? a.shortRank
                        ? 'New'
                        : 'Exited'
                      : a.deltaLongToShort > 0
                        ? `+${a.deltaLongToShort}`
                        : String(a.deltaLongToShort)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
