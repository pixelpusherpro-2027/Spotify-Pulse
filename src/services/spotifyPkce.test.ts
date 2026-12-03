import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearStoredSpotifyTokens,
  createPkceSession,
  DEFAULT_RETRY_AFTER_SECONDS,
  ensureValidSpotifySession,
  exchangePkceCodeDirect,
  fetchLiveSpotifySnapshot,
  generatePkceChallenge,
  getStoredClientId,
  getStoredSpotifyTokens,
  PAGINATION_DELAY_MS,
  parseRetryAfterSeconds,
  refreshSpotifyAccessToken,
  saveStoredClientId,
  saveStoredSpotifyTokens,
  SPOTIFY_SCOPES,
  spotifyFetch,
  SpotifySessionExpiredError,
  validateSpotifyClientId,
  type FetchProgress,
} from './spotifyPkce';

function installMockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  (globalThis as unknown as { window?: { localStorage: Storage } }).window = {
    localStorage: mockStorage,
  };
  return store;
}

test('PKCE SHA-256 code challenge matches RFC 7636 Appendix B test vector', async () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const actual = await generatePkceChallenge(verifier);
  assert.equal(actual, expectedChallenge);
});

test('SPOTIFY_SCOPES includes user-follow-read and createPkceSession builds valid authorize URL', async () => {
  const scopes = SPOTIFY_SCOPES.split(' ');
  assert.ok(scopes.includes('user-top-read'));
  assert.ok(scopes.includes('user-read-recently-played'));
  assert.ok(scopes.includes('user-library-read'));
  assert.ok(scopes.includes('playlist-read-private'));
  assert.ok(scopes.includes('user-follow-read'));

  const session = await createPkceSession(
    '4a9c8e12b3f04d9ea12c89f760b21a34',
    'https://example.run.app/auth/callback'
  );
  const parsed = new URL(session.authUrl);
  assert.equal(parsed.origin, 'https://accounts.spotify.com');
  assert.equal(parsed.pathname, '/authorize');
  assert.equal(parsed.searchParams.get('client_id'), session.clientId);
  assert.equal(parsed.searchParams.get('scope'), SPOTIFY_SCOPES);
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(parsed.searchParams.get('code_challenge'), session.codeChallenge);
});

test('exchangePkceCodeDirect rejects state mismatches and persists tokens + refresh_token to localStorage on success', async () => {
  installMockLocalStorage();

  await assert.rejects(
    () =>
      exchangePkceCodeDirect({
        code: 'auth_code_123',
        returnedState: 'wrong_state',
        expectedState: 'expected_state',
        codeVerifier: 'verifier_abc',
        clientId: '4a9c8e12b3f04d9ea12c89f760b21a34',
        redirectUri: 'https://example.run.app/auth/callback',
      }),
    /state verification failed/i
  );

  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        access_token: 'mock_access_1',
        refresh_token: 'mock_refresh_1',
        expires_in: 3600,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const result = await exchangePkceCodeDirect(
    {
      code: 'auth_code_xyz',
      returnedState: 'state_999',
      expectedState: 'state_999',
      codeVerifier: 'in_memory_verifier_secret',
      clientId: '4a9c8e12b3f04d9ea12c89f760b21a34',
      redirectUri: 'https://example.run.app/auth/callback',
    },
    mockFetch
  );

  assert.equal(result.accessToken, 'mock_access_1');
  assert.equal(result.refreshToken, 'mock_refresh_1');
  const stored = getStoredSpotifyTokens();
  assert.equal(stored.accessToken, 'mock_access_1');
  assert.equal(stored.refreshToken, 'mock_refresh_1');
  assert.equal(getStoredClientId(), '4a9c8e12b3f04d9ea12c89f760b21a34');
});

test('ensureValidSpotifySession reuses token with >60s left without calling fetch', async () => {
  installMockLocalStorage();
  const now = 1_700_000_000_000;
  saveStoredClientId('4a9c8e12b3f04d9ea12c89f760b21a34');
  saveStoredSpotifyTokens({
    accessToken: 'still_valid_token',
    refreshToken: 'saved_refresh_token',
    expiresAt: now + 120_000,
  });

  let fetchCalls = 0;
  const mockFetch = (async () => {
    fetchCalls++;
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  const session = await ensureValidSpotifySession({ nowMs: now, fetchImpl: mockFetch });
  assert.equal(fetchCalls, 0);
  assert.equal(session?.accessToken, 'still_valid_token');
});

test('ensureValidSpotifySession silently refreshes within 60s of expiry and preserves existing refresh_token if none returned', async () => {
  installMockLocalStorage();
  const now = 1_700_000_000_000;
  saveStoredClientId('4a9c8e12b3f04d9ea12c89f760b21a34');
  saveStoredSpotifyTokens({
    accessToken: 'soon_expiring_token',
    refreshToken: 'original_refresh_token',
    expiresAt: now + 30_000,
  });

  let capturedForm = '';
  const mockFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    capturedForm = String(init?.body ?? '');
    return new Response(
      JSON.stringify({ access_token: 'refreshed_access_token', expires_in: 3600 }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const session = await ensureValidSpotifySession({ nowMs: now, fetchImpl: mockFetch });
  const form = new URLSearchParams(capturedForm);
  assert.equal(form.get('grant_type'), 'refresh_token');
  assert.equal(form.get('refresh_token'), 'original_refresh_token');
  assert.equal(form.get('client_id'), '4a9c8e12b3f04d9ea12c89f760b21a34');

  assert.equal(session?.accessToken, 'refreshed_access_token');
  assert.equal(session?.refreshToken, 'original_refresh_token');

  const stored = getStoredSpotifyTokens();
  assert.equal(stored.accessToken, 'refreshed_access_token');
  assert.equal(stored.refreshToken, 'original_refresh_token');
});

test('refreshSpotifyAccessToken overwrites refresh_token when rotated by Spotify', async () => {
  installMockLocalStorage();
  saveStoredClientId('4a9c8e12b3f04d9ea12c89f760b21a34');
  saveStoredSpotifyTokens({
    accessToken: 'old_token',
    refreshToken: 'old_refresh',
    expiresAt: 0,
  });

  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        access_token: 'new_token',
        refresh_token: 'rotated_refresh',
        expires_in: 3600,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const refreshed = await refreshSpotifyAccessToken(
    'old_refresh',
    '4a9c8e12b3f04d9ea12c89f760b21a34',
    mockFetch
  );
  assert.equal(refreshed.refreshToken, 'rotated_refresh');
  assert.equal(getStoredSpotifyTokens().refreshToken, 'rotated_refresh');
});

test('refreshSpotifyAccessToken clears tokens immediately without retrying on HTTP 400 / invalid_grant while keeping Client ID', async () => {
  installMockLocalStorage();
  const clientId = '4a9c8e12b3f04d9ea12c89f760b21a34';
  saveStoredClientId(clientId);
  saveStoredSpotifyTokens({
    accessToken: 'expired_token',
    refreshToken: 'revoked_refresh_token',
    expiresAt: 0,
  });

  let attempts = 0;
  const mockFetch = (async () => {
    attempts++;
    return new Response(
      JSON.stringify({ error: 'invalid_grant', error_description: 'Refresh token revoked' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  await assert.rejects(
    () => refreshSpotifyAccessToken('revoked_refresh_token', clientId, mockFetch),
    (err: unknown) => err instanceof SpotifySessionExpiredError
  );

  assert.equal(attempts, 1, 'Must not retry on HTTP 400 / invalid_grant');
  const stored = getStoredSpotifyTokens();
  assert.equal(stored.accessToken, null);
  assert.equal(stored.refreshToken, null);
  assert.equal(stored.expiresAt, 0);
  assert.equal(getStoredClientId(), clientId, 'Client ID must stay intact');
});

test('clearStoredSpotifyTokens clears tokens while keeping saved Client ID intact', () => {
  installMockLocalStorage();
  const clientId = '4a9c8e12b3f04d9ea12c89f760b21a34';
  saveStoredClientId(clientId);
  saveStoredSpotifyTokens({
    accessToken: 'tok',
    refreshToken: 'ref',
    expiresAt: Date.now() + 3600_000,
  });

  clearStoredSpotifyTokens();
  const stored = getStoredSpotifyTokens();
  assert.equal(stored.accessToken, null);
  assert.equal(stored.refreshToken, null);
  assert.equal(stored.expiresAt, 0);
  assert.equal(getStoredClientId(), clientId);
  assert.equal(validateSpotifyClientId(clientId), true);
});

test('spotifyFetch retries HTTP 429 honoring Retry-After header and defaults to 3s when absent', async () => {
  assert.equal(parseRetryAfterSeconds('5'), 5);
  assert.equal(parseRetryAfterSeconds(null), DEFAULT_RETRY_AFTER_SECONDS);
  assert.equal(parseRetryAfterSeconds('invalid'), DEFAULT_RETRY_AFTER_SECONDS);

  const sleptMs: number[] = [];
  let calls = 0;
  const mockFetch = (async () => {
    calls++;
    if (calls === 1) {
      return new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '5' } });
    }
    if (calls === 2) {
      return new Response('Too Many Requests', { status: 429 }); // absent header -> default 3s
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const data = await spotifyFetch<{ ok: boolean }>(
    'https://api.spotify.com/v1/me',
    async () => 'valid_token',
    {
      fetchImpl: mockFetch,
      sleepImpl: async (ms) => {
        sleptMs.push(ms);
      },
    }
  );

  assert.deepEqual(data, { ok: true });
  assert.equal(calls, 3);
  assert.deepEqual(sleptMs, [5000, 3000]);
});

test('fetchLiveSpotifySnapshot paginates uncapped library, cursor-paginated followed artists, and owned/collab playlists /items with 100ms pacing', async () => {
  const sleepCalls: number[] = [];
  const requestedUrls: string[] = [];
  const progressLog: FetchProgress[] = [];

  // Build 12 pages of 50 saved tracks = 600 tracks (proving >500 cap is removed)
  const makeTrack = (id: string, name: string, artist: string, album: string, year: number) => ({
    id,
    name,
    type: 'track',
    duration_ms: 210_000,
    artists: [{ id: `art_${artist}`, name: artist }],
    album: { id: `alb_${album}`, name: album, release_date: `${year}-05-01` },
  });

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    const json = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url === 'https://api.spotify.com/v1/me') {
      return json({ id: 'user_42', display_name: 'Deep Listener' });
    }
    if (url.includes('/v1/me/top/artists')) {
      return json({ items: [{ id: 'a1', name: 'Radiohead', genres: ['art rock'] }] });
    }
    if (url.includes('/v1/me/top/tracks')) {
      return json({ items: [makeTrack('t_top', 'Reckoner', 'Radiohead', 'In Rainbows', 2007)] });
    }
    if (url.includes('/v1/me/player/recently-played')) {
      return json({ items: [] });
    }
    if (url.startsWith('https://api.spotify.com/v1/me/tracks')) {
      const u = new URL(url);
      const offset = Number(u.searchParams.get('offset') ?? '0');
      const items = Array.from({ length: 50 }, (_, i) => ({
        added_at: '2025-04-12T10:00:00Z',
        track: makeTrack(`st_${offset + i}`, `Track ${offset + i}`, 'Radiohead', 'In Rainbows', 2007),
      }));
      const next = offset + 50 < 600 ? `https://api.spotify.com/v1/me/tracks?limit=50&offset=${offset + 50}` : null;
      return json({ items, total: 600, next });
    }
    if (url.startsWith('https://api.spotify.com/v1/me/albums')) {
      return json({
        items: [
          {
            added_at: '2024-11-01T12:00:00Z',
            album: {
              id: 'alb_kida',
              name: 'Kid A',
              release_date: '2000-10-02',
              total_tracks: 1,
              artists: [{ id: 'a1', name: 'Radiohead' }],
              tracks: { items: [makeTrack('t_kida_1', 'Everything In Its Right Place', 'Radiohead', 'Kid A', 2000)] },
            },
          },
        ],
        total: 1,
        next: null,
      });
    }
    if (url.startsWith('https://api.spotify.com/v1/me/following')) {
      const u = new URL(url);
      const after = u.searchParams.get('after');
      if (!after) {
        return json({
          artists: {
            items: [{ id: 'f1', name: 'Radiohead', genres: ['art rock'] }],
            total: 2,
            cursors: { after: 'cursor_page_2' },
          },
        });
      }
      return json({
        artists: {
          items: [{ id: 'f2', name: 'Khruangbin', genres: ['funk'] }],
          total: 2,
          cursors: { after: null },
        },
      });
    }
    if (url.startsWith('https://api.spotify.com/v1/me/playlists')) {
      return json({
        items: [
          { id: 'pl_owned', name: 'Owned Mix', collaborative: false, owner: { id: 'user_42', display_name: 'Deep Listener' } },
          { id: 'pl_collab', name: 'Collab Crate', collaborative: true, owner: { id: 'other_99', display_name: 'Friend' } },
          { id: 'pl_skip', name: 'Editorial Playlist', collaborative: false, owner: { id: 'spotify', display_name: 'Spotify' } },
        ],
        total: 3,
        next: null,
      });
    }
    if (url === 'https://api.spotify.com/v1/playlists/pl_owned/items?limit=50') {
      return json({
        items: [
          { added_at: '2025-06-01T00:00:00Z', item: makeTrack('pl_t1', 'Owned Track', 'Khruangbin', 'Mordechai', 2020) },
          { added_at: '2025-06-02T00:00:00Z', item: null }, // null deleted track
          { added_at: '2025-06-03T00:00:00Z', item: { id: 'ep_1', name: 'Podcast Ep', type: 'episode', duration_ms: 900_000 } }, // episode skipped
        ],
        next: null,
      });
    }
    if (url === 'https://api.spotify.com/v1/playlists/pl_collab/items?limit=50') {
      return json({
        items: [
          { added_at: '2025-07-01T00:00:00Z', item: makeTrack('pl_t2', 'Collab Cut', 'Nujabes', 'Modal Soul', 2005) },
        ],
        next: null,
      });
    }
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  const snapshot = await fetchLiveSpotifySnapshot(
    async () => 'tok_abc',
    (p) => progressLog.push(p),
    {
      fetchImpl: mockFetch,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      paginationDelayMs: PAGINATION_DELAY_MS,
    }
  );

  assert.equal(snapshot.userId, 'user_42');
  assert.equal(snapshot.savedTracks.length, 600, 'Should paginate beyond old 500-item cap');
  assert.equal(snapshot.savedTracks[0].addedAt, '2025-04-12T10:00:00Z');
  assert.equal(snapshot.savedAlbums?.length, 1);
  assert.equal(snapshot.followedArtists?.length, 2);
  assert.equal(snapshot.ownedPlaylists?.length, 2, 'Should keep owned & collab playlists and skip non-owned editorial');
  assert.equal(snapshot.ownedPlaylists?.[0].tracks.length, 1, 'Should gracefully ignore null & episode items');
  assert.equal(snapshot.ownedPlaylists?.[1].tracks[0].name, 'Collab Cut');
  assert.ok(
    !requestedUrls.some((u) => u.includes('pl_skip')),
    'Must not fetch items for non-owned non-collaborative playlists'
  );
  assert.ok(
    requestedUrls.includes('https://api.spotify.com/v1/playlists/pl_owned/items?limit=50'),
    'Must use /v1/playlists/{id}/items endpoint'
  );
  assert.ok(
    sleepCalls.every((ms) => ms === PAGINATION_DELAY_MS) && sleepCalls.length >= 15,
    'Should insert 100ms pagination delays between requests'
  );
  const finalProgress = progressLog[progressLog.length - 1];
  assert.equal(finalProgress.counts.savedTracks, 600);
  assert.equal(finalProgress.counts.followedArtists, 2);
  assert.equal(finalProgress.counts.ownedPlaylists, 2);
  assert.equal(finalProgress.counts.playlistItems, 2);
});
