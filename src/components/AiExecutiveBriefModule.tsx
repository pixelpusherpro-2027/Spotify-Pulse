import { useState } from 'react';
import Markdown from 'react-markdown';
import { Download, FileJson, FileText, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import type { ExecutiveSummaryPayload } from '../analytics/types';

interface AiExecutiveBriefModuleProps {
  summary: ExecutiveSummaryPayload;
  reportMarkdown: string | null;
  reportMeta: { model: string; generatedAt: string } | null;
  isLoading: boolean;
  errorMessage: string | null;
  onGenerate: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
}

export function AiExecutiveBriefModule({
  summary,
  reportMarkdown,
  reportMeta,
  isLoading,
  errorMessage,
  onGenerate,
  onExportJson,
  onExportMarkdown,
}: AiExecutiveBriefModuleProps) {
  const [showPayload, setShowPayload] = useState(false);

  const payloadJson = JSON.stringify(summary, null, 2);
  const payloadKb = (new TextEncoder().encode(payloadJson).length / 1024).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-100">
              Deep Cut Analysis
            </h2>
            <p className="text-sm text-slate-400">
              Synthesizes a 4-section quantitative listening brief directly from your pre-computed aggregate statistics
              (KPIs, Gini, HHI, bivariate correlation, skip survival checkpoints, daily habits, micro-loops, and rank trends).
              Raw play logs never leave your browser.
            </p>
            <div className="text-xs font-mono tabular-nums text-slate-500 pt-1">
              Aggregate payload: {payloadKb} KB · Mode: {summary.mode.toUpperCase()} · {summary.kpis.totalStreams.toLocaleString()} {summary.mode === 'api' ? 'catalog items' : 'streams'} summarized locally
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onGenerate}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#1DB954] text-[#08110B] rounded-md hover:bg-[#1ed760] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isLoading
                ? 'Running Deep Cut Analysis...'
                : reportMarkdown
                  ? 'Regenerate Deep Cut Analysis'
                  : 'Generate Deep Cut Analysis'}
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700/80 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileJson className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              Export Stats (JSON)
            </button>
            <button
              type="button"
              onClick={onExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700/80 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              Export Report (.md)
            </button>
          </div>
        </div>

        {/* Inspectable Aggregate Payload Disclosure */}
        <div className="mt-5 pt-4 border-t border-slate-800/70">
          <button
            type="button"
            onClick={() => setShowPayload((prev) => !prev)}
            aria-expanded={showPayload}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
          >
            {showPayload ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {showPayload ? 'Hide' : 'Inspect'} Compact Aggregate JSON Payload ({payloadKb} KB)
          </button>

          {showPayload && (
            <pre className="mt-3 p-4 bg-[#0B0E11] border border-slate-800 rounded-md text-[11px] font-mono text-slate-300 overflow-x-auto max-h-72 overflow-y-auto">
              {payloadJson}
            </pre>
          )}
        </div>
      </section>

      {/* Error State */}
      {errorMessage && (
        <section
          role="alert"
          className="bg-rose-950/30 border border-rose-800/60 rounded-lg p-5 text-sm text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <div className="font-semibold text-rose-300">Executive Synthesis Unavailable</div>
            <p className="text-xs text-rose-200/80 mt-1">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={onGenerate}
            className="px-3.5 py-2 text-xs font-medium bg-rose-900/60 text-rose-100 rounded-md hover:bg-rose-800/70 transition-colors whitespace-nowrap shrink-0 self-start"
          >
            Retry Request
          </button>
        </section>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-6 space-y-4">
          <div className="text-xs font-mono text-[#1DB954]">
            Running Deep Cut Analysis on {summary.kpis.totalStreams.toLocaleString()} local {summary.mode === 'api' ? 'catalog items' : 'streams'}...
          </div>
          <div className="space-y-2.5 animate-pulse">
            <div className="h-5 w-1/3 bg-slate-800 rounded" />
            <div className="h-3.5 w-full bg-slate-800/70 rounded" />
            <div className="h-3.5 w-11/12 bg-slate-800/70 rounded" />
            <div className="h-3.5 w-4/5 bg-slate-800/70 rounded" />
            <div className="h-5 w-2/5 bg-slate-800 rounded mt-6" />
            <div className="h-3.5 w-full bg-slate-800/70 rounded" />
            <div className="h-3.5 w-5/6 bg-slate-800/70 rounded" />
          </div>
        </section>
      )}

      {/* Generated Deep Cut Analysis Report */}
      {!isLoading && reportMarkdown && (
        <article className="bg-[#12161C] border border-slate-800/80 rounded-lg p-6 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-slate-800/70">
            <div>
              <h3 className="text-base font-semibold text-slate-100">Deep Cut Analysis Report</h3>
              {reportMeta && (
                <div className="text-xs font-mono text-slate-500 mt-0.5">
                  Model: {reportMeta.model} · Generated {new Date(reportMeta.generatedAt).toLocaleTimeString()}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onExportMarkdown}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1DB954] hover:text-[#1ed760] transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download .md Brief
            </button>
          </div>

          <div className="space-y-4 text-sm text-slate-300 leading-relaxed max-w-4xl [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-100 [&_h2]:pt-4 [&_h2]:pb-1.5 [&_h2]:border-b [&_h2]:border-slate-800/70 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-slate-200 [&_strong]:text-slate-100 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-cyan-300 [&_code]:bg-slate-800/80 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded">
            <Markdown>{reportMarkdown}</Markdown>
          </div>
        </article>
      )}

      {/* Empty Ready State */}
      {!isLoading && !reportMarkdown && !errorMessage && (
        <section className="bg-[#12161C] border border-slate-800/80 rounded-lg p-8 text-center space-y-3">
          <h3 className="text-sm font-semibold text-slate-200">
            Ready for Deep Cut Analysis ({summary.kpis.totalHours.toLocaleString()} {summary.mode === 'api' ? 'Hours of Catalog Runtime' : 'Hours of Listening'})
          </h3>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Click <strong className="text-slate-200">Generate Deep Cut Analysis</strong> above to produce a four-part diagnostic brief
            covering Behavioral Archetype, Algorithmic Friction, Daily Habits, and Micro-Loop Anomalies.
          </p>
        </section>
      )}
    </div>
  );
}
