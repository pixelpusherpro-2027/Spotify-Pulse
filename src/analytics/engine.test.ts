import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyArchetype,
  computeAnalyticsBundle,
  computeCadenceAndSessions,
  computeGini,
  computeHHI,
  computeKaplanMeier,
  computeLinearRegression,
  parseRawStreamEntries,
} from './engine';
import { generateSyntheticDemoDataset } from './demoData';
import { buildExecutiveMarkdownReport, buildExecutiveSummaryPayload } from './exportUtils';
import {
  computeNextVisibleLimit,
  DEFAULT_VISIBLE_LIMIT,
  getPaginationMeta,
} from '../components/TablePaginationFooter';
import type { RawStreamEntry } from './types';

test('Gini coefficient returns 0 for perfect equality and approaches 1 for concentration', () => {
  assert.equal(computeGini([100, 100, 100, 100]), 0);
  const skewed = computeGini([1, 1, 1, 1, 996]);
  assert.ok(skewed > 0.78 && skewed < 0.82, `Expected ~0.796, got ${skewed}`);
  assert.equal(computeGini([]), 0);
  assert.equal(computeGini([500]), 0);
});

test('HHI calculates exact standard 0-10000 and normalized values', () => {
  // Equal 4-way split => 4 * (25^2) = 2500
  const eq4 = computeHHI([25, 25, 25, 25]);
  assert.equal(Math.round(eq4.hhi), 2500);
  assert.equal(eq4.normalized, 0.25);

  // Monopoly => 10000
  const mono = computeHHI([1000]);
  assert.equal(Math.round(mono.hhi), 10000);
});

test('User Archetype classifies Loyalist, Balanced, and Grazer thresholds accurately', () => {
  assert.equal(classifyArchetype(50), 'Loyalist');
  assert.equal(classifyArchetype(68.4), 'Loyalist');
  assert.equal(classifyArchetype(49.9), 'Balanced');
  assert.equal(classifyArchetype(20), 'Balanced');
  assert.equal(classifyArchetype(19.9), 'Grazer');
});

test('OLS linear regression & Pearson r compute exact slope and correlation', () => {
  const res = computeLinearRegression([
    { x: 1, y: 4 },
    { x: 2, y: 7 },
    { x: 3, y: 10 },
    { x: 4, y: 13 },
  ]);
  assert.equal(res.pearsonR, 1);
  assert.equal(res.slope, 3);
  assert.equal(res.intercept, 1);
});

test('Data cleaning removes null podcast entries and sorts chronologically', () => {
  const raw: RawStreamEntry[] = [
    {
      ts: '2026-05-02T12:00:00.000Z',
      ms_played: 180_000,
      master_metadata_track_name: 'Track B',
      master_metadata_album_artist_name: 'Artist B',
      master_metadata_album_album_name: 'Album B',
    },
    {
      ts: '2026-05-01T12:00:00.000Z',
      ms_played: 1_200_000,
      master_metadata_track_name: null,
      master_metadata_album_artist_name: null,
      master_metadata_album_album_name: null,
    },
    {
      ts: '2026-05-01T10:00:00.000Z',
      ms_played: 15_000,
      master_metadata_track_name: 'Track A',
      master_metadata_album_artist_name: 'Artist A',
      master_metadata_album_album_name: 'Album A',
      skipped: true,
      reason_end: 'fwdbtn',
    },
  ];

  const cleaned = parseRawStreamEntries(raw);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].trackName, 'Track A');
  assert.equal(cleaned[1].trackName, 'Track B');
  assert.equal(cleaned[0].skipped, true);
});

test('Kaplan-Meier survival computes exact survival probability at 30s threshold', () => {
  // 10 plays: 2 skipped at 10s, 3 skipped at 25s, 5 completed at 200s
  // Survival past 30s should be exactly (1 - 2/10) * (1 - 3/8) = 0.8 * 0.625 = 0.50 => 50%
  const raw: RawStreamEntry[] = [
    ...Array.from({ length: 2 }, (_, i) => ({
      ts: `2026-05-01T10:0${i}:00.000Z`,
      ms_played: 10_000,
      master_metadata_track_name: `S${i}`,
      master_metadata_album_artist_name: 'A',
      master_metadata_album_album_name: 'Alb',
      skipped: true,
      reason_start: 'fwdbtn',
      reason_end: 'fwdbtn',
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      ts: `2026-05-01T10:1${i}:00.000Z`,
      ms_played: 25_000,
      master_metadata_track_name: `M${i}`,
      master_metadata_album_artist_name: 'A',
      master_metadata_album_album_name: 'Alb',
      skipped: true,
      reason_start: 'trackdone',
      reason_end: 'fwdbtn',
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      ts: `2026-05-01T10:2${i}:00.000Z`,
      ms_played: 200_000,
      master_metadata_track_name: `C${i}`,
      master_metadata_album_artist_name: 'A',
      master_metadata_album_album_name: 'Alb',
      skipped: false,
      reason_start: 'clickrow',
      reason_end: 'trackdone',
    })),
  ];

  const km = computeKaplanMeier(parseRawStreamEntries(raw));
  assert.equal(km.survivalAt30sPct, 50);
  assert.equal(km.overallSkipRatePct, 50);
  assert.equal(km.medianSurvivalSeconds, 25);
});

test('Sessionization splits on >30m gaps and detects >=3 consecutive micro-loops', () => {
  const baseMs = Date.parse('2026-06-01T14:00:00.000Z');
  const raw: RawStreamEntry[] = [
    // Session 1: 4 consecutive plays of Reference Track
    ...[0, 1, 2, 3].map((k) => ({
      ts: new Date(baseMs + k * 200_000).toISOString(),
      ms_played: 195_000,
      master_metadata_track_name: 'Reference Cut',
      master_metadata_album_artist_name: 'Studio Band',
      master_metadata_album_album_name: 'Master Tape',
    })),
    // Session 2: 45 minutes later (new session), 2 consecutive plays (not a micro-loop)
    ...[0, 1].map((k) => ({
      ts: new Date(baseMs + 4 * 200_000 + 45 * 60_000 + k * 200_000).toISOString(),
      ms_played: 180_000,
      master_metadata_track_name: 'Other Track',
      master_metadata_album_artist_name: 'Another Artist',
      master_metadata_album_album_name: 'LP',
    })),
  ];

  const cadence = computeCadenceAndSessions(parseRawStreamEntries(raw));
  assert.equal(cadence.totalSessions, 2);
  assert.equal(cadence.microLoops.length, 1);
  assert.equal(cadence.microLoops[0].trackName, 'Reference Cut');
  assert.equal(cadence.microLoops[0].repeatCount, 4);
});

test('Synthetic demo dataset computes complete 7-module analytics and strips raw logs from executive payload', () => {
  const demo = generateSyntheticDemoDataset();
  assert.ok(demo.records.length > 2500, 'Expected rich multi-year synthetic records');

  const bundle = computeAnalyticsBundle(demo.records, demo.apiSnapshot, {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });

  assert.ok(bundle.kpis.totalHours > 100);
  assert.ok(bundle.concentration.gini > 0.4 && bundle.concentration.gini < 0.95);
  assert.ok(bundle.bivariate.pearsonR > 0.7);
  assert.ok(bundle.skipSurvival && bundle.skipSurvival.survivalAt30sPct < 95);
  assert.ok(bundle.cadence && bundle.cadence.microLoops.length >= 5);
  assert.ok(bundle.discovery && bundle.discovery.monthlySeries.length === 18);
  assert.ok(bundle.rankDrift.risersCount >= 3 && bundle.rankDrift.evergreenCount >= 3);
  assert.ok(bundle.libraryAnalytics, 'Expected libraryAnalytics in demo bundle');
  assert.ok(bundle.libraryAnalytics.deduplicatedUniqueTracks > 200);
  assert.ok(bundle.libraryAnalytics.curationVelocityMonthly.length >= 12);
  assert.ok(bundle.libraryAnalytics.artistCatalogDepth.length >= 15);
  assert.ok(bundle.libraryAnalytics.deepArchiveOutsideTop50.length >= 2);

  const summary = buildExecutiveSummaryPayload(bundle, 'demo', {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });
  assert.equal('rawStreams' in summary, false);
  assert.equal('streams' in summary, false);
  assert.ok(summary.fullLibrary, 'Executive summary must include fullLibrary aggregates');
  assert.equal(
    summary.fullLibrary.deduplicatedTotals.uniqueTracks,
    bundle.libraryAnalytics.deduplicatedUniqueTracks
  );
  assert.ok(JSON.stringify(summary).length < 30_000);
});

test('computeLibraryAnalytics deduplicates across Saved Tracks + Saved Albums + Owned Playlists and computes Curation Velocity & Catalog Depth', () => {
  const snapshot = {
    fetchedAt: '2026-12-01T20:00:00.000Z',
    userId: 'u_test',
    userDisplayName: 'Test Curator',
    topArtists: {
      long_term: [{ id: 'a1', name: 'Radiohead', genres: ['art rock'] }],
      medium_term: [{ id: 'a1', name: 'Radiohead', genres: ['art rock'] }],
      short_term: [{ id: 'a1', name: 'Radiohead', genres: ['art rock'] }],
    },
    topTracks: { long_term: [], medium_term: [], short_term: [] },
    recentlyPlayed: [],
    savedTracks: [
      {
        id: 'tr_shared',
        name: 'Reckoner',
        artistName: 'Radiohead',
        artists: ['Radiohead'],
        albumId: 'alb_inrainbows',
        albumName: 'In Rainbows',
        releaseDate: '2007-10-10',
        releaseYear: 2007,
        durationMs: 290_000,
        addedAt: '2024-05-10T10:00:00.000Z',
      },
      {
        id: 'tr_archive_1',
        name: 'Energy Flow',
        artistName: 'Ryuichi Sakamoto',
        artists: ['Ryuichi Sakamoto'],
        albumId: 'alb_bttb',
        albumName: 'BTTB',
        releaseDate: '1998-11-26',
        releaseYear: 1998,
        durationMs: 270_000,
        addedAt: '2025-02-14T10:00:00.000Z',
      },
    ],
    savedAlbums: [
      {
        id: 'alb_inrainbows', // duplicate album id with savedTracks
        name: 'In Rainbows',
        artistName: 'Radiohead',
        artists: ['Radiohead'],
        releaseDate: '2007-10-10',
        releaseYear: 2007,
        totalTracks: 2,
        addedAt: '2024-05-10T10:00:00.000Z',
        tracks: [
          {
            id: 'tr_shared', // duplicate track id with savedTracks
            name: 'Reckoner',
            artistName: 'Radiohead',
            artists: ['Radiohead'],
            albumId: 'alb_inrainbows',
            albumName: 'In Rainbows',
            releaseDate: '2007-10-10',
            releaseYear: 2007,
            durationMs: 290_000,
            addedAt: '2024-05-10T10:00:00.000Z',
          },
          {
            id: 'tr_alb_only',
            name: 'Nude',
            artistName: 'Radiohead',
            artists: ['Radiohead'],
            albumId: 'alb_inrainbows',
            albumName: 'In Rainbows',
            releaseDate: '2007-10-10',
            releaseYear: 2007,
            durationMs: 255_000,
            addedAt: '2024-05-10T10:00:00.000Z',
          },
        ],
      },
    ],
    savedAlbumsCount: 1,
    savedAlbumYears: [2007],
    followedArtists: [
      { id: 'a1', name: 'Radiohead', genres: ['art rock'] },
      { id: 'a2', name: 'Ryuichi Sakamoto', genres: ['ambient'] },
    ],
    ownedPlaylists: [
      {
        id: 'pl_1',
        name: 'Studio Picks',
        ownerId: 'u_test',
        ownerName: 'Test Curator',
        collaborative: false,
        totalReportedItems: 2,
        tracks: [
          {
            id: 'tr_shared', // duplicate with savedTracks
            name: 'Reckoner',
            artistName: 'Radiohead',
            artists: ['Radiohead'],
            albumId: 'alb_inrainbows',
            albumName: 'In Rainbows',
            releaseDate: '2007-10-10',
            releaseYear: 2007,
            durationMs: 290_000,
            addedAt: '2025-02-20T10:00:00.000Z',
          },
          {
            id: 'tr_pl_only',
            name: 'White Gloves',
            artistName: 'Khruangbin',
            artists: ['Khruangbin'],
            albumId: 'alb_universe',
            albumName: 'The Universe Smiles Upon You',
            releaseDate: '2015-11-06',
            releaseYear: 2015,
            durationMs: 218_000,
            addedAt: '2025-02-21T10:00:00.000Z',
          },
        ],
      },
    ],
  };

  const bundle = computeAnalyticsBundle([], snapshot, {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });

  const lib = bundle.libraryAnalytics!;
  assert.equal(lib.deduplicatedUniqueTracks, 4, 'tr_shared + tr_archive_1 + tr_alb_only + tr_pl_only = 4 unique tracks');
  assert.equal(lib.deduplicatedUniqueArtists, 3, 'Radiohead + Ryuichi Sakamoto + Khruangbin = 3 unique artists');
  assert.equal(lib.deduplicatedUniqueAlbums, 3, 'In Rainbows + BTTB + Universe = 3 unique albums');
  assert.equal(lib.curationVelocityMonthly.length, 2, '2024-05 and 2025-02');
  assert.equal(lib.curationVelocityMonthly[1].period, '2025-02');
  assert.equal(lib.curationVelocityMonthly[1].savedTracksAdded, 1);
  assert.equal(lib.curationVelocityMonthly[1].playlistTracksAdded, 2);
  assert.equal(lib.followedInTop50Count, 1);
  assert.equal(lib.followedInTop50Pct, 50);

  const radioheadDepth = lib.artistCatalogDepth.find((a) => a.artistName === 'Radiohead');
  const sakamotoDepth = lib.artistCatalogDepth.find((a) => a.artistName === 'Ryuichi Sakamoto');
  assert.equal(radioheadDepth?.driftStatus, 'Evergreen Anchor');
  assert.equal(radioheadDepth?.savedTrackCount, 1);
  assert.equal(radioheadDepth?.totalLibraryTracks, 2);
  assert.equal(sakamotoDepth?.driftStatus, 'Outside Top 50');
  assert.equal(lib.deepArchiveOutsideTop50[0].artistName, 'Ryuichi Sakamoto');
});

test('Mode A (Spotify API) prevents stale recent-play avgDailyMinutes carryover and uses honest catalog labels in Markdown export', () => {
  const demo = generateSyntheticDemoDataset();
  const apiBundle = computeAnalyticsBundle([], demo.apiSnapshot, {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });

  // Even though demo.apiSnapshot.recentlyPlayed is populated, Mode A must NOT carry over a stale daily listening average
  assert.ok(demo.apiSnapshot.recentlyPlayed.length > 0);
  assert.equal(apiBundle.kpis.avgDailyMinutes, 0);
  assert.equal(apiBundle.kpis.activeDays, 0);

  const apiSummary = buildExecutiveSummaryPayload(apiBundle, 'api', {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });
  const apiMd = buildExecutiveMarkdownReport(apiSummary, null);
  assert.ok(apiMd.includes('Catalog Runtime (Summed Track Duration)'));
  assert.ok(apiMd.includes('| Catalog Items |'));
  assert.ok(apiMd.includes('| Average Daily Listening | N/A (Requires Extended History JSON) |'));
  assert.ok(apiMd.includes('| Rank | Artist | Runtime (hrs) | Library Items | Share | Skip Rate |'));
  assert.ok(apiMd.includes('| N/A |'));

  const demoBundle = computeAnalyticsBundle(demo.records, demo.apiSnapshot, {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });
  const demoSummary = buildExecutiveSummaryPayload(demoBundle, 'demo', {
    startDate: '',
    endDate: '',
    excludeSub30s: false,
    selectedArtist: null,
  });
  const demoMd = buildExecutiveMarkdownReport(demoSummary, null);
  assert.ok(demoMd.includes('| Total Listening Hours |'));
  assert.ok(demoMd.includes('| Total Streams |'));
  assert.ok(demoMd.includes('| Rank | Artist | Hours | Streams | Share | Skip Rate |'));
});

test('Incremental pagination helpers default to 10, increment by +10 clamped to total, and control Show All / Show Top 10 cleanly', () => {
  assert.equal(DEFAULT_VISIBLE_LIMIT, 10);

  // 50 items, initial 10
  const m10 = getPaginationMeta(10, 50);
  assert.equal(m10.shownCount, 10);
  assert.equal(m10.hasMore, true);
  assert.equal(m10.canShowAll, true); // 40 > 10
  assert.equal(m10.canCollapse, false);

  // Increment +10 -> 20
  const next20 = computeNextVisibleLimit(10, 50);
  assert.equal(next20, 20);
  const m20 = getPaginationMeta(next20, 50);
  assert.equal(m20.shownCount, 20);
  assert.equal(m20.canShowAll, true); // 30 > 10
  assert.equal(m20.canCollapse, true);

  // 42 of 50 -> remaining = 8 (<= 10), so Show All hides while Show 10 More + Show Top 10 remain
  const m42 = getPaginationMeta(42, 50);
  assert.equal(m42.hasMore, true);
  assert.equal(m42.canShowAll, false);
  assert.equal(m42.canCollapse, true);
  assert.equal(computeNextVisibleLimit(42, 50), 50);

  // All 50 shown -> no more, collapse still available
  const m50 = getPaginationMeta(50, 50);
  assert.equal(m50.hasMore, false);
  assert.equal(m50.canShowAll, false);
  assert.equal(m50.canCollapse, true);

  // Small list (7 items) -> no Show More, no Show All, no Collapse
  const mSmall = getPaginationMeta(10, 7);
  assert.equal(mSmall.shownCount, 7);
  assert.equal(mSmall.hasMore, false);
  assert.equal(mSmall.canShowAll, false);
  assert.equal(mSmall.canCollapse, false);
});

