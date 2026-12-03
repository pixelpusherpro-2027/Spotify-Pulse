import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  ExternalLink,
  FileUp,
  KeyRound,
  LogOut,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { IngestionMode, RawStreamEntry } from '../analytics/types';
import {
  getRedirectUri,
  getStoredClientId,
  saveStoredClientId,
  SPOTIFY_SCOPES,
  validateSpotifyClientId,
  type FetchProgress,
} from '../services/spotifyPkce';

export interface UploadedFileMeta {
  name: string;
  rawCount: number;
  validMusicCount: number;
  filteredOutCount: number;
}

interface DataSourcesDrawerProps {
  isOpen: boolean;
  activeTab: IngestionMode;
  currentMode: IngestionMode | null;
  onChangeTab: (tab: IngestionMode) => void;
  onClose: () => void;
  // Spotify API props
  isAuthenticated: boolean;
  hasCachedApiData: boolean;
  reauthNeeded: boolean;
  connectedUser: string | null;
  lastSyncedAt: string | null;
  loadedFromCache: boolean;
  fetchProgress: FetchProgress | null;
  authError: string | null;
  onStartAuth: (clientId: string) => void;
  onRefreshApiData: () => void;
  onDisconnect: () => void;
  onActivateApiView: () => void;
  // JSON Upload props
  uploadedFiles: UploadedFileMeta[];
  uploadError: string | null;
  excludeSub30s: boolean;
  onToggleExcludeSub30s: (checked: boolean) => void;
  onFilesParsed: (fileMeta: UploadedFileMeta[], rawEntries: RawStreamEntry[]) => void;
  onUploadError: (err: string | null) => void;
  onClearUploaded: () => void;
  onActivateJsonView: () => void;
  // Demo Data props
  onLoadDemo: () => void;
}

export function DataSourcesDrawer({
  isOpen,
  activeTab,
  currentMode,
  onChangeTab,
  onClose,
  isAuthenticated,
  hasCachedApiData,
  reauthNeeded,
  connectedUser,
  lastSyncedAt,
  loadedFromCache,
  fetchProgress,
  authError,
  onStartAuth,
  onRefreshApiData,
  onDisconnect,
  onActivateApiView,
  uploadedFiles,
  uploadError,
  excludeSub30s,
  onToggleExcludeSub30s,
  onFilesParsed,
  onUploadError,
  onClearUploaded,
  onActivateJsonView,
  onLoadDemo,
}: DataSourcesDrawerProps) {
  const [clientId, setClientId] = useState<string>(() => getStoredClientId());
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [scopesOpen, setScopesOpen] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const redirectUri = getRedirectUri();

  // Sync Client ID from localStorage whenever drawer opens
  useEffect(() => {
    if (isOpen) {
      const saved = getStoredClientId();
      if (saved) setClientId(saved);
    }
  }, [isOpen]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const formattedSyncTime = (() => {
    if (!lastSyncedAt) return null;
    const ms = Date.parse(lastSyncedAt);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  })();

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleApiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clientId.trim();
    if (!trimmed) {
      setValidationError('Enter your Spotify Application Client ID before authorizing.');
      return;
    }
    if (!validateSpotifyClientId(trimmed)) {
      setValidationError(
        'Client ID must be 16–64 alphanumeric characters (copied from your Spotify Developer Dashboard).'
      );
      return;
    }
    setValidationError(null);
    onStartAuth(trimmed);
  };

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsParsing(true);
    onUploadError(null);

    const parsedMeta: UploadedFileMeta[] = [];
    const mergedRaw: RawStreamEntry[] = [];

    try {
      for (const file of Array.from(fileList)) {
        if (!file.name.toLowerCase().endsWith('.json')) {
          throw new Error(`Unsupported file "${file.name}". Please upload Spotify .json files.`);
        }
        const text = await file.text();
        const json: unknown = JSON.parse(text);
        if (!Array.isArray(json)) {
          throw new Error(`"${file.name}" does not contain a JSON array of streaming entries.`);
        }
        let validCount = 0;
        for (const item of json) {
          if (item && typeof item === 'object') {
            const rec = item as RawStreamEntry;
            mergedRaw.push(rec);
            if (
              typeof rec.master_metadata_track_name === 'string' &&
              rec.master_metadata_track_name.trim()
            ) {
              validCount++;
            }
          }
        }
        parsedMeta.push({
          name: file.name,
          rawCount: json.length,
          validMusicCount: validCount,
          filteredOutCount: json.length - validCount,
        });
      }

      if (mergedRaw.length === 0) {
        throw new Error('No streaming records were found in the uploaded file(s).');
      }

      onFilesParsed(parsedMeta, mergedRaw);
    } catch (err: unknown) {
      onUploadError(err instanceof Error ? err.message : 'Failed to parse JSON file.');
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      aria-hidden={!isOpen}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right Slide-Over Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Data Sources & Connection"
        className={`fixed inset-y-0 right-0 w-full max-w-[480px] bg-[#0F1318] border-l border-slate-800/90 shadow-2xl flex flex-col transition-transform duration-200 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Data Sources &amp; Connection</h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              100% client-side ingestion with local IndexedDB caching
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Data Sources drawer"
            className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-800/70 shrink-0">
          <div
            role="tablist"
            aria-label="Data Source Tabs"
            className="grid grid-cols-3 gap-1 p-1 bg-[#0B0E11] border border-slate-800 rounded-md"
          >
            {(
              [
                { id: 'api', label: 'Spotify API' },
                { id: 'json', label: 'JSON Upload' },
                { id: 'demo', label: 'Demo Data' },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onChangeTab(tab.id)}
                  className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[#1DB954] text-[#08110B] font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* TAB 1: SPOTIFY API */}
          {activeTab === 'api' && (
            <div className="space-y-5">
              {/* Connection Status Summary */}
              {(connectedUser || hasCachedApiData) && (
                <div className="bg-[#12161C] border border-slate-800 rounded-md p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-100">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isAuthenticated
                            ? 'bg-[#1DB954]'
                            : reauthNeeded
                              ? 'bg-amber-400'
                              : 'bg-slate-500'
                        }`}
                      />
                      <span>{connectedUser || 'Cached Spotify Library'}</span>
                    </div>
                    {currentMode !== 'api' && hasCachedApiData && (
                      <button
                        type="button"
                        onClick={onActivateApiView}
                        className="text-[11px] font-medium text-[#1DB954] hover:underline"
                      >
                        Switch to Live View
                      </button>
                    )}
                  </div>
                  {formattedSyncTime && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      Last synced: {formattedSyncTime}
                      {loadedFromCache ? ' · IndexedDB cache' : ''}
                    </div>
                  )}
                  {reauthNeeded && (
                    <div className="text-[11px] text-amber-400">
                      Session expired. Showing cached library until you reconnect.
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleApiSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="drawer-spotify-redirect-uri"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    1. Redirect URI (Spotify Developer Dashboard)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="drawer-spotify-redirect-uri"
                      type="text"
                      readOnly
                      value={redirectUri}
                      className="flex-1 min-w-0 px-3 py-2 text-[11px] font-mono bg-[#0B0E11] border border-slate-800 rounded-md text-cyan-300 focus-visible:outline-2 focus-visible:outline-[#1DB954]"
                    />
                    <button
                      type="button"
                      onClick={handleCopyUri}
                      aria-label="Copy Redirect URI"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#1DB954]" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="spotify-client-id"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    2. Spotify Application Client ID (PKCE Public Client)
                  </label>
                  <input
                    id="spotify-client-id"
                    type="text"
                    value={clientId}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setClientId(nextValue);
                      saveStoredClientId(nextValue);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="e.g. 4a9c8e12b3f04d9ea12c89f760b21a34"
                    autoComplete="off"
                    className="w-full px-3 py-2.5 text-xs font-mono bg-[#0B0E11] border border-slate-700 rounded-md text-slate-100 placeholder:text-slate-600 focus-visible:outline-2 focus-visible:outline-[#1DB954]"
                  />
                  {validationError && (
                    <p role="alert" className="text-xs text-rose-400 mt-1.5">
                      {validationError}
                    </p>
                  )}
                  {authError && (
                    <p role="alert" className="text-xs text-rose-400 mt-1.5">
                      {authError}
                    </p>
                  )}
                </div>

                {/* Primary & Secondary Actions */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={Boolean(fetchProgress)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#1DB954] text-[#08110B] rounded-md hover:bg-[#1ed760] disabled:opacity-50 transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    {isAuthenticated
                      ? 'Reconnect Spotify PKCE'
                      : reauthNeeded
                        ? 'Reconnect Spotify PKCE'
                        : 'Connect with Spotify PKCE'}
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>

                  {(isAuthenticated || hasCachedApiData) && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={onRefreshApiData}
                        disabled={!isAuthenticated || Boolean(fetchProgress)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700/80 rounded-md hover:bg-slate-700 disabled:opacity-45 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${fetchProgress ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        Re-Sync Full Library
                      </button>

                      <button
                        type="button"
                        onClick={onDisconnect}
                        aria-label="Disconnect Spotify session"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-[#12161C] border border-rose-900/60 rounded-md hover:border-rose-500/70 hover:text-rose-200 transition-colors whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        Disconnect
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Sync Progress Bar */}
                {fetchProgress && (
                  <div
                    className="space-y-2.5 bg-[#0B0E11] border border-slate-800 rounded-md p-3.5"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="flex justify-between gap-2 text-xs font-mono tabular-nums">
                      <span
                        className={
                          fetchProgress.rateLimitWaitSeconds ? 'text-amber-400' : 'text-slate-200'
                        }
                      >
                        {fetchProgress.step}
                      </span>
                      <span className="shrink-0 text-[#1DB954]">
                        {Math.round((fetchProgress.completedUnits / fetchProgress.totalUnits) * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-800 rounded-sm overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${
                          fetchProgress.rateLimitWaitSeconds ? 'bg-amber-400' : 'bg-[#1DB954]'
                        }`}
                        style={{
                          width: `${Math.min(
                            100,
                            (fetchProgress.completedUnits / fetchProgress.totalUnits) * 100
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono tabular-nums text-slate-400">
                      <div>
                        <span className="text-slate-500 block">Tracks</span>
                        <span className="text-slate-200">
                          {fetchProgress.counts.savedTracks.toLocaleString()}
                          {fetchProgress.counts.savedTracksTotal !== null
                            ? `/${fetchProgress.counts.savedTracksTotal.toLocaleString()}`
                            : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Albums</span>
                        <span className="text-slate-200">
                          {fetchProgress.counts.savedAlbums.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Followed</span>
                        <span className="text-slate-200">
                          {fetchProgress.counts.followedArtists.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Playlists</span>
                        <span className="text-slate-200">
                          {fetchProgress.counts.playlistsProcessed}/{fetchProgress.counts.ownedPlaylists}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Pl. Items</span>
                        <span className="text-slate-200">
                          {fetchProgress.counts.playlistItems.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </form>

              {/* Collapsible Scopes & Endpoints Accordion */}
              <div className="border border-slate-800/80 rounded-md bg-[#12161C]/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setScopesOpen((prev) => !prev)}
                  aria-expanded={scopesOpen}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-300 hover:text-white transition-colors"
                >
                  <span>Scopes, Endpoints &amp; Privacy Details</span>
                  {scopesOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  )}
                </button>
                {scopesOpen && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-800/70 space-y-3 text-xs text-slate-400">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-300 mb-1">
                        OAuth 2.0 PKCE Scopes (No Client Secret)
                      </div>
                      <p className="font-mono text-[11px] text-cyan-300/90 leading-relaxed break-words">
                        {SPOTIFY_SCOPES}
                      </p>
                    </div>
                    <ul className="space-y-1 text-[11px]">
                      <li>• Top Artists &amp; Tracks across short, medium, and long term (50 each)</li>
                      <li>• Uncapped Saved Tracks (with added_at) &amp; Saved Albums</li>
                      <li>• Cursor-paginated Followed Artists &amp; Owned/Collaborative Playlists</li>
                      <li>• Automatic HTTP 429 Retry-After backoff + 100ms pagination pacing</li>
                      <li>• Full library cached locally in IndexedDB; tokens refresh silently</li>
                    </ul>
                    <div className="text-[11px] text-amber-400/90 leading-relaxed">
                      Spotify API powers Snapshot, Top Obsessions, and Throwbacks &amp; Trends.
                      Skip vs. Stick &amp; Daily Habits require Deep Dive JSON upload.
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: JSON UPLOAD */}
          {activeTab === 'json' && (
            <div className="space-y-5">
              <p className="text-xs text-slate-400 leading-relaxed">
                Drop one or more{' '}
                <code className="font-mono text-slate-200">Streaming_History_Audio_*.json</code> files
                from your Spotify privacy export. All parsing, podcast filtering, and statistical modeling
                run locally in your browser.
              </p>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void processFiles(e.dataTransfer.files);
                }}
                className={`border border-dashed rounded-lg p-6 text-center transition-colors ${
                  isDragging
                    ? 'border-[#1DB954] bg-[#1DB954]/5'
                    : 'border-slate-700 bg-[#0B0E11]/70 hover:border-slate-600'
                }`}
              >
                <FileUp className="w-6 h-6 text-slate-400 mx-auto mb-2.5" aria-hidden="true" />
                <p className="text-xs font-medium text-slate-200">
                  {isParsing
                    ? 'Parsing streaming history archives...'
                    : 'Drag & drop Streaming_History_Audio_*.json files'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Merges multi-year archives · Excludes null podcast &amp; audiobook entries
                </p>
                <div className="mt-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    multiple
                    className="sr-only"
                    id="drawer-streaming-history-file-input"
                    onChange={(e) => void processFiles(e.target.files)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isParsing}
                    className="px-4 py-2 text-xs font-semibold bg-[#1DB954] text-[#08110B] rounded-md hover:bg-[#1ed760] disabled:opacity-50 transition-colors"
                  >
                    Select JSON Files
                  </button>
                </div>
              </div>

              {/* Sub-30s Filter Toggle */}
              <div className="bg-[#12161C] border border-slate-800 rounded-md p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-200">Exclude sub-30s plays</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Filter streams under 30,000 ms from KPIs and concentration metrics
                  </div>
                </div>
                <label className="inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={excludeSub30s}
                    onChange={(e) => onToggleExcludeSub30s(e.target.checked)}
                    aria-label="Exclude sub-30-second plays"
                    className="w-4 h-4 rounded border-slate-700 bg-[#0B0E11] accent-[#1DB954]"
                  />
                </label>
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="p-3 bg-rose-950/30 border border-rose-800/60 rounded-md text-xs text-rose-300"
                >
                  {uploadError}
                </div>
              )}

              {uploadedFiles.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-300">
                      Loaded Archives ({uploadedFiles.length})
                    </h3>
                    <div className="flex items-center gap-3">
                      {currentMode !== 'json' && (
                        <button
                          type="button"
                          onClick={onActivateJsonView}
                          className="text-xs font-medium text-cyan-400 hover:underline"
                        >
                          Switch to JSON View
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onClearUploaded}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-800/70 border border-slate-800 rounded-md bg-[#0B0E11]">
                    {uploadedFiles.map((f) => (
                      <div key={f.name} className="px-3.5 py-2.5 space-y-0.5 text-xs">
                        <div className="font-mono text-slate-200 truncate">{f.name}</div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-400">
                          {f.validMusicCount.toLocaleString()} music plays ·{' '}
                          {f.filteredOutCount.toLocaleString()} podcasts/nulls filtered
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DEMO DATA */}
          {activeTab === 'demo' && (
            <div className="space-y-5">
              <div className="bg-[#12161C] border border-slate-800 rounded-lg p-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Database className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Synthetic Multi-Year Telemetry Dataset
                  </h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Populates a deterministic 18-month streaming history (~3,800 plays across 99 artists)
                  paired with a full Spotify library snapshot (saved tracks with{' '}
                  <code className="font-mono text-slate-300">added_at</code> dates, saved albums,
                  followed artists, and owned playlists) so every statistical model and chart can be
                  explored immediately without signing in.
                </p>
                <ul className="space-y-1 text-[11px] text-slate-400 pt-1">
                  <li>• Full Kaplan-Meier skip survival &amp; trigger friction diagnostics</li>
                  <li>• 7×24 Circadian heatmap, sessionization &amp; consecutive micro-loops</li>
                  <li>• Curation Velocity, Artist Catalog Depth &amp; Rank-Drift bump charts</li>
                </ul>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onLoadDemo}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#1DB954] text-[#08110B] rounded-md hover:bg-[#1ed760] transition-colors"
                  >
                    <Database className="w-3.5 h-3.5" aria-hidden="true" />
                    {currentMode === 'demo' ? 'Reload Synthetic Demo Data' : 'Load Synthetic Demo Data'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
