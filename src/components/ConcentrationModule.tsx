import { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ConcentrationMetrics, IngestionMode } from '../analytics/types';
import {
  computeNextVisibleLimit,
  DEFAULT_VISIBLE_LIMIT,
  TablePaginationFooter,
} from './TablePaginationFooter';

interface ConcentrationModuleProps {
  concentration: ConcentrationMetrics;
  ingestionMode: IngestionMode;
  resetKey: string;
  selectedArtist: string | null;
  onSelectArtist: (artist: string | null) => void;
}

export function ConcentrationModule({
  concentration,
  ingestionMode,
  resetKey,
  selectedArtist,
  onSelectArtist,
}: ConcentrationModuleProps) {
  const isApiMode = ingestionMode === 'api';
  const [chartView, setChartView] = useState<'pareto' | 'lorenz'>('pareto');
  const [visibleLimit, setVisibleLimit] = useState(DEFAULT_VISIBLE_LIMIT);

  useEffect(() => {
    setVisibleLimit(DEFAULT_VISIBLE_LIMIT);
  }, [resetKey]);

  const paretoData = concentration.paretoTop20.map((a, idx) => ({
    rank: idx + 1,
    artistName: a.artistName,
    shortLabel: a.artistName.length > 13 ? `${a.artistName.slice(0, 12)}…` : a.artistName,
    totalHours: a.totalHours,
    cumulativeSharePct: a.cumulativeSharePct,
    sharePct: a.sharePct,
  }));

  const totalArtistsCount = concentration.allArtists.length;
  const visibleArtists = concentration.allArtists.slice(0, visibleLimit);

  return (
    <div className="space-y-6">
      {/* Concentration Metric Strip */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/70">
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">Gini Coefficient</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#1DB954] mt-1">
              {concentration.gini.toFixed(3)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              0 = uniform split · 1 = single artist
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">Herfindahl-Hirschman Index (HHI)</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-cyan-400 mt-1">
              {concentration.hhi.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {concentration.hhiClassification} · Norm {concentration.hhiNormalized.toFixed(3)}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">Top-5 Artist Concentration</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-100 mt-1">
              {concentration.top5Pct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {isApiMode ? 'Share of total catalog runtime' : 'Share of total listening hours'}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">Top-20 Artist Concentration</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-amber-400 mt-1">
              {concentration.top20Pct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Out of {concentration.allArtists.length.toLocaleString()} unique artists
            </div>
          </div>
        </div>
      </section>

      {/* Main Interactive Pareto / Lorenz Chart */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/70">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {chartView === 'pareto'
                ? 'Top Obsessions — Pareto Breakdown (Top 20)'
                : isApiMode
                  ? 'Top Obsessions — Catalog Equality Curve'
                  : 'Top Obsessions — Listening Equality Curve'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {chartView === 'pareto'
                ? isApiMode
                  ? 'Catalog runtime per artist (bars) overlaid with cumulative catalog share percentage (amber curve).'
                  : 'Listening hours per artist (bars) overlaid with cumulative catalog share percentage (amber curve).'
                : isApiMode
                  ? 'Cumulative share of artists (sorted ascending) against cumulative share of catalog runtime vs. perfect equality diagonal.'
                  : 'Cumulative share of artists (sorted ascending) against cumulative share of playtime vs. perfect equality diagonal.'}
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-[#0B0E11] border border-slate-800 rounded-md self-start shrink-0">
            <button
              type="button"
              onClick={() => setChartView('pareto')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartView === 'pareto'
                  ? 'bg-[#1DB954] text-[#08110B]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Pareto Top-20
            </button>
            <button
              type="button"
              onClick={() => setChartView('lorenz')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartView === 'lorenz'
                  ? 'bg-[#1DB954] text-[#08110B]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Lorenz Curve
            </button>
          </div>
        </div>

        <div className="h-80 w-full pt-5">
          {chartView === 'pareto' ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={paretoData} margin={{ top: 10, right: 16, bottom: 48, left: 4 }}>
                <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#64748B"
                  angle={-35}
                  textAnchor="end"
                  interval={0}
                  height={60}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                />
                <YAxis
                  yAxisId="hours"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  label={{
                    value: isApiMode ? 'Runtime (hrs)' : 'Hours',
                    angle: -90,
                    position: 'insideLeft',
                    fill: '#94A3B8',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  yAxisId="cum"
                  orientation="right"
                  domain={[0, 100]}
                  stroke="#64748B"
                  tickFormatter={(v) => `${v}%`}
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
                    if (name === 'cumulativeSharePct') return [`${num.toFixed(1)}%`, 'Cumulative Share'];
                    return [`${num.toFixed(2)} hrs`, isApiMode ? 'Catalog Runtime' : 'Listening Hours'];
                  }}
                  labelFormatter={(_label, payload) => payload?.[0]?.payload?.artistName ?? ''}
                />
                <Bar
                  yAxisId="hours"
                  dataKey="totalHours"
                  fill="#1DB954"
                  radius={[3, 3, 0, 0]}
                  barSize={22}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="cum"
                  type="monotone"
                  dataKey="cumulativeSharePct"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#F59E0B' }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={concentration.lorenzCurve}
                margin={{ top: 10, right: 20, bottom: 24, left: 8 }}
              >
                <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" />
                <XAxis
                  dataKey="artistPct"
                  type="number"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  label={{
                    value: 'Cumulative % of Artists (Lowest to Highest)',
                    position: 'insideBottom',
                    offset: -14,
                    fill: '#94A3B8',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  label={{
                    value: isApiMode ? 'Cumulative % of Runtime' : 'Cumulative % of Playtime',
                    angle: -90,
                    position: 'insideLeft',
                    fill: '#94A3B8',
                    fontSize: 11,
                  }}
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
                    return [
                      `${num.toFixed(1)}%`,
                      name === 'equalityPct'
                        ? 'Line of Equality'
                        : isApiMode
                          ? 'Catalog Runtime Share'
                          : 'Actual Playtime Share',
                    ];
                  }}
                  labelFormatter={(v) => `Bottom ${v}% of Artists`}
                />
                <Line
                  type="linear"
                  dataKey="equalityPct"
                  stroke="#64748B"
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                  dot={false}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="playtimePct"
                  stroke="#1DB954"
                  strokeWidth={2.5}
                  fill="#1DB954"
                  fillOpacity={0.14}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Top Obsessions Breakdown Ledger with Incremental Load More (+10) */}
      <section
        aria-label="Top Obsessions Breakdown"
        className="bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-800/70 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Top Obsessions Breakdown</h3>
          <span className="text-xs text-slate-500">Click an artist to drill down</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                <th className="py-2.5 pl-5 pr-2 w-10">#</th>
                <th className="py-2.5 px-2">Artist</th>
                <th className="py-2.5 px-2 text-right">{isApiMode ? 'Runtime' : 'Hours'}</th>
                <th className="py-2.5 px-2 text-right">{isApiMode ? 'Library Items' : 'Streams'}</th>
                <th className="py-2.5 px-2 text-right">Unique Tracks</th>
                <th className="py-2.5 px-2 text-right">Share %</th>
                <th className="py-2.5 px-2 text-right">Cumulative %</th>
                <th className="py-2.5 pl-2 pr-5 text-right">Skip Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50 text-xs">
              {visibleArtists.map((a, idx) => {
                const isSelected = selectedArtist === a.artistName;
                return (
                  <tr
                    key={a.artistName}
                    className={isSelected ? 'bg-[#1DB954]/10' : 'hover:bg-slate-800/40 transition-colors'}
                  >
                    <td className="py-2.5 pl-5 pr-2 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-2">
                      <button
                        type="button"
                        onClick={() => onSelectArtist(isSelected ? null : a.artistName)}
                        className="font-medium text-slate-100 hover:text-[#1DB954] transition-colors text-left"
                      >
                        {a.artistName}
                      </button>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                      {isApiMode ? `${a.totalHours.toFixed(2)}h` : a.totalHours.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                      {a.streams.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                      {a.uniqueTracks}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#1DB954]">
                      {a.sharePct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-400">
                      {a.cumulativeSharePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-slate-400">
                      {isApiMode ? 'N/A' : `${a.skipRatePct.toFixed(1)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <TablePaginationFooter
          visibleLimit={visibleLimit}
          totalItems={totalArtistsCount}
          onShowMore={() => setVisibleLimit((c) => computeNextVisibleLimit(c, totalArtistsCount))}
          onShowAll={() => setVisibleLimit(totalArtistsCount)}
          onCollapse={() => setVisibleLimit(DEFAULT_VISIBLE_LIMIT)}
        />
      </section>
    </div>
  );
}
