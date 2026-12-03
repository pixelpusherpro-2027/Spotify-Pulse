import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SkipSurvivalMetrics } from '../analytics/types';

interface SkipSurvivalModuleProps {
  skipSurvival: SkipSurvivalMetrics | null;
  onSwitchToJson: () => void;
  onLoadDemo: () => void;
}

export function SkipSurvivalModule({
  skipSurvival,
  onSwitchToJson,
  onLoadDemo,
}: SkipSurvivalModuleProps) {
  if (!skipSurvival) {
    return (
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-8 text-center space-y-4">
        <div className="text-xs font-mono text-amber-400">Deep Dive Telemetry Required</div>
        <h2 className="text-lg font-semibold text-slate-100">
          Skip vs. Stick Requires Extended Streaming History JSON
        </h2>
        <p className="text-sm text-slate-400 max-w-xl mx-auto">
          The live Spotify Web API does not expose playback stop timestamps, skip flags, or start triggers
          (<code className="font-mono text-slate-300">reason_start</code> / <code className="font-mono text-slate-300">shuffle</code>).
          Upload your <code className="font-mono text-slate-300">Streaming_History_Audio_*.json</code> archive or load the synthetic demo dataset.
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

  return (
    <div className="space-y-6">
      {/* Survival Checkpoints Ribbon */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/70">
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">30s Qualification Survival</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#1DB954] mt-1">
              {skipSurvival.survivalAt30sPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Probability track passes Spotify 30s gate
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">60s Survival Probability</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-cyan-400 mt-1">
              {skipSurvival.survivalAt60sPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Un-skipped past first chorus mark
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">180s Survival Probability</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-100 mt-1">
              {skipSurvival.survivalAt180sPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Sustained retention through 3-min mark
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-400">Overall Skip Rate</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-amber-400 mt-1">
              {skipSurvival.overallSkipRatePct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {skipSurvival.medianSurvivalSeconds !== null
                ? `Median survival: ${skipSurvival.medianSurvivalSeconds}s`
                : 'Median survival > 300s (high completion)'}
            </div>
          </div>
        </div>
      </section>

      {/* Kaplan-Meier Step Curve */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-800/70">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Skip vs. Stick — Track Survival Curve (0s – 300s)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Non-parametric product-limit probability that a track continues un-skipped across elapsed playback seconds.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-amber-400">
            Vertical marker: 30s Spotify stream threshold
          </div>
        </div>

        <div className="h-80 w-full pt-5">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={skipSurvival.curve} margin={{ top: 16, right: 24, bottom: 24, left: 8 }}>
              <CartesianGrid stroke="#1E2633" strokeDasharray="3 3" />
              <XAxis
                dataKey="second"
                type="number"
                domain={[0, 300]}
                ticks={[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300]}
                tickFormatter={(s) => `${s}s`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                label={{
                  value: 'Elapsed Playback Time (Seconds)',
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
                  value: 'Survival Probability S(t)',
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
                formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, 'Survival S(t)']}
                labelFormatter={(sec) => `Elapsed: ${sec}s`}
              />
              <ReferenceLine
                x={30}
                stroke="#F59E0B"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                label={{
                  value: `30s Gate (${skipSurvival.survivalAt30sPct}%)`,
                  position: 'top',
                  fill: '#F59E0B',
                  fontSize: 11,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Line
                type="stepAfter"
                dataKey="survivalPct"
                stroke="#1DB954"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4, fill: '#1DB954' }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Algorithmic vs Self-Directed Friction Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/70">
            <h3 className="text-sm font-semibold text-slate-100">
              Algorithmic vs. Self-Directed Friction by Start Trigger
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Comparing skip rates, sub-30s bounce rates, and median listen duration across <code className="font-mono text-slate-400">reason_start</code>
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                  <th className="py-2.5 pl-5 pr-2">Playback Trigger</th>
                  <th className="py-2.5 px-2 text-right">Streams</th>
                  <th className="py-2.5 px-2 text-right">Share</th>
                  <th className="py-2.5 px-2 text-right">Skip Rate</th>
                  <th className="py-2.5 px-2 text-right">&lt;30s Bounce</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Median Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50 text-xs">
                {skipSurvival.reasonStartTable.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pl-5 pr-2 font-medium text-slate-200">{row.label}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                      {row.streams.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                      {row.sharePct.toFixed(1)}%
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${
                        row.skipRatePct >= 35
                          ? 'text-rose-400'
                          : row.skipRatePct >= 20
                            ? 'text-amber-400'
                            : 'text-[#1DB954]'
                      }`}
                    >
                      {row.skipRatePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                      {row.bounceRatePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-cyan-400">
                      {row.medianSeconds}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 bg-[#12161C] border border-slate-800/80 rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-800/70">
            <h3 className="text-sm font-semibold text-slate-100">Shuffle vs. Sequential Friction</h3>
            <p className="text-xs text-slate-500 mt-0.5">Intentional sequencing vs. randomized playback</p>
          </div>
          <div className="divide-y divide-slate-800/70 flex-1">
            {skipSurvival.shuffleComparison.map((row) => (
              <div key={row.key} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-100">{row.label}</span>
                  <span className="font-mono tabular-nums text-xs text-slate-400">
                    {row.streams.toLocaleString()} streams ({row.sharePct}%)
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3 font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">Skip Rate</div>
                    <div className={`text-base font-semibold ${row.key === 'shuffled' ? 'text-amber-400' : 'text-[#1DB954]'}`}>
                      {row.skipRatePct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">&lt;30s Bounce</div>
                    <div className="text-base font-semibold text-slate-200">{row.bounceRatePct.toFixed(1)}%</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">Median</div>
                    <div className="text-base font-semibold text-cyan-400">{row.medianSeconds}s</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
