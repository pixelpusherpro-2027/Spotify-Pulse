import { useState } from 'react';
import type { CadenceSessionMetrics, HeatmapCell } from '../analytics/types';

interface CadenceSessionsModuleProps {
  cadence: CadenceSessionMetrics | null;
  onSelectArtist: (artist: string) => void;
  onSwitchToJson: () => void;
  onLoadDemo: () => void;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function getHeatColor(intensity: number): string {
  if (intensity <= 0.01) return 'bg-[#161B22] border-slate-800/50';
  if (intensity < 0.2) return 'bg-[#1DB954]/15 border-[#1DB954]/20';
  if (intensity < 0.4) return 'bg-[#1DB954]/30 border-[#1DB954]/30';
  if (intensity < 0.65) return 'bg-[#1DB954]/55 border-[#1DB954]/50';
  if (intensity < 0.85) return 'bg-[#1DB954]/80 border-[#1DB954]/70';
  return 'bg-[#1DB954] border-[#4ADE80]';
}

export function CadenceSessionsModule({
  cadence,
  onSelectArtist,
  onSwitchToJson,
  onLoadDemo,
}: CadenceSessionsModuleProps) {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  if (!cadence) {
    return (
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-8 text-center space-y-4">
        <div className="text-xs font-mono text-amber-400">Deep Dive Telemetry Required</div>
        <h2 className="text-lg font-semibold text-slate-100">
          Daily Habits Requires Extended Streaming History JSON
        </h2>
        <p className="text-sm text-slate-400 max-w-xl mx-auto">
          The 7×24 circadian heatmap, 30-minute gap sessionization engine, and consecutive micro-loop detector require
          timestamped play logs from <code className="font-mono text-slate-300">Streaming_History_Audio_*.json</code>.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onSwitchToJson}
            className="px-4 py-2 text-xs font-medium bg-[#1DB954] text-[#08110B] rounded-md hover:bg-[#1ed760] transition-colors whitespace-nowrap"
          >
            Upload Streaming JSON
          </button>
          <button
            type="button"
            onClick={onLoadDemo}
            className="px-4 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            Load Synthetic Demo Data
          </button>
        </div>
      </section>
    );
  }

  const cellMap = new Map<string, HeatmapCell>();
  for (const cell of cadence.heatmap) {
    cellMap.set(`${cell.dayIndex}-${cell.hour}`, cell);
  }

  return (
    <div className="space-y-6">
      {/* Session Architecture Metric Strip */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/70">
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Total Sessions</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-100 mt-1">
              {cadence.totalSessions.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">&gt;30 min inactivity split</div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Median Session Length</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-[#1DB954] mt-1">
              {cadence.medianSessionMinutes} min
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Mean {cadence.meanSessionMinutes}m · Max {cadence.longestSessionMinutes}m
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Tracks / Session</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-cyan-400 mt-1">
              {cadence.medianTracksPerSession}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Mean {cadence.meanTracksPerSession} tracks
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Peak Circadian Slot</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-amber-400 mt-1">
              {cadence.peakDay} {String(cadence.peakHour).padStart(2, '0')}:00
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {cadence.maxCellMinutes.toFixed(0)} cumulative mins
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-400">Micro-Loop Clusters</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-slate-100 mt-1">
              {cadence.microLoops.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              ≥3 consecutive plays in session
            </div>
          </div>
        </div>
      </section>

      {/* 7x24 Circadian Heatmap */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-800/70">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Daily Habits — 7×24 Listening Heatmap (Local Time)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Intensity encodes total listening minutes across day of week and hour of day. Hover any cell to inspect.
            </p>
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-300 min-h-[20px] shrink-0">
            {hoveredCell ? (
              <span>
                <strong className="text-[#1DB954]">
                  {hoveredCell.dayLabel} {String(hoveredCell.hour).padStart(2, '0')}:00
                </strong>{' '}
                · {hoveredCell.minutes.toFixed(1)} min · {hoveredCell.streams} streams
              </span>
            ) : (
              <span className="text-slate-500">
                Weekday {cadence.weekdayAvgMinutes}m/d · Weekend {cadence.weekendAvgMinutes}m/d
              </span>
            )}
          </div>
        </div>

        <div className="pt-5 overflow-x-auto">
          <div className="min-w-[680px]">
            {/* Hour Header Row */}
            <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 mb-1.5">
              <div />
              {HOURS.map((h) => (
                <div
                  key={h}
                  className="text-center font-mono tabular-nums text-[10px] text-slate-500"
                >
                  {h % 2 === 0 ? String(h).padStart(2, '0') : ''}
                </div>
              ))}
            </div>

            {/* 7 Day Rows */}
            <div className="space-y-1">
              {DAYS.map((dayLabel, dayIdx) => (
                <div
                  key={dayLabel}
                  className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 items-center"
                >
                  <div className="text-xs font-mono text-slate-400 pr-2 text-right">{dayLabel}</div>
                  {HOURS.map((hour) => {
                    const cell = cellMap.get(`${dayIdx}-${hour}`);
                    const intensity = cell?.intensity ?? 0;
                    return (
                      <button
                        key={hour}
                        type="button"
                        onMouseEnter={() => cell && setHoveredCell(cell)}
                        onFocus={() => cell && setHoveredCell(cell)}
                        aria-label={`${dayLabel} ${String(hour).padStart(2, '0')}:00 — ${cell?.minutes ?? 0} minutes, ${cell?.streams ?? 0} streams`}
                        className={`h-7 rounded-[3px] border transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-white ${getHeatColor(
                          intensity
                        )}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Scale & Weekday/Weekend Summary */}
            <div className="flex flex-wrap items-center justify-between gap-4 mt-4 pt-4 border-t border-slate-800/70 text-xs">
              <div className="flex items-center gap-4 text-slate-400 font-mono tabular-nums">
                <span>
                  Weekday Share: <strong className="text-slate-200">{cadence.weekdaySharePct}%</strong>
                </span>
                <span aria-hidden="true" className="text-slate-700">·</span>
                <span>
                  Weekend Share: <strong className="text-cyan-400">{cadence.weekendSharePct}%</strong>
                </span>
                <span aria-hidden="true" className="text-slate-700">·</span>
                <span>
                  Late-Night Share: <strong className="text-amber-400">{cadence.lateNightSharePct}%</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>Low</span>
                <span className="w-3.5 h-3.5 rounded-[2px] bg-[#161B22] border border-slate-800" />
                <span className="w-3.5 h-3.5 rounded-[2px] bg-[#1DB954]/25" />
                <span className="w-3.5 h-3.5 rounded-[2px] bg-[#1DB954]/55" />
                <span className="w-3.5 h-3.5 rounded-[2px] bg-[#1DB954]/80" />
                <span className="w-3.5 h-3.5 rounded-[2px] bg-[#1DB954]" />
                <span>Peak ({cadence.maxCellMinutes.toFixed(0)}m)</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Session Architecture & Micro-Loop Detector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Shuffle Ratio & Platform Mix */}
        <section className="xl:col-span-4 bg-[#12161C] border border-slate-800/80 rounded-lg p-5 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Playback Mode Split</h3>
            <p className="text-xs text-slate-500 mt-0.5">Sequential album/playlist playback vs. Shuffle</p>
            <div className="mt-4">
              <div className="flex justify-between text-xs font-mono tabular-nums mb-1.5">
                <span className="text-[#1DB954]">Sequential {cadence.sequentialPct}%</span>
                <span className="text-amber-400">Shuffle {cadence.shufflePct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-sm overflow-hidden bg-slate-800 flex">
                <div
                  className="bg-[#1DB954] h-full"
                  style={{ width: `${cadence.sequentialPct}%` }}
                />
                <div
                  className="bg-amber-400 h-full"
                  style={{ width: `${cadence.shufflePct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/70">
            <h3 className="text-sm font-semibold text-slate-100 mb-3">Device &amp; Platform Mix</h3>
            <div className="space-y-3">
              {cadence.platforms.slice(0, 6).map((p) => (
                <div key={p.platform} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 truncate">{p.platform}</span>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      {p.hours} hrs · {p.sharePct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800/80 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-cyan-400/80"
                      style={{ width: `${Math.min(100, p.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Micro-Loop / Reference Listening Detector */}
        <section className="xl:col-span-8 bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/70 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Micro-Loop &amp; Reference Listening Detector
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Clusters where the exact same track played ≥ 3 times consecutively inside a single session
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-400 shrink-0">
              {cadence.microLoops.length} clusters
            </span>
          </div>

          {cadence.microLoops.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No consecutive ≥3-play micro-loop clusters detected in the current filter window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                    <th className="py-2.5 pl-5 pr-2">Track / Artist</th>
                    <th className="py-2.5 px-2">Pattern</th>
                    <th className="py-2.5 px-2 text-right">Consecutive</th>
                    <th className="py-2.5 px-2 text-right">Cluster Mins</th>
                    <th className="py-2.5 pl-2 pr-5 text-right">Session Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50 text-xs">
                  {cadence.microLoops.slice(0, 15).map((loop) => (
                    <tr key={loop.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 pl-5 pr-2 max-w-[260px]">
                        <div className="font-medium text-slate-100 truncate">{loop.trackName}</div>
                        <button
                          type="button"
                          onClick={() => onSelectArtist(loop.artistName)}
                          className="text-[11px] text-slate-400 hover:text-[#1DB954] transition-colors truncate"
                        >
                          {loop.artistName}
                        </button>
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`text-xs font-medium ${
                            loop.tag === 'Mix Reference'
                              ? 'text-amber-400'
                              : loop.tag === 'Study Anchor'
                                ? 'text-cyan-400'
                                : 'text-[#1DB954]'
                          }`}
                        >
                          {loop.tag}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-100">
                        {loop.repeatCount}×
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {loop.totalMinutes.toFixed(1)} min
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-slate-400">
                        {new Date(loop.startedAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
