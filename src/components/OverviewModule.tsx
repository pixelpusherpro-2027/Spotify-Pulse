import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import type { AnalyticsBundle, IngestionMode, TrackStat } from '../analytics/types';
import { KpiRibbon } from './KpiRibbon';
import { LibraryAnalyticsSection } from './LibraryAnalyticsSection';
import {
  computeNextVisibleLimit,
  DEFAULT_VISIBLE_LIMIT,
  TablePaginationFooter,
} from './TablePaginationFooter';

interface OverviewModuleProps {
  bundle: AnalyticsBundle;
  ingestionMode: IngestionMode;
  resetKey: string;
  selectedArtist: string | null;
  onSelectArtist: (artist: string | null) => void;
}

interface ScatterTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: TrackStat }>;
  isApiMode?: boolean;
}

function BivariateTooltip({ active, payload, isApiMode }: ScatterTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item || !item.trackName) return null;

  const tagLabel =
    item.outlierType === 'short-repeat'
      ? 'Short High-Repeat Outlier'
      : item.outlierType === 'long-immersion'
        ? 'Long-Form Immersion Outlier'
        : 'Core Rotation';

  return (
    <div className="bg-[#0F1318] border border-slate-700 rounded-md p-3 text-xs shadow-lg max-w-xs">
      <div className="font-medium text-slate-100 truncate">{item.trackName}</div>
      <div className="text-slate-400 truncate mb-2">
        {item.artistName} · {tagLabel}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums text-[11px]">
        <span className="text-slate-400">{isApiMode ? 'Library Items:' : 'Play Count:'}</span>
        <span className="text-right text-slate-100">{item.playCount}</span>
        <span className="text-slate-400">{isApiMode ? 'Runtime:' : 'Total Minutes:'}</span>
        <span className="text-right text-[#1DB954]">{item.totalMinutes} min</span>
        <span className="text-slate-400">{isApiMode ? 'Avg Duration:' : 'Avg / Play:'}</span>
        <span className="text-right text-slate-200">{item.avgMinutesPerPlay} min</span>
        <span className="text-slate-400">Residual:</span>
        <span className="text-right text-slate-200">
          {item.residualMinutes >= 0 ? '+' : ''}
          {item.residualMinutes} min
        </span>
      </div>
    </div>
  );
}

export function OverviewModule({
  bundle,
  ingestionMode,
  resetKey,
  selectedArtist,
  onSelectArtist,
}: OverviewModuleProps) {
  const { bivariate, concentration, kpis, hasHistoryTelemetry } = bundle;
  const isApiMode = ingestionMode === 'api';

  const [artistsLimit, setArtistsLimit] = useState(DEFAULT_VISIBLE_LIMIT);
  const [tracksLimit, setTracksLimit] = useState(DEFAULT_VISIBLE_LIMIT);

  // Reset pagination back to 10 whenever mode, time window, sort order, or filters change
  useEffect(() => {
    setArtistsLimit(DEFAULT_VISIBLE_LIMIT);
    setTracksLimit(DEFAULT_VISIBLE_LIMIT);
  }, [resetKey]);

  const corePoints = bivariate.tracks.filter((t) => t.outlierType === 'core');
  const shortOutliers = bivariate.tracks.filter((t) => t.outlierType === 'short-repeat');
  const longOutliers = bivariate.tracks.filter((t) => t.outlierType === 'long-immersion');

  const totalArtistsCount = concentration.allArtists.length;
  const totalTracksCount = bivariate.tracks.length;
  const visibleArtists = concentration.allArtists.slice(0, artistsLimit);
  const visibleTracks = bivariate.tracks.slice(0, tracksLimit);

  return (
    <div className="space-y-6">
      <KpiRibbon
        kpis={kpis}
        hasHistoryTelemetry={hasHistoryTelemetry}
        ingestionMode={ingestionMode}
      />

      {/* Full-Library Analytics immediately visible in Live API (Mode A) */}
      {!hasHistoryTelemetry && bundle.libraryAnalytics && (
        <LibraryAnalyticsSection
          library={bundle.libraryAnalytics}
          onSelectArtist={(artist) => onSelectArtist(artist)}
        />
      )}

      {/* Module 3: Frequency vs. Depth Bivariate Analysis */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-800/70">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Frequency vs. Depth Bivariate Regression
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {isApiMode
                ? 'Track catalog occurrences plotted against summed track duration with ordinary least squares trendline.'
                : 'Track play count plotted against cumulative listening minutes with ordinary least squares trendline.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-slate-300">
            <span>
              Pearson r = <strong className="text-[#1DB954]">{bivariate.pearsonR}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-700">/</span>
            <span>
              R² = <strong className="text-slate-100">{bivariate.rSquared}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-700">/</span>
            <span>
              Slope ={' '}
              <strong className="text-cyan-400">
                {bivariate.slope} {isApiMode ? 'min/item' : 'min/play'}
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-5">
          <div className="xl:col-span-8">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400 mb-3">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1DB954]/80 inline-block shrink-0" />
                Core Rotation
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block shrink-0" />
                Short High-Repeat
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block shrink-0" />
                Long-Form Immersion
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-4 h-0.5 bg-slate-400 inline-block shrink-0" />
                OLS Regression
              </span>
            </div>

            {bivariate.tracks.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-sm text-slate-500">
                No tracks available in the selected filter range.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart margin={{ top: 10, right: 16, bottom: 20, left: 4 }}>
                    <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      dataKey="playCount"
                      name={isApiMode ? 'Library Items' : 'Play Count'}
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      label={{
                        value: isApiMode ? 'Library Items (x)' : 'Play Count (x)',
                        position: 'insideBottom',
                        offset: -10,
                        fill: '#94A3B8',
                        fontSize: 11,
                      }}
                    />
                    <YAxis
                      type="number"
                      dataKey="totalMinutes"
                      name={isApiMode ? 'Runtime Minutes' : 'Total Minutes'}
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      label={{
                        value: isApiMode ? 'Runtime Minutes (y)' : 'Total Minutes (y)',
                        angle: -90,
                        position: 'insideLeft',
                        fill: '#94A3B8',
                        fontSize: 11,
                      }}
                    />
                    <ZAxis range={[36, 36]} />
                    <Tooltip
                      content={<BivariateTooltip isApiMode={isApiMode} />}
                      cursor={{ strokeDasharray: '3 3', stroke: '#475569' }}
                    />
                    <Scatter name="Core Rotation" data={corePoints} fill="#1DB954" fillOpacity={0.65} isAnimationActive={false} />
                    <Scatter name="Short High-Repeat" data={shortOutliers} fill="#F59E0B" fillOpacity={0.95} isAnimationActive={false} />
                    <Scatter name="Long-Form Immersion" data={longOutliers} fill="#06B6D4" fillOpacity={0.95} isAnimationActive={false} />
                    {bivariate.regressionLine.length === 2 && (
                      <Line
                        data={bivariate.regressionLine.map((p) => ({ playCount: p.x, regY: p.y }))}
                        dataKey="regY"
                        type="linear"
                        stroke="#94A3B8"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        dot={false}
                        activeDot={false}
                        isAnimationActive={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="xl:col-span-4 xl:border-l xl:border-slate-800/70 xl:pl-5 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-xs font-semibold text-amber-400 mb-2">
                Short High-Repeat Outliers
              </h3>
              {bivariate.shortRepeatOutliers.length === 0 ? (
                <p className="text-xs text-slate-500">No significant short-duration repeat outliers detected.</p>
              ) : (
                <ul className="divide-y divide-slate-800/60">
                  {bivariate.shortRepeatOutliers.slice(0, 4).map((t) => (
                    <li key={t.trackKey} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-200 truncate">{t.trackName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{t.artistName}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-[11px] shrink-0">
                        <div className="text-amber-400">
                          {t.playCount} {isApiMode ? 'items' : 'plays'}
                        </div>
                        <div className="text-slate-400">
                          {t.avgMinutesPerPlay} {isApiMode ? 'min/item' : 'min/play'}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-4 border-t border-slate-800/70">
              <h3 className="text-xs font-semibold text-cyan-400 mb-2">
                Long-Form Immersion Outliers
              </h3>
              {bivariate.longImmersionOutliers.length === 0 ? (
                <p className="text-xs text-slate-500">No long-form instrumental/album outliers detected.</p>
              ) : (
                <ul className="divide-y divide-slate-800/60">
                  {bivariate.longImmersionOutliers.slice(0, 4).map((t) => (
                    <li key={t.trackKey} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-200 truncate">{t.trackName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{t.artistName}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-[11px] shrink-0">
                        <div className="text-cyan-400">{t.totalMinutes} min</div>
                        <div className="text-slate-400">
                          {t.avgMinutesPerPlay} {isApiMode ? 'min/item' : 'min/play'}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Top Artists & Top Tracks Drill-Down Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section
          aria-label="Top Artists"
          className="bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-800/70 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {isApiMode ? 'Top Artists by Catalog Runtime' : 'Top Artists by Listening Time'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select any artist row to filter the entire dashboard
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
              {totalArtistsCount.toLocaleString()} total
            </span>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                  <th className="py-2.5 pl-5 pr-2 w-10">#</th>
                  <th className="py-2.5 px-2">Artist</th>
                  <th className="py-2.5 px-2 text-right">{isApiMode ? 'Runtime' : 'Hours'}</th>
                  <th className="py-2.5 px-2 text-right">{isApiMode ? 'Library Items' : 'Streams'}</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50 text-xs">
                {visibleArtists.map((artist, idx) => {
                  const isSelected = selectedArtist === artist.artistName;
                  return (
                    <tr
                      key={artist.artistName}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#1DB954]/10' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 pl-5 pr-2 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectArtist(isSelected ? null : artist.artistName)}
                          className="group inline-flex items-center gap-1.5 font-medium text-slate-100 hover:text-[#1DB954] transition-colors text-left focus-visible:outline-2 focus-visible:outline-[#1DB954] rounded"
                        >
                          <span>{artist.artistName}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#1DB954]" aria-hidden="true" />
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                        {isApiMode ? `${artist.totalHours.toFixed(1)}h` : artist.totalHours.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                        {artist.streams.toLocaleString()}
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-[#1DB954]">
                        {artist.sharePct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePaginationFooter
            visibleLimit={artistsLimit}
            totalItems={totalArtistsCount}
            onShowMore={() => setArtistsLimit((c) => computeNextVisibleLimit(c, totalArtistsCount))}
            onShowAll={() => setArtistsLimit(totalArtistsCount)}
            onCollapse={() => setArtistsLimit(DEFAULT_VISIBLE_LIMIT)}
          />
        </section>

        <section
          aria-label="Top Tracks"
          className="bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-800/70 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {isApiMode ? 'Top Tracks by Catalog Runtime' : 'Top Tracks by Cumulative Time'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isApiMode
                  ? 'Saved & playlist occurrences paired with track duration'
                  : 'Play volume paired with average completion depth'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
              {totalTracksCount.toLocaleString()} unique
            </span>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                  <th className="py-2.5 pl-5 pr-2 w-10">#</th>
                  <th className="py-2.5 px-2">Track</th>
                  <th className="py-2.5 px-2 text-right">{isApiMode ? 'Library Items' : 'Plays'}</th>
                  <th className="py-2.5 px-2 text-right">{isApiMode ? 'Runtime' : 'Minutes'}</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Skip %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50 text-xs">
                {visibleTracks.map((track, idx) => (
                  <tr key={track.trackKey} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pl-5 pr-2 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-2 max-w-[240px]">
                      <div className="font-medium text-slate-100 truncate">{track.trackName}</div>
                      <div className="text-[11px] text-slate-500 truncate">{track.artistName}</div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                      {track.playCount}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                      {isApiMode ? `${track.totalMinutes.toFixed(1)}m` : track.totalMinutes.toFixed(1)}
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-slate-400">
                      {isApiMode ? 'N/A' : `${track.skipRatePct.toFixed(0)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePaginationFooter
            visibleLimit={tracksLimit}
            totalItems={totalTracksCount}
            onShowMore={() => setTracksLimit((c) => computeNextVisibleLimit(c, totalTracksCount))}
            onShowAll={() => setTracksLimit(totalTracksCount)}
            onCollapse={() => setTracksLimit(DEFAULT_VISIBLE_LIMIT)}
          />
        </section>
      </div>
    </div>
  );
}
