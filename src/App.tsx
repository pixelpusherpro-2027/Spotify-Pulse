import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ChevronDown,
  Clock,
  FileJson,
  FileText,
  Filter,
  KeyRound,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  CleanStreamRecord,
  FilterConfig,
  IngestionMode,
  RawStreamEntry,
  SpotifyApiSnapshot,
} from './analytics/types';
import { computeAnalyticsBundle, parseRawStreamEntries } from './analytics/engine';
import { generateSyntheticDemoDataset } from './analytics/demoData';
import {
  buildExecutiveMarkdownReport,
  buildExecutiveSummaryPayload,
  triggerFileDownload,
} from './analytics/exportUtils';
import {
  clearStandalonePkceSession,
  clearStoredSpotifyTokens,
  consumeStandalonePkceSession,
  createPkceSession,
  ensureValidSpotifySession,
  exchangePkceCodeDirect,
  fetchLiveSpotifySnapshot,
  getStoredClientId,
  isRunningInIframe,
  openCenteredAuthPopup,
  saveStandalonePkceSession,
  saveStoredClientId,
  SPOTIFY_OAUTH_CALLBACK_EVENT,
  SpotifySessionExpiredError,
  TOKEN_REFRESH_BUFFER_MS,
  validateSpotifyClientId,
  type FetchProgress,
  type PkceSessionData,
  type SpotifyTokenResult,
} from './services/spotifyPkce';
import {
  clearCachedSpotifyLibrary,
  loadCachedSpotifyLibrary,
  saveCachedSpotifyLibrary,
} from './services/libraryCache';
import { OverviewModule } from './components/OverviewModule';
import { ConcentrationModule } from './components/ConcentrationModule';
import { SkipSurvivalModule } from './components/SkipSurvivalModule';
import { CadenceSessionsModule } from './components/CadenceSessionsModule';
import { RankDriftModule } from './components/RankDriftModule';
import { AiExecutiveBriefModule } from './components/AiExecutiveBriefModule';
import { DataSourcesDrawer, type UploadedFileMeta } from './components/DataSourcesDrawer';
import { EmptyStateOnboarding } from './components/EmptyStateOnboarding';

interface NavItem {
  id: ActiveTab;
  label: string;
  requiresHistory?: boolean;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Snapshot', icon: LayoutDashboard },
  { id: 'concentration', label: 'Top Obsessions', icon: BarChart3 },
  { id: 'skip-survival', label: 'Skip vs. Stick', requiresHistory: true, icon: Activity },
  { id: 'cadence-sessions', label: 'Daily Habits', requiresHistory: true, icon: Clock },
  { id: 'rank-drift', label: 'Throwbacks & Trends', icon: TrendingUp },
  { id: 'ai-brief', label: 'Deep Cut Analysis', icon: Sparkles },
];

type DatePreset = 'all' | '90d' | '180d' | '365d' | 'custom';

export default function App() {
  const demoSeed = useMemo(() => generateSyntheticDemoDataset(), []);

  // Active ingestion mode: null = cold start (no data loaded yet)
  const [mode, setMode] = useState<IngestionMode | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Slide-over Data Sources Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<IngestionMode>('api');

  // Mode B uploaded JSON state
  const [uploadedRecords, setUploadedRecords] = useState<CleanStreamRecord[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileMeta[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Mode A Spotify PKCE API state (localStorage-backed refreshable session + IndexedDB library cache)
  const [apiSnapshot, setApiSnapshot] = useState<SpotifyApiSnapshot | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loadedFromCache, setLoadedFromCache] = useState(false);
  const [spotifyAuth, setSpotifyAuth] = useState<SpotifyTokenResult | null>(null);
  const [fetchProgress, setFetchProgress] = useState<FetchProgress | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Non-blocking Re-Auth Banner state (when IndexedDB cache is shown but Spotify session expired)
  const [reauthNeeded, setReauthNeeded] = useState(false);
  const [reauthBannerMessage, setReauthBannerMessage] = useState<string | null>(null);
  const [reauthBannerDismissed, setReauthBannerDismissed] = useState(false);

  const pkceRef = useRef<Pick<PkceSessionData, 'clientId' | 'codeVerifier' | 'state'> | null>(null);
  const spotifyAuthRef = useRef<SpotifyTokenResult | null>(null);
  spotifyAuthRef.current = spotifyAuth;
  const apiSnapshotRef = useRef<SpotifyApiSnapshot | null>(null);
  apiSnapshotRef.current = apiSnapshot;

  const isSpotifyAuthed = Boolean(
    spotifyAuth &&
      (Date.now() < spotifyAuth.expiresAt - TOKEN_REFRESH_BUFFER_MS || Boolean(spotifyAuth.refreshToken))
  );

  // Global filters
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [filters, setFilters] = useState<FilterConfig>({
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });

  // Gemini AI Executive Brief state
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [aiReportMeta, setAiReportMeta] = useState<{ model: string; generatedAt: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const openDrawer = useCallback((tab?: IngestionMode) => {
    if (tab) {
      setDrawerTab(tab);
    }
    setDrawerOpen(true);
  }, []);

  // Active data sources based on selected ingestion mode
  const activeRecords: CleanStreamRecord[] = useMemo(() => {
    if (mode === 'demo') return demoSeed.records;
    if (mode === 'json') return uploadedRecords;
    return [];
  }, [mode, demoSeed.records, uploadedRecords]);

  const activeApiSnapshot: SpotifyApiSnapshot | null = useMemo(() => {
    if (mode === 'demo') return demoSeed.apiSnapshot;
    if (mode === 'api') return apiSnapshot;
    return null;
  }, [mode, demoSeed.apiSnapshot, apiSnapshot]);

  const hasAnyData = activeRecords.length > 0 || activeApiSnapshot !== null;

  // Date bounds of active history records
  const dateBounds = useMemo(() => {
    if (activeRecords.length === 0) return { min: '', max: '' };
    const min = new Date(activeRecords[0].timestampMs).toISOString().slice(0, 10);
    const max = new Date(activeRecords[activeRecords.length - 1].timestampMs).toISOString().slice(0, 10);
    return { min, max };
  }, [activeRecords]);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === 'all' || activeRecords.length === 0) {
      setFilters((f) => ({ ...f, startDate: '', endDate: '' }));
      return;
    }
    if (preset === 'custom') return;
    const maxMs = activeRecords[activeRecords.length - 1].timestampMs;
    const days = preset === '90d' ? 90 : preset === '180d' ? 180 : 365;
    const startMs = maxMs - days * 86_400_000;
    setFilters((f) => ({
      ...f,
      startDate: new Date(startMs).toISOString().slice(0, 10),
      endDate: new Date(maxMs).toISOString().slice(0, 10),
    }));
  };

  // Master local statistical computation
  const bundle = useMemo(
    () => computeAnalyticsBundle(activeRecords, activeApiSnapshot, filters),
    [activeRecords, activeApiSnapshot, filters]
  );

  // Compact aggregate summary for Gemini AI and JSON/Markdown exports
  const executiveSummary = useMemo(
    () => buildExecutiveSummaryPayload(bundle, mode ?? 'demo', filters),
    [bundle, mode, filters]
  );

  // Resolves a fresh access token before any Spotify API request (reusing >60s token or silently refreshing)
  const resolveFreshAccessToken = useCallback(async (): Promise<string> => {
    const validSession = await ensureValidSpotifySession({
      inMemorySession: spotifyAuthRef.current,
    });
    if (!validSession) {
      throw new SpotifySessionExpiredError('Your Spotify session expired. Please sign in again.');
    }
    spotifyAuthRef.current = validSession;
    setSpotifyAuth(validSession);
    return validSession.accessToken;
  }, []);

  // Sync live Spotify API endpoints (full library) and persist snapshot + lastSyncedAt to IndexedDB
  const syncSpotifyEndpoints = useCallback(
    async (initialSession?: SpotifyTokenResult) => {
      setAuthError(null);
      if (initialSession) {
        spotifyAuthRef.current = initialSession;
        setSpotifyAuth(initialSession);
      }
      try {
        const snapshot = await fetchLiveSpotifySnapshot(resolveFreshAccessToken, (progress) => {
          setFetchProgress(progress);
        });
        apiSnapshotRef.current = snapshot;
        setApiSnapshot(snapshot);
        setLastSyncedAt(snapshot.fetchedAt);
        setLoadedFromCache(false);
        setReauthNeeded(false);
        setReauthBannerMessage(null);
        setReauthBannerDismissed(false);
        setMode('api');
        setFilters((f) => ({ ...f, selectedArtist: null }));
        setAiReport(null);
        setDrawerOpen(false);

        await saveCachedSpotifyLibrary({
          snapshot,
          lastSyncedAt: snapshot.fetchedAt,
          clientId: getStoredClientId(),
          userId: snapshot.userId || '',
        });
      } catch (err: unknown) {
        if (err instanceof SpotifySessionExpiredError) {
          spotifyAuthRef.current = null;
          setSpotifyAuth(null);
          if (apiSnapshotRef.current) {
            // Keep cached dashboard visible and surface the non-blocking Re-Auth Banner
            setReauthNeeded(true);
            setReauthBannerMessage(err.message);
            setReauthBannerDismissed(false);
            setMode('api');
          } else {
            setAuthError(err.message);
            setDrawerTab('api');
            setDrawerOpen(true);
          }
        } else {
          setAuthError(err instanceof Error ? err.message : 'Failed to fetch Spotify telemetry.');
          if (!apiSnapshotRef.current) {
            setDrawerTab('api');
            setDrawerOpen(true);
          }
        }
      } finally {
        setFetchProgress(null);
      }
    },
    [resolveFreshAccessToken]
  );

  // On app startup: hydrate from IndexedDB cache & verify/refresh saved Spotify session.
  // If cached data exists but the token is expired/missing, keep the dashboard visible
  // and display the slim dismissible Re-Auth Banner instead of blocking the UI.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('code') || params.has('error')) {
      setBootstrapping(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      const cached = await loadCachedSpotifyLibrary();
      if (cancelled) return;

      try {
        const restored = await ensureValidSpotifySession();
        if (cancelled) return;

        if (restored) {
          spotifyAuthRef.current = restored;
          setSpotifyAuth(restored);
          setReauthNeeded(false);
          setReauthBannerMessage(null);

          if (cached && cached.snapshot) {
            apiSnapshotRef.current = cached.snapshot;
            setApiSnapshot(cached.snapshot);
            setLastSyncedAt(cached.lastSyncedAt);
            setLoadedFromCache(true);
            setMode('api');
            setBootstrapping(false);
            return;
          }

          setMode('api');
          setBootstrapping(false);
          await syncSpotifyEndpoints(restored);
          return;
        }

        // No stored tokens, but an IndexedDB library cache exists -> render cached dashboard + Re-Auth Banner
        if (cached && cached.snapshot) {
          apiSnapshotRef.current = cached.snapshot;
          setApiSnapshot(cached.snapshot);
          setLastSyncedAt(cached.lastSyncedAt);
          setLoadedFromCache(true);
          setMode('api');
          setReauthNeeded(true);
          setReauthBannerMessage(
            'Your Spotify session is disconnected. Showing cached library until you reconnect.'
          );
          setReauthBannerDismissed(false);
        }
        setBootstrapping(false);
      } catch (err: unknown) {
        if (cancelled) return;
        if (err instanceof SpotifySessionExpiredError) {
          spotifyAuthRef.current = null;
          setSpotifyAuth(null);

          if (cached && cached.snapshot) {
            apiSnapshotRef.current = cached.snapshot;
            setApiSnapshot(cached.snapshot);
            setLastSyncedAt(cached.lastSyncedAt);
            setLoadedFromCache(true);
            setMode('api');
            setReauthNeeded(true);
            setReauthBannerMessage(err.message);
            setReauthBannerDismissed(false);
          } else {
            setAuthError(err.message);
            setDrawerTab('api');
            setDrawerOpen(true);
          }
        }
        setBootstrapping(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [syncSpotifyEndpoints]);

  // Listen for OAuth PKCE popup callback via postMessage (iframe-safe, uses in-memory pkceRef)
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        code?: string | null;
        state?: string | null;
        error?: string | null;
      };
      if (!data || data.type !== SPOTIFY_OAUTH_CALLBACK_EVENT) return;

      const pendingPkce = pkceRef.current;
      pkceRef.current = null;

      if (data.error) {
        setAuthError(`Spotify authorization declined: ${data.error}`);
        setDrawerTab('api');
        setDrawerOpen(true);
        return;
      }
      if (!data.code) {
        setAuthError('Spotify callback did not include an authorization code.');
        setDrawerTab('api');
        setDrawerOpen(true);
        return;
      }
      try {
        setAuthError(null);
        const tokenResult = await exchangePkceCodeDirect({
          code: data.code,
          returnedState: data.state ?? null,
          expectedState: pendingPkce?.state,
          codeVerifier: pendingPkce?.codeVerifier,
          clientId: pendingPkce?.clientId,
        });
        await syncSpotifyEndpoints(tokenResult);
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'PKCE token exchange failed.');
        setDrawerTab('api');
        setDrawerOpen(true);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [syncSpotifyEndpoints]);

  // Standalone browser tab fallback: handle same-tab /auth/callback -> /?code=...&state=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');
    if (!code && !error) return;

    window.history.replaceState({}, document.title, window.location.pathname);

    if (error) {
      clearStandalonePkceSession();
      setAuthError(`Spotify authorization declined: ${error}`);
      setDrawerTab('api');
      setDrawerOpen(true);
      return;
    }
    if (code) {
      const standalonePkce = consumeStandalonePkceSession();
      void exchangePkceCodeDirect({
        code,
        returnedState: state,
        expectedState: standalonePkce?.state,
        codeVerifier: standalonePkce?.codeVerifier,
        clientId: standalonePkce?.clientId,
      })
        .then((tokenResult) => syncSpotifyEndpoints(tokenResult))
        .catch((err: unknown) => {
          setAuthError(err instanceof Error ? err.message : 'PKCE token exchange failed.');
          setDrawerTab('api');
          setDrawerOpen(true);
        });
    }
  }, [syncSpotifyEndpoints]);

  const handleStartSpotifyAuth = async (clientId: string) => {
    setAuthError(null);
    saveStoredClientId(clientId);

    try {
      const session = await createPkceSession(clientId);

      if (isRunningInIframe()) {
        // Iframe mode: keep verifier & state strictly in memory (React ref) and open centered popup
        pkceRef.current = {
          clientId: session.clientId,
          codeVerifier: session.codeVerifier,
          state: session.state,
        };
        const popup = openCenteredAuthPopup(session.authUrl);
        if (!popup) {
          pkceRef.current = null;
          setAuthError('Popup was blocked by your browser. Allow popups for this site and click Connect again.');
          setDrawerTab('api');
          setDrawerOpen(true);
        }
      } else {
        // Standalone browser tab: persist PKCE parameters in sessionStorage and redirect same tab
        saveStandalonePkceSession({
          clientId: session.clientId,
          codeVerifier: session.codeVerifier,
          state: session.state,
        });
        window.location.assign(session.authUrl);
      }
    } catch (err: unknown) {
      pkceRef.current = null;
      setAuthError(err instanceof Error ? err.message : 'Unable to launch Spotify authorization.');
      setDrawerTab('api');
      setDrawerOpen(true);
    }
  };

  const handleOneClickReconnect = () => {
    const savedClientId = getStoredClientId().trim();
    if (savedClientId && validateSpotifyClientId(savedClientId)) {
      void handleStartSpotifyAuth(savedClientId);
    } else {
      openDrawer('api');
    }
  };

  const handleRefreshApiData = () => {
    void syncSpotifyEndpoints();
  };

  const handleDisconnectSpotify = () => {
    pkceRef.current = null;
    spotifyAuthRef.current = null;
    apiSnapshotRef.current = null;
    clearStandalonePkceSession();
    clearStoredSpotifyTokens();
    void clearCachedSpotifyLibrary();
    setSpotifyAuth(null);
    setApiSnapshot(null);
    setLastSyncedAt(null);
    setLoadedFromCache(false);
    setReauthNeeded(false);
    setReauthBannerMessage(null);
    setReauthBannerDismissed(false);
    setAuthError(null);
    setMode((prev) => (prev === 'api' ? null : prev));
  };

  const handleFilesParsed = (fileMeta: UploadedFileMeta[], rawEntries: RawStreamEntry[]) => {
    const parsed = parseRawStreamEntries(rawEntries);
    if (parsed.length === 0) {
      setUploadError('No valid music stream records found after filtering null podcast/audiobook entries.');
      return;
    }
    setUploadedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const next = [...prev];
      for (const m of fileMeta) {
        if (!existingNames.has(m.name)) next.push(m);
      }
      return next;
    });
    setUploadedRecords((prev) => {
      const combined = [...prev, ...parsed];
      combined.sort((a, b) => a.timestampMs - b.timestampMs);
      return combined;
    });
    setMode('json');
    setDatePreset('all');
    setFilters((f) => ({ startDate: '', endDate: '', excludeSub30s: f.excludeSub30s, selectedArtist: null }));
    setAiReport(null);
    setActiveTab('overview');
    setDrawerOpen(false);
  };

  const handleLoadDemo = () => {
    setMode('demo');
    setDatePreset('all');
    setFilters({ startDate: '', endDate: '', excludeSub30s: false, selectedArtist: null });
    setAiReport(null);
    setAiError(null);
    setActiveTab('overview');
    setDrawerOpen(false);
  };

  const handleGenerateAiBrief = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: executiveSummary }),
      });
      const data = (await res.json()) as {
        report?: string;
        model?: string;
        generatedAt?: string;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }
      setAiReport(data.report);
      setAiReportMeta({
        model: data.model || 'gemini-4-hydrogen',
        generatedAt: data.generatedAt || new Date().toISOString(),
      });
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate executive brief.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportJson = () => {
    const filename = `pulse-stats-${mode ?? 'data'}-${new Date().toISOString().slice(0, 10)}.json`;
    triggerFileDownload(JSON.stringify(executiveSummary, null, 2), filename, 'application/json');
  };

  const handleExportMarkdown = () => {
    const md = buildExecutiveMarkdownReport(executiveSummary, aiReport);
    const filename = `pulse-report-${mode ?? 'data'}-${new Date().toISOString().slice(0, 10)}.md`;
    triggerFileDownload(md, filename, 'text/markdown;charset=utf-8');
  };

  const handleSelectArtist = (artist: string | null) => {
    setFilters((f) => ({ ...f, selectedArtist: artist }));
    setAiReport(null);
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  // Header Status Pill metadata
  const statusPill = useMemo(() => {
    if (mode === 'api' && apiSnapshot) {
      const trackCount =
        bundle.libraryAnalytics?.deduplicatedUniqueTracks ?? apiSnapshot.savedTracks.length;
      if (reauthNeeded) {
        return {
          dotClass: 'bg-rose-400',
          label: 'Live API (Cached)',
          meta: `${trackCount.toLocaleString()} tracks`,
          fullText: `Live API (Cached) • ${trackCount.toLocaleString()} tracks`,
          tab: 'api' as IngestionMode,
        };
      }
      return {
        dotClass: 'bg-[#1DB954]',
        label: 'Live API',
        meta: `${trackCount.toLocaleString()} tracks`,
        fullText: `Live API • ${trackCount.toLocaleString()} tracks`,
        tab: 'api' as IngestionMode,
      };
    }
    if (mode === 'json' && uploadedRecords.length > 0) {
      return {
        dotClass: 'bg-cyan-400',
        label: 'JSON Archive',
        meta: `${uploadedRecords.length.toLocaleString()} plays`,
        fullText: `JSON Archive • ${uploadedRecords.length.toLocaleString()} plays`,
        tab: 'json' as IngestionMode,
      };
    }
    if (mode === 'demo') {
      return {
        dotClass: 'bg-amber-400',
        label: 'Demo Data',
        meta: `${demoSeed.records.length.toLocaleString()} plays`,
        fullText: `Demo Data • ${demoSeed.records.length.toLocaleString()} plays`,
        tab: 'demo' as IngestionMode,
      };
    }
    return {
      dotClass: 'bg-slate-500',
      label: 'Disconnected',
      meta: 'Add Source',
      fullText: 'Disconnected • Add Source',
      tab: 'api' as IngestionMode,
    };
  }, [
    mode,
    apiSnapshot,
    bundle.libraryAnalytics?.deduplicatedUniqueTracks,
    reauthNeeded,
    uploadedRecords.length,
    demoSeed.records.length,
  ]);

  const modeLabel =
    mode === 'demo'
      ? 'Synthetic Demo Dataset'
      : mode === 'json'
        ? uploadedFiles.length > 0
          ? `Streaming History JSON (${uploadedFiles.length} file${uploadedFiles.length > 1 ? 's' : ''})`
          : 'JSON Upload Pending'
        : mode === 'api' && apiSnapshot
          ? `Live Spotify API · ${apiSnapshot.userDisplayName}`
          : 'No Data Source Loaded';

  const showReauthBanner =
    mode === 'api' && apiSnapshot !== null && reauthNeeded && !reauthBannerDismissed;

  const paginationResetKey = `${mode ?? 'none'}|${datePreset}|${filters.startDate}|${filters.endDate}|${filters.excludeSub30s}|${filters.selectedArtist ?? ''}`;

  return (
    <div className="min-h-screen bg-[#0B0E11] text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Analytical Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F1318] border-r border-slate-800/80 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <div className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Pulse
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Analytical Modules" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const degraded = Boolean(item.requiresHistory && !bundle.hasHistoryTelemetry && hasAnyData);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1DB954]/12 text-[#1DB954]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {degraded && (
                  <span className="text-[10px] font-mono text-amber-400/90 shrink-0">Deep Dive</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-2 text-[11px] text-slate-500">
          <div className="font-medium text-slate-300 truncate">{modeLabel}</div>
          <div className="font-mono tabular-nums">
            {hasAnyData
              ? `${bundle.kpis.totalStreams.toLocaleString()} ${mode === 'api' ? 'catalog items' : 'streams'} · ${bundle.kpis.uniqueArtists} artists`
              : 'Awaiting ingestion source'}
          </div>
          <div className="text-slate-500">100% local browser analytics</div>
        </div>
      </aside>

      {/* Main Analytical Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar: Context Heading / Exports + Data Source Status Pill */}
        <header className="sticky top-0 z-30 bg-[#0B0E11]/95 backdrop-blur border-b border-slate-800/80 px-4 lg:px-6">
          <div className="h-14 sm:h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-1 text-slate-400 hover:text-white rounded-md shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-sm sm:text-base font-semibold text-slate-100 whitespace-nowrap truncate">
                {hasAnyData ? activeNavMeta.label : 'Pulse'}
              </h1>
            </div>

            {/* Right Controls: Export Buttons + Interactive Status Pill */}
            <div className="flex items-center gap-2 shrink-0">
              {hasAnyData && (
                <>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    aria-label="Export Computed Stats JSON"
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#12161C] border border-slate-800 rounded-md hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileJson className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                    <span className="hidden md:inline">Export JSON</span>
                    <span className="md:hidden">JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    aria-label="Export Executive Report Markdown"
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#12161C] border border-slate-800 rounded-md hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                    <span className="hidden md:inline">Export Markdown</span>
                    <span className="md:hidden">.md</span>
                  </button>
                </>
              )}

              {/* Compact Clickable Data Source Status Pill */}
              <div className="inline-flex items-center bg-[#12161C] border border-slate-800 hover:border-slate-700 rounded-full transition-colors shrink-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => openDrawer(statusPill.tab)}
                  aria-label="Open Data Sources & Connection"
                  aria-expanded={drawerOpen}
                  className="inline-flex items-center gap-2 pl-3 pr-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${statusPill.dotClass}`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-100">{statusPill.label}</span>
                  <span className="hidden sm:inline text-slate-500" aria-hidden="true">
                    •
                  </span>
                  <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-slate-400">
                    {statusPill.meta}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                </button>

                {mode === 'api' && isSpotifyAuthed && (
                  <button
                    type="button"
                    onClick={handleRefreshApiData}
                    disabled={Boolean(fetchProgress)}
                    title="Re-Sync Full Library"
                    aria-label="Re-Sync Full Library"
                    className="pl-2 pr-2.5 py-1.5 border-l border-slate-800 text-[#1DB954] hover:bg-[#1DB954]/10 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${fetchProgress ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Non-Blocking Dismissible Re-Auth Warning Bar (cached IndexedDB data + expired/missing token) */}
        {showReauthBanner && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-amber-500/30 bg-amber-950/35 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-xs text-amber-200 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {reauthBannerMessage ||
                  'Your Spotify session expired. Showing cached library data until you reconnect.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOneClickReconnect}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-[#1DB954] text-[#08110B] rounded-md hover:bg-[#1ed760] transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3 h-3" aria-hidden="true" />
                Reconnect Spotify
              </button>
              <button
                type="button"
                onClick={() => setReauthBannerDismissed(true)}
                aria-label="Dismiss reconnect warning"
                className="p-1 text-amber-300/80 hover:text-amber-100 rounded transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Slim Non-Blocking Live Sync Progress Bar when syncing with drawer closed */}
        {fetchProgress && !drawerOpen && (
          <div
            className="border-b border-slate-800/80 bg-[#0F1318] px-4 lg:px-6 py-2 space-y-1.5"
            role="status"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
              <span className={fetchProgress.rateLimitWaitSeconds ? 'text-amber-400' : 'text-slate-200'}>
                {fetchProgress.step}
              </span>
              <span className="text-slate-400">
                {fetchProgress.counts.savedTracks.toLocaleString()} tracks ·{' '}
                {fetchProgress.counts.savedAlbums.toLocaleString()} albums ·{' '}
                {fetchProgress.counts.followedArtists.toLocaleString()} followed ·{' '}
                {fetchProgress.counts.playlistsProcessed}/{fetchProgress.counts.ownedPlaylists} playlists (
                {Math.round((fetchProgress.completedUnits / fetchProgress.totalUnits) * 100)}%)
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-800 rounded-sm overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  fetchProgress.rateLimitWaitSeconds ? 'bg-amber-400' : 'bg-[#1DB954]'
                }`}
                style={{
                  width: `${Math.min(100, (fetchProgress.completedUnits / fetchProgress.totalUnits) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Global Filter & Drill-Down Toolbar (only when data is loaded) */}
        {hasAnyData && (
          <div className="border-b border-slate-800/70 bg-[#0F1318]/80 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {bundle.hasHistoryTelemetry && (
                <>
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                    <Filter className="w-3.5 h-3.5" aria-hidden="true" />
                    <label htmlFor="date-preset-select" className="sr-only">
                      Date Range
                    </label>
                    <select
                      id="date-preset-select"
                      value={datePreset}
                      onChange={(e) => applyDatePreset(e.target.value as DatePreset)}
                      className="bg-[#12161C] border border-slate-800 rounded px-2.5 py-1 text-xs font-mono text-slate-200 focus-visible:outline-2 focus-visible:outline-[#1DB954]"
                    >
                      <option value="all">All Time ({dateBounds.min} – {dateBounds.max})</option>
                      <option value="90d">Last 90 Days</option>
                      <option value="180d">Last 6 Months</option>
                      <option value="365d">Last 12 Months</option>
                      <option value="custom">Custom Range</option>
                    </select>
                  </div>

                  {datePreset === 'custom' && (
                    <div className="flex items-center gap-1.5 text-xs font-mono">
                      <label htmlFor="filter-start-date" className="sr-only">
                        Start Date
                      </label>
                      <input
                        id="filter-start-date"
                        type="date"
                        value={filters.startDate}
                        min={dateBounds.min}
                        max={dateBounds.max}
                        onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                        className="bg-[#12161C] border border-slate-800 rounded px-2 py-1 text-xs text-slate-200"
                      />
                      <span className="text-slate-500">to</span>
                      <label htmlFor="filter-end-date" className="sr-only">
                        End Date
                      </label>
                      <input
                        id="filter-end-date"
                        type="date"
                        value={filters.endDate}
                        min={dateBounds.min}
                        max={dateBounds.max}
                        onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                        className="bg-[#12161C] border border-slate-800 rounded px-2 py-1 text-xs text-slate-200"
                      />
                    </div>
                  )}

                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={filters.excludeSub30s}
                      onChange={(e) =>
                        setFilters((f) => ({ ...f, excludeSub30s: e.target.checked }))
                      }
                      className="rounded border-slate-700 bg-[#12161C] accent-[#1DB954]"
                    />
                    <span>Exclude &lt;30s plays</span>
                  </label>
                </>
              )}

              {!bundle.hasHistoryTelemetry && bundle.hasApiSnapshot && (
                <div className="text-xs text-amber-400">
                  Live API Mode active · Skip vs. Stick &amp; Daily Habits require Deep Dive JSON
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs">
              {filters.selectedArtist && (
                <div className="inline-flex items-center gap-2 text-[#1DB954] font-medium">
                  <span>Artist Filter: {filters.selectedArtist}</span>
                  <button
                    type="button"
                    onClick={() => handleSelectArtist(null)}
                    className="px-2 py-0.5 text-[11px] bg-slate-800 text-slate-200 rounded hover:bg-slate-700 transition-colors"
                  >
                    Clear Filter
                  </button>
                </div>
              )}
              <span className="hidden xl:inline text-[11px] font-mono tabular-nums text-slate-500">
                {modeLabel}
              </span>
            </div>
          </div>
        )}

        {/* Main Content Canvas */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto flex flex-col">
          {/* Cold-Start Empty State when no data is currently loaded */}
          {!bootstrapping && !hasAnyData && (
            <EmptyStateOnboarding
              onConnectSpotify={() => openDrawer('api')}
              onUploadJson={() => openDrawer('json')}
              onLoadDemo={handleLoadDemo}
            />
          )}

          {/* Active Analytical Module (sits immediately at top of viewport once data is loaded) */}
          {hasAnyData && (
            <div className="space-y-6">
              {activeTab === 'overview' && (
                <OverviewModule
                  bundle={bundle}
                  ingestionMode={mode ?? 'demo'}
                  resetKey={paginationResetKey}
                  selectedArtist={filters.selectedArtist}
                  onSelectArtist={handleSelectArtist}
                />
              )}
              {activeTab === 'concentration' && (
                <ConcentrationModule
                  concentration={bundle.concentration}
                  ingestionMode={mode ?? 'demo'}
                  resetKey={paginationResetKey}
                  selectedArtist={filters.selectedArtist}
                  onSelectArtist={handleSelectArtist}
                />
              )}
              {activeTab === 'skip-survival' && (
                <SkipSurvivalModule
                  skipSurvival={bundle.skipSurvival}
                  onSwitchToJson={() => {
                    if (uploadedRecords.length > 0) {
                      setMode('json');
                    } else {
                      openDrawer('json');
                    }
                  }}
                  onLoadDemo={handleLoadDemo}
                />
              )}
              {activeTab === 'cadence-sessions' && (
                <CadenceSessionsModule
                  cadence={bundle.cadence}
                  onSelectArtist={(artist) => {
                    handleSelectArtist(artist);
                    setActiveTab('overview');
                  }}
                  onSwitchToJson={() => {
                    if (uploadedRecords.length > 0) {
                      setMode('json');
                    } else {
                      openDrawer('json');
                    }
                  }}
                  onLoadDemo={handleLoadDemo}
                />
              )}
              {activeTab === 'rank-drift' && (
                <RankDriftModule
                  rankDrift={bundle.rankDrift}
                  discovery={bundle.discovery}
                  libraryAnalytics={bundle.libraryAnalytics}
                  onSelectArtist={(artist) => {
                    handleSelectArtist(artist);
                    setActiveTab('overview');
                  }}
                />
              )}
              {activeTab === 'ai-brief' && (
                <AiExecutiveBriefModule
                  summary={executiveSummary}
                  reportMarkdown={aiReport}
                  reportMeta={aiReportMeta}
                  isLoading={aiLoading}
                  errorMessage={aiError}
                  onGenerate={handleGenerateAiBrief}
                  onExportJson={handleExportJson}
                  onExportMarkdown={handleExportMarkdown}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Right-Side Slide-Over Data Sources & Connection Drawer */}
      <DataSourcesDrawer
        isOpen={drawerOpen}
        activeTab={drawerTab}
        currentMode={mode}
        onChangeTab={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        isAuthenticated={isSpotifyAuthed}
        hasCachedApiData={apiSnapshot !== null}
        reauthNeeded={reauthNeeded}
        connectedUser={apiSnapshot?.userDisplayName ?? null}
        lastSyncedAt={lastSyncedAt}
        loadedFromCache={loadedFromCache}
        fetchProgress={fetchProgress}
        authError={authError}
        onStartAuth={handleStartSpotifyAuth}
        onRefreshApiData={handleRefreshApiData}
        onDisconnect={handleDisconnectSpotify}
        onActivateApiView={() => {
          setMode('api');
          setFilters((f) => ({ ...f, selectedArtist: null }));
          setAiReport(null);
          setDrawerOpen(false);
        }}
        uploadedFiles={uploadedFiles}
        uploadError={uploadError}
        excludeSub30s={filters.excludeSub30s}
        onToggleExcludeSub30s={(checked) =>
          setFilters((f) => ({ ...f, excludeSub30s: checked }))
        }
        onFilesParsed={handleFilesParsed}
        onUploadError={setUploadError}
        onClearUploaded={() => {
          setUploadedFiles([]);
          setUploadedRecords([]);
          setUploadError(null);
          setMode((prev) => (prev === 'json' ? null : prev));
        }}
        onActivateJsonView={() => {
          setMode('json');
          setFilters((f) => ({ ...f, selectedArtist: null }));
          setAiReport(null);
          setDrawerOpen(false);
        }}
        onLoadDemo={handleLoadDemo}
      />
    </div>
  );
}
