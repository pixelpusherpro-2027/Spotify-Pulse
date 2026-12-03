import { ArrowRight, Database, FileUp, KeyRound } from 'lucide-react';

interface EmptyStateOnboardingProps {
  onConnectSpotify: () => void;
  onUploadJson: () => void;
  onLoadDemo: () => void;
}

export function EmptyStateOnboarding({
  onConnectSpotify,
  onUploadJson,
  onLoadDemo,
}: EmptyStateOnboardingProps) {
  return (
    <div className="flex-1 flex items-center justify-center py-10 px-4">
      <section className="w-full max-w-3xl bg-[#12161C] border border-slate-800/80 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            Select a Listening Data Source
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl leading-relaxed">
            Audit your Spotify library concentration, curation velocity, rank drift, and deep playback
            telemetry. All parsing and statistical modeling execute 100% locally in your browser.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Connect Spotify API */}
          <button
            type="button"
            onClick={onConnectSpotify}
            className="group text-left bg-[#0B0E11] border border-slate-800 hover:border-[#1DB954]/70 rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors focus-visible:outline-2 focus-visible:outline-[#1DB954]"
          >
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-md bg-[#1DB954]/12 border border-[#1DB954]/25 flex items-center justify-center text-[#1DB954]">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="text-sm font-semibold text-slate-100">Connect Spotify API</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                OAuth 2.0 PKCE full-library sync: saved tracks, albums, followed artists, owned playlists
                &amp; Top-50 rank drift.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1DB954]">
              <span>Configure PKCE</span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </div>
          </button>

          {/* Card 2: Upload Extended History JSON */}
          <button
            type="button"
            onClick={onUploadJson}
            className="group text-left bg-[#0B0E11] border border-slate-800 hover:border-cyan-400/70 rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-md bg-cyan-500/12 border border-cyan-500/25 flex items-center justify-center text-cyan-400">
                <FileUp className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="text-sm font-semibold text-slate-100">Upload Extended History JSON</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Drop <code className="font-mono text-[11px] break-all text-slate-300">Streaming_History_Audio_*.json</code> for
                skip survival curves, circadian heatmaps &amp; sessions.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400">
              <span>Upload Archives</span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </div>
          </button>

          {/* Card 3: Explore Demo Data */}
          <button
            type="button"
            onClick={onLoadDemo}
            className="group text-left bg-[#0B0E11] border border-slate-800 hover:border-amber-400/70 rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-md bg-amber-500/12 border border-amber-500/25 flex items-center justify-center text-amber-400">
                <Database className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="text-sm font-semibold text-slate-100">Explore Demo Data</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Load an 18-month synthetic dataset &amp; full library snapshot to explore every chart
                instantly without logging in.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
              <span>Load Demo Dataset</span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </div>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Zero external database persistence · IndexedDB local cache for Spotify API</span>
          <span>OAuth 2.0 PKCE public client — no Client Secret</span>
        </div>
      </section>
    </div>
  );
}
