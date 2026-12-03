import type {
  SpotifyApiArtist,
  SpotifyApiPlaylist,
  SpotifyApiSavedAlbum,
  SpotifyApiSnapshot,
  SpotifyApiTrack,
  SpotifyRecentlyPlayedItem,
} from '../analytics/types';

export const SPOTIFY_SCOPES = [
  'user-top-read',
  'user-read-recently-played',
  'user-library-read',
  'playlist-read-private',
  'user-follow-read',
].join(' ');

export const SPOTIFY_OAUTH_CALLBACK_EVENT = 'SPOTIFY_OAUTH_CALLBACK';

const STORAGE_KEYS = {
  CLIENT_ID: 'cadence_spotify_client_id',
  ACCESS_TOKEN: 'cadence_spotify_access_token',
  REFRESH_TOKEN: 'cadence_spotify_refresh_token',
  EXPIRES_AT: 'cadence_spotify_expires_at',
  STANDALONE_PKCE: 'cadence_spotify_standalone_pkce',
} as const;

export const TOKEN_REFRESH_BUFFER_MS = 60_000;
export const PAGINATION_DELAY_MS = 100;
export const DEFAULT_RETRY_AFTER_SECONDS = 3;
const MAX_RATE_LIMIT_RETRIES = 6;

export class SpotifySessionExpiredError extends Error {
  constructor(message = 'Your Spotify session expired. Please sign in again.') {
    super(message);
    this.name = 'SpotifySessionExpiredError';
  }
}

export interface PkceSessionData {
  clientId: string;
  codeVerifier: string;
  codeChallenge: string;
  state: string;
  authUrl: string;
}

export interface SpotifyTokenResult {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

export interface SyncItemCounts {
  savedTracks: number;
  savedTracksTotal: number | null;
  savedAlbums: number;
  savedAlbumsTotal: number | null;
  followedArtists: number;
  followedArtistsTotal: number | null;
  playlistsTotal: number | null;
  ownedPlaylists: number;
  playlistsProcessed: number;
  playlistItems: number;
}

export interface FetchProgress {
  stage:
    | 'profile'
    | 'top'
    | 'recent'
    | 'saved_tracks'
    | 'saved_albums'
    | 'followed_artists'
    | 'playlists'
    | 'playlist_items'
    | 'done';
  step: string;
  completedUnits: number;
  totalUnits: number;
  rateLimitWaitSeconds?: number | null;
  counts: SyncItemCounts;
}

export interface SpotifyFetchOptions {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  onRateLimitWait?: (waitSeconds: number, attempt: number) => void;
  maxRetries?: number;
}

export function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getRedirectUri(): string {
  const rawBase =
    (typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
    '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${window.location.origin}${normalizedBase}auth/callback`;
}

export function validateSpotifyClientId(clientId: string): boolean {
  return /^[a-zA-Z0-9]{16,64}$/.test(clientId.trim());
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateRandomString(byteLength = 48): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function generatePkceChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Parses an HTTP Retry-After header (numeric seconds or HTTP date), defaulting to 3 seconds if absent or invalid.
 */
export function parseRetryAfterSeconds(headerValue: string | null): number {
  if (!headerValue) return DEFAULT_RETRY_AFTER_SECONDS;
  const trimmed = headerValue.trim();
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.ceil(numeric);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const diffSeconds = Math.ceil((dateMs - Date.now()) / 1000);
    if (diffSeconds > 0) return diffSeconds;
  }
  return DEFAULT_RETRY_AFTER_SECONDS;
}

/**
 * Persists the public Spotify Client ID in localStorage so it remains filled across reloads.
 */
export function getStoredClientId(): string {
  try {
    return getSafeLocalStorage()?.getItem(STORAGE_KEYS.CLIENT_ID) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredClientId(clientId: string): void {
  try {
    const ls = getSafeLocalStorage();
    if (!ls) return;
    const trimmed = clientId.trim();
    if (trimmed) {
      ls.setItem(STORAGE_KEYS.CLIENT_ID, trimmed);
    } else {
      ls.removeItem(STORAGE_KEYS.CLIENT_ID);
    }
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

/**
 * Persists Spotify PKCE access_token, refresh_token, and expires_at in localStorage.
 * If refreshToken is omitted/null (e.g. during a refresh that didn't rotate the refresh token),
 * any existing refresh_token in localStorage is preserved.
 */
export function saveStoredSpotifyTokens(tokens: SpotifyTokenResult): void {
  try {
    const ls = getSafeLocalStorage();
    if (!ls) return;
    ls.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    ls.setItem(STORAGE_KEYS.EXPIRES_AT, String(tokens.expiresAt));
    if (tokens.refreshToken) {
      ls.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredSpotifyTokens(): {
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number;
} {
  try {
    const ls = getSafeLocalStorage();
    if (!ls) return { accessToken: null, refreshToken: null, expiresAt: 0 };
    const accessToken = ls.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const refreshToken = ls.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    const expiresAt = Number(ls.getItem(STORAGE_KEYS.EXPIRES_AT) ?? 0);
    return {
      accessToken: accessToken || null,
      refreshToken: refreshToken || null,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
    };
  } catch {
    return { accessToken: null, refreshToken: null, expiresAt: 0 };
  }
}

/**
 * Clears stored Spotify access_token, refresh_token, and expires_at from localStorage
 * while keeping the saved Client ID intact.
 */
export function clearStoredSpotifyTokens(): void {
  try {
    const ls = getSafeLocalStorage();
    if (!ls) return;
    ls.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    ls.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    ls.removeItem(STORAGE_KEYS.EXPIRES_AT);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Creates a fresh PKCE authorization session entirely in memory (no storage dependency).
 */
export async function createPkceSession(
  clientId: string,
  redirectUri: string = getRedirectUri()
): Promise<PkceSessionData> {
  const trimmed = clientId.trim();
  const codeVerifier = generateRandomString(64);
  const state = generateRandomString(24);
  const codeChallenge = await generatePkceChallenge(codeVerifier);

  const params = new URLSearchParams({
    client_id: trimmed,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SPOTIFY_SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    show_dialog: 'true',
  });

  const authUrl = `https://accounts.spotify.com/authorize?${params.toString()}`;
  return {
    clientId: trimmed,
    codeVerifier,
    codeChallenge,
    state,
    authUrl,
  };
}

/**
 * Opens Spotify's authorize URL directly in a centered popup window (520x720) for iframe mode.
 */
export function openCenteredAuthPopup(authUrl: string): Window | null {
  const width = 520;
  const height = 720;
  const dualScreenLeft = window.screenLeft ?? window.screenX ?? 0;
  const dualScreenTop = window.screenTop ?? window.screenY ?? 0;
  const viewportWidth = window.outerWidth || document.documentElement.clientWidth || screen.width;
  const viewportHeight = window.outerHeight || document.documentElement.clientHeight || screen.height;

  const left = Math.max(0, Math.round(dualScreenLeft + (viewportWidth - width) / 2));
  const top = Math.max(0, Math.round(dualScreenTop + (viewportHeight - height) / 2));

  return window.open(
    authUrl,
    'spotify_auth',
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );
}

/**
 * Standalone (non-iframe) same-tab PKCE session helpers using sessionStorage.
 */
export function saveStandalonePkceSession(
  session: Pick<PkceSessionData, 'clientId' | 'codeVerifier' | 'state'>
): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEYS.STANDALONE_PKCE, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function consumeStandalonePkceSession(): Pick<
  PkceSessionData,
  'clientId' | 'codeVerifier' | 'state'
> | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEYS.STANDALONE_PKCE);
    window.sessionStorage.removeItem(STORAGE_KEYS.STANDALONE_PKCE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PkceSessionData>;
    if (
      typeof parsed.clientId === 'string' &&
      typeof parsed.codeVerifier === 'string' &&
      typeof parsed.state === 'string'
    ) {
      return {
        clientId: parsed.clientId,
        codeVerifier: parsed.codeVerifier,
        state: parsed.state,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearStandalonePkceSession(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS.STANDALONE_PKCE);
  } catch {
    // Ignore storage errors
  }
}

export interface ExchangePkceParams {
  code: string;
  returnedState: string | null;
  expectedState: string | null | undefined;
  codeVerifier: string | null | undefined;
  clientId: string | null | undefined;
  redirectUri?: string;
}

/**
 * Verifies OAuth state and exchanges the authorization code + PKCE verifier directly with Spotify.
 * Saves access_token, refresh_token, expires_at, and client_id to localStorage.
 */
export async function exchangePkceCodeDirect(
  params: ExchangePkceParams,
  fetchImpl: typeof fetch = fetch
): Promise<SpotifyTokenResult> {
  const { code, returnedState, expectedState, codeVerifier, clientId } = params;
  const redirectUri = params.redirectUri ?? getRedirectUri();

  if (!expectedState || !returnedState || returnedState !== expectedState) {
    throw new Error('OAuth state verification failed. Please retry connecting.');
  }
  if (!codeVerifier || !clientId) {
    throw new Error('PKCE verifier session is missing. Please restart Spotify authorization.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  const res = await fetchImpl('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Spotify token exchange failed.');
  }

  const tokenResult: SpotifyTokenResult = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };

  saveStoredClientId(clientId);
  saveStoredSpotifyTokens(tokenResult);

  return tokenResult;
}

/**
 * Silently refreshes an expired/expiring access token using the saved refresh_token and client_id.
 * On HTTP 400 or invalid_grant, clears stored tokens immediately without retrying and throws SpotifySessionExpiredError.
 */
export async function refreshSpotifyAccessToken(
  refreshToken: string,
  clientId: string,
  fetchImpl: typeof fetch = fetch
): Promise<SpotifyTokenResult> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId.trim(),
  });

  const res = await fetchImpl('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  let data: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  } = {};

  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = {};
  }

  if (res.status === 400 || data.error === 'invalid_grant') {
    clearStoredSpotifyTokens();
    throw new SpotifySessionExpiredError(
      'Your Spotify session expired or was revoked. Please sign in again.'
    );
  }

  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Spotify token refresh failed (${res.status}).`);
  }

  const updated: SpotifyTokenResult = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };

  saveStoredSpotifyTokens(updated);
  return updated;
}

/**
 * Checks localStorage (and optional in-memory fallback) for a valid Spotify session.
 * - If access_token has >60s remaining, returns it immediately.
 * - If expired or within 60s of expiring and refresh_token exists, silently refreshes it.
 * - Returns null if no saved session exists.
 * - Throws SpotifySessionExpiredError if refresh fails with HTTP 400 / invalid_grant (clearing tokens first).
 */
export async function ensureValidSpotifySession(
  options?: {
    inMemorySession?: SpotifyTokenResult | null;
    clientId?: string;
    nowMs?: number;
    fetchImpl?: typeof fetch;
  }
): Promise<SpotifyTokenResult | null> {
  const now = options?.nowMs ?? Date.now();
  const fetchImpl = options?.fetchImpl ?? fetch;

  const stored = getStoredSpotifyTokens();
  const accessToken = stored.accessToken ?? options?.inMemorySession?.accessToken ?? null;
  const refreshToken = stored.refreshToken ?? options?.inMemorySession?.refreshToken ?? null;
  const expiresAt = stored.expiresAt || options?.inMemorySession?.expiresAt || 0;
  const clientId = (options?.clientId ?? getStoredClientId()).trim();

  if (!accessToken && !refreshToken) {
    return null;
  }

  if (accessToken && expiresAt - now > TOKEN_REFRESH_BUFFER_MS) {
    return { accessToken, refreshToken, expiresAt };
  }

  if (refreshToken && clientId) {
    return refreshSpotifyAccessToken(refreshToken, clientId, fetchImpl);
  }

  clearStoredSpotifyTokens();
  throw new SpotifySessionExpiredError('Your Spotify session expired. Please sign in again.');
}

/**
 * Rate-limit-safe Spotify Web API fetcher.
 * Automatically intercepts HTTP 429 responses, reads Retry-After (defaulting to 3s if absent),
 * sleeps, and retries. Also handles HTTP 401 by clearing tokens and throwing SpotifySessionExpiredError.
 */
export async function spotifyFetch<T>(
  url: string,
  resolveToken: () => Promise<string>,
  options?: SpotifyFetchOptions
): Promise<T> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const sleepImpl = options?.sleepImpl ?? defaultSleep;
  const maxRetries = options?.maxRetries ?? MAX_RATE_LIMIT_RETRIES;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const accessToken = await resolveToken();
    const res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status === 429) {
      if (attempt >= maxRetries) {
        throw new Error('Spotify API rate limit persisted after multiple automatic retries. Please try again shortly.');
      }
      const waitSeconds = parseRetryAfterSeconds(res.headers.get('Retry-After'));
      options?.onRateLimitWait?.(waitSeconds, attempt + 1);
      await sleepImpl(waitSeconds * 1000);
      continue;
    }

    if (res.status === 401) {
      clearStoredSpotifyTokens();
      throw new SpotifySessionExpiredError('Your Spotify session expired. Please sign in again.');
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Spotify API error (${res.status}): ${errText.slice(0, 140)}`);
    }

    return (await res.json()) as T;
  }

  throw new Error('Spotify API request failed unexpectedly.');
}

function parseReleaseYear(releaseDate?: string): number | null {
  if (!releaseDate) return null;
  const match = releaseDate.match(/^(\d{4})/);
  if (!match) return null;
  const y = Number(match[1]);
  return y >= 1900 && y <= 2030 ? y : null;
}

interface RawSpotifyArtist {
  id?: string;
  name?: string;
  genres?: string[];
  images?: Array<{ url?: string }>;
}

interface RawSpotifyTrack {
  id?: string | null;
  name?: string | null;
  type?: string;
  duration_ms?: number;
  artists?: Array<{ id?: string; name?: string }>;
  album?: { id?: string; name?: string; release_date?: string };
}

interface RawSpotifySavedAlbum {
  added_at?: string;
  album?: {
    id?: string;
    name?: string;
    release_date?: string;
    total_tracks?: number;
    artists?: Array<{ id?: string; name?: string }>;
    tracks?: {
      items?: RawSpotifyTrack[];
    };
  };
}

interface RawSpotifyPlaylistSummary {
  id?: string;
  name?: string;
  collaborative?: boolean;
  owner?: { id?: string; display_name?: string };
  tracks?: { total?: number };
  items?: { total?: number };
}

interface RawSpotifyPlaylistItemEntry {
  added_at?: string;
  item?: RawSpotifyTrack | null;
  track?: RawSpotifyTrack | null;
}

function mapArtist(raw: RawSpotifyArtist): SpotifyApiArtist {
  return {
    id: raw.id || crypto.randomUUID(),
    name: raw.name || 'Unknown Artist',
    genres: Array.isArray(raw.genres) ? raw.genres : [],
    imageUrl: raw.images?.[0]?.url,
  };
}

function mapTrack(
  raw: RawSpotifyTrack,
  overrides?: {
    addedAt?: string | null;
    albumId?: string;
    albumName?: string;
    releaseDate?: string;
    fallbackArtist?: string;
  }
): SpotifyApiTrack {
  const releaseDate = raw.album?.release_date || overrides?.releaseDate || '';
  const artistNames = (raw.artists ?? [])
    .map((a) => a.name?.trim())
    .filter((name): name is string => Boolean(name));
  const primaryArtist = artistNames[0] || overrides?.fallbackArtist || 'Unknown Artist';
  const finalArtists = artistNames.length > 0 ? artistNames : [primaryArtist];

  return {
    id: raw.id || `${raw.name || 'track'}:::${primaryArtist}`,
    name: raw.name || 'Unknown Track',
    artistName: primaryArtist,
    artists: finalArtists,
    albumId: raw.album?.id || overrides?.albumId,
    albumName: raw.album?.name || overrides?.albumName || 'Unknown Album',
    releaseDate,
    releaseYear: parseReleaseYear(releaseDate),
    durationMs: typeof raw.duration_ms === 'number' ? raw.duration_ms : 210_000,
    addedAt: overrides?.addedAt ?? null,
  };
}

function isMusicTrackItem(raw: RawSpotifyTrack | null | undefined): raw is RawSpotifyTrack {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.type && raw.type !== 'track') return false;
  if (!raw.name || typeof raw.name !== 'string' || !raw.name.trim()) return false;
  return true;
}

export interface FetchSnapshotOptions {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  paginationDelayMs?: number;
}

export async function fetchLiveSpotifySnapshot(
  resolveToken: () => Promise<string>,
  onProgress?: (progress: FetchProgress) => void,
  options?: FetchSnapshotOptions
): Promise<SpotifyApiSnapshot> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const sleepImpl = options?.sleepImpl ?? defaultSleep;
  const paginationDelayMs = options?.paginationDelayMs ?? PAGINATION_DELAY_MS;

  const counts: SyncItemCounts = {
    savedTracks: 0,
    savedTracksTotal: null,
    savedAlbums: 0,
    savedAlbumsTotal: null,
    followedArtists: 0,
    followedArtistsTotal: null,
    playlistsTotal: null,
    ownedPlaylists: 0,
    playlistsProcessed: 0,
    playlistItems: 0,
  };

  let lastProgress: FetchProgress = {
    stage: 'profile',
    step: 'Fetching user profile...',
    completedUnits: 1,
    totalUnits: 100,
    rateLimitWaitSeconds: null,
    counts: { ...counts },
  };

  const emit = (
    stage: FetchProgress['stage'],
    step: string,
    completedUnits: number,
    rateLimitWaitSeconds: number | null = null
  ) => {
    lastProgress = {
      stage,
      step,
      completedUnits: Math.min(100, Math.max(0, Math.round(completedUnits))),
      totalUnits: 100,
      rateLimitWaitSeconds,
      counts: { ...counts },
    };
    onProgress?.(lastProgress);
  };

  const apiGet = <T,>(url: string) =>
    spotifyFetch<T>(url, resolveToken, {
      fetchImpl,
      sleepImpl,
      onRateLimitWait: (waitSeconds, attempt) => {
        emit(
          lastProgress.stage,
          `Rate limited (HTTP 429) — waiting ${waitSeconds}s before retry #${attempt}...`,
          lastProgress.completedUnits,
          waitSeconds
        );
      },
    });

  // 1. User Profile (0% -> 4%)
  emit('profile', 'Fetching Spotify user profile...', 2);
  const profile = await apiGet<{ id?: string; display_name?: string }>('https://api.spotify.com/v1/me');
  const userId = profile.id || '';

  // 2. Top Artists & Top Tracks across 3 windows (4% -> 16%)
  const terms = ['short_term', 'medium_term', 'long_term'] as const;
  const topArtists: SpotifyApiSnapshot['topArtists'] = {
    short_term: [],
    medium_term: [],
    long_term: [],
  };
  const topTracks: SpotifyApiSnapshot['topTracks'] = {
    short_term: [],
    medium_term: [],
    long_term: [],
  };

  let progressCursor = 4;
  for (const term of terms) {
    emit('top', `Fetching top artists (${term.replace('_', ' ')})...`, progressCursor);
    const artistRes = await apiGet<{ items?: RawSpotifyArtist[] }>(
      `https://api.spotify.com/v1/me/top/artists?time_range=${term}&limit=50`
    );
    topArtists[term] = (artistRes.items ?? []).map(mapArtist);
    progressCursor += 2;
    await sleepImpl(paginationDelayMs);

    emit('top', `Fetching top tracks (${term.replace('_', ' ')})...`, progressCursor);
    const trackRes = await apiGet<{ items?: RawSpotifyTrack[] }>(
      `https://api.spotify.com/v1/me/top/tracks?time_range=${term}&limit=50`
    );
    topTracks[term] = (trackRes.items ?? []).map((t) => mapTrack(t));
    progressCursor += 2;
    await sleepImpl(paginationDelayMs);
  }

  // 3. Recently Played (16% -> 20%)
  emit('recent', 'Fetching recently played history...', 18);
  const recentRes = await apiGet<{
    items?: Array<{ played_at?: string; track?: RawSpotifyTrack }>;
  }>('https://api.spotify.com/v1/me/player/recently-played?limit=50');

  const recentlyPlayed: SpotifyRecentlyPlayedItem[] = (recentRes.items ?? [])
    .filter((i) => isMusicTrackItem(i.track))
    .map((i) => ({
      playedAt: i.played_at || new Date().toISOString(),
      track: mapTrack(i.track!),
    }));

  // 4. ALL Saved Tracks — uncapped pagination (20% -> 50%)
  const savedTracks: SpotifyApiTrack[] = [];
  let nextTracksUrl: string | null = 'https://api.spotify.com/v1/me/tracks?limit=50';
  while (nextTracksUrl) {
    const pct =
      counts.savedTracksTotal && counts.savedTracksTotal > 0
        ? 20 + Math.min(30, (counts.savedTracks / counts.savedTracksTotal) * 30)
        : 22;
    emit(
      'saved_tracks',
      counts.savedTracksTotal
        ? `Paginating saved tracks (${counts.savedTracks.toLocaleString()} / ${counts.savedTracksTotal.toLocaleString()})...`
        : `Paginating saved tracks (${counts.savedTracks.toLocaleString()} fetched)...`,
      pct
    );

    const pageRes: {
      items?: Array<{ added_at?: string; track?: RawSpotifyTrack | null }>;
      total?: number;
      next?: string | null;
    } = await apiGet(nextTracksUrl);

    if (typeof pageRes.total === 'number') {
      counts.savedTracksTotal = pageRes.total;
    }
    for (const item of pageRes.items ?? []) {
      if (isMusicTrackItem(item.track)) {
        savedTracks.push(mapTrack(item.track, { addedAt: item.added_at ?? null }));
      }
    }
    counts.savedTracks = savedTracks.length;
    nextTracksUrl = pageRes.next ?? null;
    if (nextTracksUrl) {
      await sleepImpl(paginationDelayMs);
    }
  }

  // 5. ALL Saved Albums — uncapped pagination (50% -> 65%)
  const savedAlbums: SpotifyApiSavedAlbum[] = [];
  const savedAlbumYears: number[] = [];
  let nextAlbumsUrl: string | null = 'https://api.spotify.com/v1/me/albums?limit=50';
  while (nextAlbumsUrl) {
    const pct =
      counts.savedAlbumsTotal && counts.savedAlbumsTotal > 0
        ? 50 + Math.min(15, (counts.savedAlbums / counts.savedAlbumsTotal) * 15)
        : 52;
    emit(
      'saved_albums',
      counts.savedAlbumsTotal
        ? `Paginating saved albums (${counts.savedAlbums.toLocaleString()} / ${counts.savedAlbumsTotal.toLocaleString()})...`
        : `Paginating saved albums (${counts.savedAlbums.toLocaleString()} fetched)...`,
      pct
    );

    const albumRes: {
      items?: RawSpotifySavedAlbum[];
      total?: number;
      next?: string | null;
    } = await apiGet(nextAlbumsUrl);

    if (typeof albumRes.total === 'number') {
      counts.savedAlbumsTotal = albumRes.total;
    }

    for (const entry of albumRes.items ?? []) {
      const alb = entry.album;
      if (!alb) continue;
      const releaseDate = alb.release_date || '';
      const releaseYear = parseReleaseYear(releaseDate);
      if (releaseYear) savedAlbumYears.push(releaseYear);

      const albumArtists = (alb.artists ?? [])
        .map((a) => a.name?.trim())
        .filter((n): n is string => Boolean(n));
      const primaryArtist = albumArtists[0] || 'Unknown Artist';
      const albumId = alb.id || `${alb.name || 'album'}:::${primaryArtist}`;
      const albumName = alb.name || 'Unknown Album';

      const albumTracks: SpotifyApiTrack[] = (alb.tracks?.items ?? [])
        .filter((t) => isMusicTrackItem(t))
        .map((t) =>
          mapTrack(t, {
            addedAt: entry.added_at ?? null,
            albumId,
            albumName,
            releaseDate,
            fallbackArtist: primaryArtist,
          })
        );

      savedAlbums.push({
        id: albumId,
        name: albumName,
        artistName: primaryArtist,
        artists: albumArtists.length > 0 ? albumArtists : [primaryArtist],
        releaseDate,
        releaseYear,
        totalTracks: typeof alb.total_tracks === 'number' ? alb.total_tracks : albumTracks.length,
        addedAt: entry.added_at ?? null,
        tracks: albumTracks,
      });
    }

    counts.savedAlbums = savedAlbums.length;
    nextAlbumsUrl = albumRes.next ?? null;
    if (nextAlbumsUrl) {
      await sleepImpl(paginationDelayMs);
    }
  }

  // 6. ALL Followed Artists — cursor pagination via cursors.after (65% -> 75%)
  const followedArtists: SpotifyApiArtist[] = [];
  const seenFollowedIds = new Set<string>();
  const seenCursors = new Set<string>();
  let nextAfterCursor: string | null = '';

  while (nextAfterCursor !== null) {
    const pct =
      counts.followedArtistsTotal && counts.followedArtistsTotal > 0
        ? 65 + Math.min(10, (counts.followedArtists / counts.followedArtistsTotal) * 10)
        : 67;
    emit(
      'followed_artists',
      counts.followedArtistsTotal
        ? `Paginating followed artists (${counts.followedArtists.toLocaleString()} / ${counts.followedArtistsTotal.toLocaleString()})...`
        : `Paginating followed artists (${counts.followedArtists.toLocaleString()} fetched)...`,
      pct
    );

    const followingUrl = nextAfterCursor
      ? `https://api.spotify.com/v1/me/following?type=artist&limit=50&after=${encodeURIComponent(nextAfterCursor)}`
      : 'https://api.spotify.com/v1/me/following?type=artist&limit=50';

    const followRes: {
      artists?: {
        items?: RawSpotifyArtist[];
        total?: number;
        cursors?: { after?: string | null };
        next?: string | null;
      };
    } = await apiGet(followingUrl);

    const artistsBlock = followRes.artists;
    if (typeof artistsBlock?.total === 'number') {
      counts.followedArtistsTotal = artistsBlock.total;
    }

    const batch = artistsBlock?.items ?? [];
    for (const rawArtist of batch) {
      const mapped = mapArtist(rawArtist);
      if (!seenFollowedIds.has(mapped.id)) {
        seenFollowedIds.add(mapped.id);
        followedArtists.push(mapped);
      }
    }
    counts.followedArtists = followedArtists.length;

    const after = artistsBlock?.cursors?.after ?? null;
    if (!after || batch.length === 0 || seenCursors.has(after)) {
      nextAfterCursor = null;
    } else {
      seenCursors.add(after);
      nextAfterCursor = after;
      await sleepImpl(paginationDelayMs);
    }
  }

  // 7. ALL User Playlists -> Filter to owner.id === user.id || collaborative === true (75% -> 82%)
  const matchingPlaylists: RawSpotifyPlaylistSummary[] = [];
  let nextPlaylistsUrl: string | null = 'https://api.spotify.com/v1/me/playlists?limit=50';
  let scannedPlaylistsCount = 0;

  while (nextPlaylistsUrl) {
    emit(
      'playlists',
      counts.playlistsTotal
        ? `Scanning playlists (${scannedPlaylistsCount} / ${counts.playlistsTotal} · ${matchingPlaylists.length} owned/collab)...`
        : `Scanning user playlists (${scannedPlaylistsCount} checked)...`,
      78
    );

    const plRes: {
      items?: RawSpotifyPlaylistSummary[];
      total?: number;
      next?: string | null;
    } = await apiGet(nextPlaylistsUrl);

    if (typeof plRes.total === 'number') {
      counts.playlistsTotal = plRes.total;
    }

    for (const pl of plRes.items ?? []) {
      scannedPlaylistsCount++;
      if (!pl || !pl.id) continue;
      const isOwned = Boolean(userId && pl.owner?.id === userId);
      const isCollab = pl.collaborative === true;
      if (isOwned || isCollab) {
        matchingPlaylists.push(pl);
      }
    }
    counts.ownedPlaylists = matchingPlaylists.length;
    nextPlaylistsUrl = plRes.next ?? null;
    if (nextPlaylistsUrl) {
      await sleepImpl(paginationDelayMs);
    }
  }

  // 8. Paginate each owned/collaborative playlist via /v1/playlists/{id}/items?limit=50 (82% -> 99%)
  const ownedPlaylists: SpotifyApiPlaylist[] = [];
  for (let idx = 0; idx < matchingPlaylists.length; idx++) {
    const pl = matchingPlaylists[idx];
    const plId = pl.id!;
    const plTracks: SpotifyApiTrack[] = [];
    let nextItemsUrl: string | null = `https://api.spotify.com/v1/playlists/${encodeURIComponent(plId)}/items?limit=50`;

    try {
      while (nextItemsUrl) {
        const pct =
          matchingPlaylists.length > 0
            ? 82 + Math.min(17, ((idx + 0.5) / matchingPlaylists.length) * 17)
            : 95;
        emit(
          'playlist_items',
          `Syncing playlist ${idx + 1}/${matchingPlaylists.length}: "${pl.name || 'Untitled'}" (${counts.playlistItems.toLocaleString()} items)...`,
          pct
        );

        const itemsRes: {
          items?: RawSpotifyPlaylistItemEntry[];
          next?: string | null;
        } = await apiGet(nextItemsUrl);

        for (const entry of itemsRes.items ?? []) {
          if (!entry || typeof entry !== 'object') continue;
          // Read `item` object per Spotify /items specification (gracefully fallback to `track` if present, skip null/episode items)
          const rawItem = entry.item ?? entry.track ?? null;
          if (!isMusicTrackItem(rawItem)) continue;
          plTracks.push(mapTrack(rawItem, { addedAt: entry.added_at ?? null }));
          counts.playlistItems++;
        }

        nextItemsUrl = itemsRes.next ?? null;
        if (nextItemsUrl) {
          await sleepImpl(paginationDelayMs);
        }
      }
    } catch (err) {
      // Rethrow session expiry so auth handling kicks in; skip individual inaccessible playlists cleanly
      if (err instanceof SpotifySessionExpiredError) {
        throw err;
      }
    }

    counts.playlistsProcessed = idx + 1;
    ownedPlaylists.push({
      id: plId,
      name: pl.name || 'Untitled Playlist',
      ownerId: pl.owner?.id || userId,
      ownerName: pl.owner?.display_name || profile.display_name || 'Owner',
      collaborative: pl.collaborative === true,
      totalReportedItems: pl.items?.total ?? pl.tracks?.total ?? plTracks.length,
      tracks: plTracks,
    });

    if (idx < matchingPlaylists.length - 1) {
      await sleepImpl(paginationDelayMs);
    }
  }

  emit(
    'done',
    `Full library sync complete: ${counts.savedTracks.toLocaleString()} saved tracks, ${counts.savedAlbums.toLocaleString()} albums, ${counts.followedArtists.toLocaleString()} followed artists, ${counts.ownedPlaylists} playlists.`,
    100
  );

  return {
    fetchedAt: new Date().toISOString(),
    userId,
    userDisplayName: profile.display_name || 'Spotify Listener',
    topArtists,
    topTracks,
    recentlyPlayed,
    savedTracks,
    savedAlbums,
    savedAlbumsCount: savedAlbums.length,
    savedAlbumYears,
    followedArtists,
    ownedPlaylists,
  };
}
