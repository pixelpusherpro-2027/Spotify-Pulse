export type IngestionMode = 'demo' | 'json' | 'api';

export type ActiveTab =
  | 'overview'
  | 'concentration'
  | 'skip-survival'
  | 'cadence-sessions'
  | 'rank-drift'
  | 'ai-brief';

export interface RawStreamEntry {
  ts: string;
  ms_played: number;
  master_metadata_track_name: string | null;
  master_metadata_album_artist_name: string | null;
  master_metadata_album_album_name: string | null;
  platform?: string | null;
  shuffle?: boolean | null;
  skipped?: boolean | null;
  reason_start?: string | null;
  reason_end?: string | null;
  spotify_track_uri?: string | null;
  release_year?: number | null;
}

export interface CleanStreamRecord {
  timestampMs: number;
  isoTs: string;
  msPlayed: number;
  trackName: string;
  artistName: string;
  albumName: string;
  platform: string;
  shuffle: boolean;
  skipped: boolean;
  reasonStart: string;
  reasonEnd: string;
  releaseYear: number | null;
}

export interface SpotifyApiArtist {
  id: string;
  name: string;
  genres: string[];
  imageUrl?: string;
}

export interface SpotifyApiTrack {
  id: string;
  name: string;
  artistName: string;
  artists?: string[];
  albumId?: string;
  albumName: string;
  releaseDate: string;
  releaseYear: number | null;
  durationMs: number;
  addedAt?: string | null;
}

export interface SpotifyApiSavedAlbum {
  id: string;
  name: string;
  artistName: string;
  artists: string[];
  releaseDate: string;
  releaseYear: number | null;
  totalTracks: number;
  addedAt: string | null;
  tracks: SpotifyApiTrack[];
}

export interface SpotifyApiPlaylist {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  collaborative: boolean;
  totalReportedItems: number;
  tracks: SpotifyApiTrack[];
}

export interface SpotifyRecentlyPlayedItem {
  playedAt: string;
  track: SpotifyApiTrack;
}

export interface SpotifyApiSnapshot {
  fetchedAt: string;
  userId?: string;
  userDisplayName: string;
  topArtists: {
    short_term: SpotifyApiArtist[];
    medium_term: SpotifyApiArtist[];
    long_term: SpotifyApiArtist[];
  };
  topTracks: {
    short_term: SpotifyApiTrack[];
    medium_term: SpotifyApiTrack[];
    long_term: SpotifyApiTrack[];
  };
  recentlyPlayed: SpotifyRecentlyPlayedItem[];
  savedTracks: SpotifyApiTrack[];
  savedAlbums?: SpotifyApiSavedAlbum[];
  savedAlbumsCount: number;
  savedAlbumYears: number[];
  followedArtists?: SpotifyApiArtist[];
  ownedPlaylists?: SpotifyApiPlaylist[];
}

export interface FilterConfig {
  startDate: string; // YYYY-MM-DD or ''
  endDate: string;   // YYYY-MM-DD or ''
  excludeSub30s: boolean;
  selectedArtist: string | null;
}

export type UserArchetype = 'Loyalist' | 'Balanced' | 'Grazer';

export interface KpiMetrics {
  totalHours: number;
  totalStreams: number;
  rawMusicStreamsInWindow: number;
  excludedSub30sCount: number;
  uniqueArtists: number;
  uniqueTracks: number;
  avgDailyMinutes: number;
  bounceRatePct: number;
  archetype: UserArchetype;
  top5SharePct: number;
  dateSpanLabel: string;
  activeDays: number;
}

export interface ArtistStat {
  artistName: string;
  streams: number;
  totalMinutes: number;
  totalHours: number;
  sharePct: number;
  cumulativeSharePct: number;
  uniqueTracks: number;
  skipRatePct: number;
  avgPlaySeconds: number;
}

export interface TrackStat {
  trackKey: string;
  trackName: string;
  artistName: string;
  albumName: string;
  playCount: number;
  totalMinutes: number;
  avgMinutesPerPlay: number;
  skipRatePct: number;
  predictedMinutes: number;
  residualMinutes: number;
  outlierType: 'short-repeat' | 'long-immersion' | 'core';
}

export interface LorenzPoint {
  artistPct: number;
  playtimePct: number;
  equalityPct: number;
}

export interface ConcentrationMetrics {
  gini: number;
  hhi: number; // 0 to 10,000 standard scale
  hhiNormalized: number; // 0 to 1
  hhiClassification: 'Unconcentrated' | 'Moderately Concentrated' | 'Highly Concentrated';
  top5Pct: number;
  top20Pct: number;
  lorenzCurve: LorenzPoint[];
  paretoTop20: ArtistStat[];
  allArtists: ArtistStat[];
}

export interface BivariateMetrics {
  pearsonR: number;
  rSquared: number;
  slope: number;
  intercept: number;
  tracks: TrackStat[];
  regressionLine: Array<{ x: number; y: number }>;
  shortRepeatOutliers: TrackStat[];
  longImmersionOutliers: TrackStat[];
}

export type DriftClassification = 'Rising' | 'Evergreen Anchor' | 'Decaying' | 'Stable';

export interface RankDriftEntry {
  name: string;
  sublabel?: string;
  longRank: number | null;
  mediumRank: number | null;
  shortRank: number | null;
  deltaLongToShort: number | null; // Positive means rose in rank (e.g. #20 -> #5 = +15)
  classification: DriftClassification;
}

export interface EraBucket {
  decade: string;
  count: number;
  sharePct: number;
}

export interface RankDriftAndEraMetrics {
  source: 'api' | 'inferred-history';
  artists: RankDriftEntry[];
  tracks: RankDriftEntry[];
  risersCount: number;
  evergreenCount: number;
  decayingCount: number;
  eraDistribution: EraBucket[];
  medianReleaseYear: number | null;
  totalDatedItems: number;
}

export interface MonthlyDiscoveryPoint {
  month: string; // YYYY-MM
  label: string; // e.g. Jan 25
  totalHours: number;
  totalStreams: number;
  discoveryRatePct: number;
  newArtists: number;
  activeArtists: number;
  isBaseline: boolean;
}

export interface DiscoveryMetrics {
  monthlySeries: MonthlyDiscoveryPoint[];
  avgDiscoveryRatePct: number; // Excluding baseline month 1
  retentionHalfLifeMonths: number | null;
  cohortEvaluatedCount: number;
  retentionCurve: Array<{ monthOffset: number; retainedPct: number }>;
}

export interface KaplanMeierPoint {
  second: number;
  survivalPct: number;
  atRisk: number;
  skipsInBin: number;
}

export interface FrictionGroupRow {
  groupType: 'reason_start' | 'shuffle';
  key: string;
  label: string;
  streams: number;
  sharePct: number;
  skipRatePct: number;
  bounceRatePct: number;
  medianSeconds: number;
  meanSeconds: number;
}

export interface SkipSurvivalMetrics {
  curve: KaplanMeierPoint[];
  survivalAt30sPct: number;
  survivalAt60sPct: number;
  survivalAt180sPct: number;
  medianSurvivalSeconds: number | null;
  overallSkipRatePct: number;
  reasonStartTable: FrictionGroupRow[];
  shuffleComparison: FrictionGroupRow[];
}

export interface HeatmapCell {
  dayIndex: number; // 0 = Mon .. 6 = Sun
  dayLabel: string;
  hour: number; // 0..23
  minutes: number;
  streams: number;
  intensity: number; // 0..1
}

export interface MicroLoopCluster {
  id: string;
  trackName: string;
  artistName: string;
  albumName: string;
  repeatCount: number;
  totalMinutes: number;
  startedAt: string;
  tag: 'Mix Reference' | 'Deep Loop' | 'Study Anchor';
}

export interface PlatformShare {
  platform: string;
  streams: number;
  hours: number;
  sharePct: number;
}

export interface CadenceSessionMetrics {
  heatmap: HeatmapCell[];
  maxCellMinutes: number;
  peakDay: string;
  peakHour: number;
  peakWindowLabel: string;
  weekdayAvgMinutes: number;
  weekendAvgMinutes: number;
  weekdaySharePct: number;
  weekendSharePct: number;
  lateNightSharePct: number; // 22:00 - 04:59
  totalSessions: number;
  medianSessionMinutes: number;
  meanSessionMinutes: number;
  longestSessionMinutes: number;
  medianTracksPerSession: number;
  meanTracksPerSession: number;
  shufflePct: number;
  sequentialPct: number;
  platforms: PlatformShare[];
  microLoops: MicroLoopCluster[];
}

export type CatalogDriftStatus = DriftClassification | 'Outside Top 50';

export interface CurationVelocityPoint {
  period: string; // YYYY-MM or YYYY
  label: string;  // e.g. "Jan '25" or "2025"
  savedTracksAdded: number;
  playlistTracksAdded: number;
  totalAdded: number;
  cumulativeSaved: number;
}

export interface ArtistCatalogDepthEntry {
  artistName: string;
  savedTrackCount: number;
  totalLibraryTracks: number;
  playlistTrackCount: number;
  driftStatus: CatalogDriftStatus;
  longRank: number | null;
  mediumRank: number | null;
  shortRank: number | null;
  isFollowed: boolean;
}

export interface LibraryAnalyticsMetrics {
  lastSyncedAt: string;
  deduplicatedUniqueTracks: number;
  deduplicatedUniqueArtists: number;
  deduplicatedUniqueAlbums: number;
  savedTracksCount: number;
  savedAlbumsCount: number;
  followedArtistsCount: number;
  ownedPlaylistsCount: number;
  playlistTracksCount: number;
  curationVelocityMonthly: CurationVelocityPoint[];
  curationVelocityYearly: CurationVelocityPoint[];
  totalDatedAdditions: number;
  avgMonthlyAdditions: number;
  peakCurationMonth: { label: string; count: number } | null;
  artistCatalogDepth: ArtistCatalogDepthEntry[];
  deepArchiveOutsideTop50: ArtistCatalogDepthEntry[];
  followedInTop50Count: number;
  followedInTop50Pct: number;
}

export interface AnalyticsBundle {
  hasHistoryTelemetry: boolean;
  hasApiSnapshot: boolean;
  kpis: KpiMetrics;
  concentration: ConcentrationMetrics;
  bivariate: BivariateMetrics;
  rankDrift: RankDriftAndEraMetrics;
  discovery: DiscoveryMetrics | null;
  skipSurvival: SkipSurvivalMetrics | null;
  cadence: CadenceSessionMetrics | null;
  libraryAnalytics: LibraryAnalyticsMetrics | null;
}

export interface ExecutiveSummaryPayload {
  generatedAt: string;
  mode: IngestionMode;
  hasDeepHistoryTelemetry: boolean;
  activeFilters: FilterConfig;
  kpis: KpiMetrics;
  concentration: {
    gini: number;
    hhi: number;
    hhiClassification: string;
    top5Pct: number;
    top20Pct: number;
  };
  bivariate: {
    pearsonR: number;
    rSquared: number;
    slopeMinutesPerPlay: number;
    shortRepeatOutliers: Array<{ track: string; artist: string; plays: number; totalMinutes: number; avgMinPerPlay: number }>;
    longImmersionOutliers: Array<{ track: string; artist: string; plays: number; totalMinutes: number; avgMinPerPlay: number }>;
  };
  top15Artists: Array<{ artist: string; hours: number; streams: number; sharePct: number; skipRatePct: number }>;
  top15Tracks: Array<{ track: string; artist: string; plays: number; minutes: number; skipRatePct: number }>;
  rankDrift: {
    source: string;
    risers: Array<{ name: string; longRank: number | null; shortRank: number | null; delta: number | null }>;
    evergreens: Array<{ name: string; longRank: number | null; mediumRank: number | null; shortRank: number | null }>;
    decayers: Array<{ name: string; longRank: number | null; shortRank: number | null; delta: number | null }>;
    medianReleaseYear: number | null;
    eraDistribution: EraBucket[];
  };
  fullLibrary: {
    lastSyncedAt: string;
    deduplicatedTotals: {
      uniqueTracks: number;
      uniqueArtists: number;
      uniqueAlbums: number;
    };
    sourceCounts: {
      savedTracks: number;
      savedAlbums: number;
      followedArtists: number;
      ownedPlaylists: number;
      playlistItems: number;
    };
    curationVelocity: {
      totalDatedAdditions: number;
      avgMonthlyAdditions: number;
      peakMonth: { label: string; count: number } | null;
      byYear: Array<{ year: string; savedTracksAdded: number; playlistTracksAdded: number; totalAdded: number }>;
    };
    artistCatalogDepth: {
      top15SavedArtists: Array<{
        artist: string;
        savedTracks: number;
        totalLibraryTracks: number;
        driftStatus: CatalogDriftStatus;
        longRank: number | null;
        shortRank: number | null;
        isFollowed: boolean;
      }>;
      deepArchiveOutsideTop50: Array<{
        artist: string;
        savedTracks: number;
        totalLibraryTracks: number;
        isFollowed: boolean;
      }>;
      followedInTop50Count: number;
      followedInTop50Pct: number;
    };
  } | null;
  skipDiagnostics: {
    overallSkipRatePct: number;
    survivalAt30sPct: number;
    survivalAt60sPct: number;
    survivalAt180sPct: number;
    medianSurvivalSeconds: number | null;
    byReasonStart: Array<{ reason: string; streams: number; skipRatePct: number; medianSeconds: number }>;
    shuffleVsSequential: Array<{ mode: string; streams: number; skipRatePct: number; medianSeconds: number }>;
  } | null;
  cadenceAndSessions: {
    peakWindow: string;
    weekdayAvgMinutes: number;
    weekendAvgMinutes: number;
    lateNightSharePct: number;
    totalSessions: number;
    medianSessionMinutes: number;
    medianTracksPerSession: number;
    shufflePct: number;
    topPlatforms: PlatformShare[];
    microLoopCount: number;
    topMicroLoops: Array<{ track: string; artist: string; repeats: number; totalMinutes: number; tag: string; startedAt: string }>;
  } | null;
  discoveryAndRetention: {
    avgMonthlyDiscoveryRatePct: number;
    retentionHalfLifeMonths: number | null;
    monthsAnalyzed: number;
  } | null;
}
