import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import type {
  ArtistCatalogDepthEntry,
  CatalogDriftStatus,
  LibraryAnalyticsMetrics,
} from '../analytics/types';

interface LibraryAnalyticsSectionProps {
  library: LibraryAnalyticsMetrics;
  onSelectArtist: (artist: string) => void;
}

const DRIFT_COLORS: Record<CatalogDriftStatus, string> = {
  Rising: '#1DB954',
  'Evergreen Anchor': '#06B6D4',
  Decaying: '#F43F5E',
  Stable: '#A78BFA',
  'Outside Top 50': '#64748B',
};

interface DepthTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ArtistCatalogDepthEntry }>;
}

function CatalogDepthTooltip({ active, payload }: DepthTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-[#0F1318] border border-slate-700 rounded-md p-3 text-xs shadow-lg max-w-xs">
      <div className="font-medium text-slate-100">{item.artistName}</div>
      <div className="text-slate-400 mt-0.5 mb-2 flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-full inline-block shrink-0"
          style={{ backgroundColor: DRIFT_COLORS[item.driftStatus] }}
        />
        <span>{item.driftStatus}</span>
        {item.isFollowed && <span className="text-cyan-400">· Followed</span>}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums text-[11px]">
        <span className="text-slate-400">Saved Tracks:</span>
        <span className="text-right text-[#1DB954]">{item.savedTrackCount}</span>
        <span className="text-slate-400">Total Library Tracks:</span>
        <span className="text-right text-slate-200">{item.totalLibraryTracks}</span>
        <span className="text-slate-400">Top-50 Ranks (L/M/S):</span>
        <span className="text-right text-slate-300">
          {item.longRank ? `#${item.longRank}` : '—'} / {item.mediumRank ? `#${item.mediumRank}` : '—'} /{' '}
          {item.shortRank ? `#${item.shortRank}` : '—'}
        </span>
      </div>
    </div>
  );
}

export function LibraryAnalyticsSection({
  library,
  onSelectArtist,
}: LibraryAnalyticsSectionProps) {
  const [granularity, setGranularity] = useState<'monthly' | 'yearly'>(() =>
    library.curationVelocityMonthly.length > 36 ? 'yearly' : 'monthly'
  );
  const [depthFilter, setDepthFilter] = useState<'all' | 'top50' | 'outside'>('all');

  const velocitySeries =
    granularity === 'monthly'
      ? library.curationVelocityMonthly
      : library.curationVelocityYearly;

  const filteredDepth = library.artistCatalogDepth
    .filter((entry) => {
      if (depthFilter === 'top50') return entry.driftStatus !== 'Outside Top 50';
      if (depthFilter === 'outside') return entry.driftStatus === 'Outside Top 50';
      return true;
    })
    .slice(0, 12);

  const syncedLabel = (() => {
    const ms = Date.parse(library.lastSyncedAt);
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  })();

  return (
    <div className="space-y-6">
      {/* Deduplicated Full-Library Footprint Strip */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg">
        <div className="px-5 py-3 border-b border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-200">
            Full-Library Deduplicated Footprint (Saved Tracks + Albums + Owned Playlists)
          </div>
          {syncedLabel && (
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              Synced {syncedLabel}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-800/70">
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Unique Tracks</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-100 mt-1">
              {library.deduplicatedUniqueTracks.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {library.savedTracksCount.toLocaleString()} liked + {library.playlistTracksCount.toLocaleString()} playlist items
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Unique Artists</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-[#1DB954] mt-1">
              {library.deduplicatedUniqueArtists.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Across saved catalog &amp; playlists
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Unique Albums</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-cyan-400 mt-1">
              {library.deduplicatedUniqueAlbums.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {library.savedAlbumsCount.toLocaleString()} saved full albums
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Owned / Collab Playlists</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-amber-400 mt-1">
              {library.ownedPlaylistsCount.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {library.playlistTracksCount.toLocaleString()} indexed track entries
            </div>
          </div>

          <div className="p-4 col-span-2 md:col-span-1">
            <div className="text-xs font-medium text-slate-400">Followed Artists</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-100 mt-1">
              {library.followedArtistsCount.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {library.followedInTop50Count} in Top-50 ({library.followedInTop50Pct}%)
            </div>
          </div>
        </div>
      </section>

      {/* Curation Velocity & Artist Catalog Depth */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Curation Velocity Time-Series */}
        <section className="xl:col-span-6 bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
          <div className="pb-4 border-b border-slate-800/70 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Curation Velocity</h2>
              <p className="text-xs text-slate-400 mt-1">
                Tracks added over time via <code className="font-mono text-slate-300">added_at</code> timestamps.
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 bg-[#0B0E11] border border-slate-800 rounded-md self-start shrink-0">
              {(['monthly', 'yearly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    granularity === g
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {g === 'monthly' ? 'Monthly' : 'Yearly'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-2 text-[11px] font-mono tabular-nums text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1DB954] inline-block" />
                Saved Tracks
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500 inline-block" />
                Playlist Adds
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 bg-amber-400 inline-block" />
                Cumulative Saved
              </span>
            </div>
            <div>
              Avg: <strong className="text-slate-200">{library.avgMonthlyAdditions}/mo</strong>
              {library.peakCurationMonth && (
                <>
                  {' · '}Peak:{' '}
                  <strong className="text-[#1DB954]">
                    {library.peakCurationMonth.label} ({library.peakCurationMonth.count})
                  </strong>
                </>
              )}
            </div>
          </div>

          {velocitySeries.length === 0 ? (
            <div className="h-80 flex items-center justify-center text-xs text-slate-500 text-center px-6">
              No dated library additions (<code className="font-mono mx-1">added_at</code>) found in the synced dataset.
            </div>
          ) : (
            <div className="h-80 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={velocitySeries}
                  margin={{ top: 8, right: 12, bottom: 8, left: 0 }}
                >
                  <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#64748B"
                    minTickGap={18}
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    yAxisId="adds"
                    stroke="#64748B"
                    allowDecimals={false}
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    yAxisId="cum"
                    orientation="right"
                    stroke="#64748B"
                    allowDecimals={false}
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
                      const num = Number(value ?? 0).toLocaleString();
                      if (name === 'savedTracksAdded') return [num, 'Saved Tracks Added'];
                      if (name === 'playlistTracksAdded') return [num, 'Playlist Items Added'];
                      return [num, 'Cumulative Saved'];
                    }}
                  />
                  <Bar
                    yAxisId="adds"
                    dataKey="savedTracksAdded"
                    stackId="adds"
                    fill="#1DB954"
                    fillOpacity={0.85}
                    maxBarSize={26}
                    isAnimationActive={false}
                  />
                  <Bar
                    yAxisId="adds"
                    dataKey="playlistTracksAdded"
                    stackId="adds"
                    fill="#06B6D4"
                    fillOpacity={0.85}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={26}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="cum"
                    type="monotone"
                    dataKey="cumulativeSaved"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Artist Catalog Depth vs Top-50 Rank Drift */}
        <section className="xl:col-span-6 bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
          <div className="pb-4 border-b border-slate-800/70 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Artist Catalog Depth vs. Top-50 Drift
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Saved track count per artist color-coded by Top-50 rank-drift status.
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 bg-[#0B0E11] border border-slate-800 rounded-md self-start shrink-0">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'top50', label: 'Top 50' },
                  { id: 'outside', label: 'Outside 50' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDepthFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    depthFilter === tab.id
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-400 pt-3 pb-2">
            {(
              ['Rising', 'Evergreen Anchor', 'Decaying', 'Stable', 'Outside Top 50'] as const
            ).map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                  style={{ backgroundColor: DRIFT_COLORS[status] }}
                />
                {status}
              </span>
            ))}
          </div>

          {filteredDepth.length === 0 ? (
            <div className="h-80 flex items-center justify-center text-xs text-slate-500 text-center px-6">
              No artists match this catalog depth filter.
            </div>
          ) : (
            <div className="h-80 w-full pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredDepth}
                  layout="vertical"
                  margin={{ top: 4, right: 20, bottom: 4, left: 4 }}
                >
                  <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="artistName"
                    interval={0}
                    width={126}
                    stroke="#64748B"
                    tick={{ fill: '#CBD5E1', fontSize: 11 }}
                  />
                  <Tooltip
                    content={<CatalogDepthTooltip />}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  />
                  <Bar
                    dataKey="savedTrackCount"
                    radius={[0, 3, 3, 0]}
                    maxBarSize={16}
                    isAnimationActive={false}
                  >
                    {filteredDepth.map((entry) => (
                      <Cell key={entry.artistName} fill={DRIFT_COLORS[entry.driftStatus]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {library.deepArchiveOutsideTop50.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800/70">
              <div className="flex items-center justify-between text-[11px] mb-2">
                <span className="font-semibold text-slate-300">
                  Deep Archive Leaders (High Saved Depth, Outside Current Top 50)
                </span>
                <span className="font-mono text-slate-500">Click to filter</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {library.deepArchiveOutsideTop50.slice(0, 5).map((a) => (
                  <button
                    key={a.artistName}
                    type="button"
                    onClick={() => onSelectArtist(a.artistName)}
                    className="inline-flex items-center gap-1 text-slate-300 hover:text-[#1DB954] transition-colors"
                  >
                    <span className="font-medium">{a.artistName}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      ({a.savedTrackCount} saved)
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-slate-500" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
