import type {
  AnalyticsBundle,
  ArtistCatalogDepthEntry,
  ArtistStat,
  BivariateMetrics,
  CadenceSessionMetrics,
  CatalogDriftStatus,
  CleanStreamRecord,
  ConcentrationMetrics,
  CurationVelocityPoint,
  DiscoveryMetrics,
  DriftClassification,
  EraBucket,
  FilterConfig,
  FrictionGroupRow,
  HeatmapCell,
  KaplanMeierPoint,
  KpiMetrics,
  LibraryAnalyticsMetrics,
  LorenzPoint,
  MicroLoopCluster,
  MonthlyDiscoveryPoint,
  PlatformShare,
  RankDriftAndEraMetrics,
  RankDriftEntry,
  RawStreamEntry,
  SkipSurvivalMetrics,
  SpotifyApiSnapshot,
  SpotifyApiTrack,
  TrackStat,
  UserArchetype,
} from './types';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const SESSION_GAP_MS = 30 * MS_PER_MINUTE;
const SUB_30S_MS = 30_000;

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function roundTo(val: number, decimals = 2): number {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function normalizePlatform(raw: string | null | undefined): string {
  if (!raw) return 'Other';
  const s = raw.toLowerCase();
  if (s.includes('ios') || s.includes('iphone') || s.includes('ipad')) return 'iOS';
  if (s.includes('android')) return 'Android';
  if (s.includes('osx') || s.includes('mac')) return 'macOS';
  if (s.includes('windows')) return 'Windows';
  if (s.includes('web') || s.includes('chrome') || s.includes('safari') || s.includes('firefox')) return 'Web Player';
  if (s.includes('linux')) return 'Linux';
  if (s.includes('cast') || s.includes('sonos') || s.includes('speaker') || s.includes('tv')) return 'Smart Speaker / TV';
  return raw.slice(0, 24);
}

export function isRecordSkipped(entry: {
  skipped?: boolean | null;
  reason_end?: string | null;
  ms_played?: number;
}): boolean {
  if (entry.skipped === true) return true;
  if (entry.reason_end === 'fwdbtn') return true;
  if (entry.reason_end === 'backbtn' && (entry.ms_played ?? 0) < SUB_30S_MS) return true;
  return false;
}

/**
 * Parses and cleans raw Spotify Extended Streaming History entries.
 * Filters out podcast/audiobook records where master_metadata_track_name is null/empty.
 */
export function parseRawStreamEntries(rawEntries: RawStreamEntry[]): CleanStreamRecord[] {
  const cleaned: CleanStreamRecord[] = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    const trackName = typeof item.master_metadata_track_name === 'string'
      ? item.master_metadata_track_name.trim()
      : '';
    if (!trackName) continue; // Exclude podcasts/audiobooks/empty entries

    const timestampMs = Date.parse(item.ts);
    if (!Number.isFinite(timestampMs)) continue;

    const msPlayed = typeof item.ms_played === 'number' && Number.isFinite(item.ms_played) && item.ms_played >= 0
      ? item.ms_played
      : 0;

    const artistName = typeof item.master_metadata_album_artist_name === 'string' && item.master_metadata_album_artist_name.trim()
      ? item.master_metadata_album_artist_name.trim()
      : 'Unknown Artist';

    const albumName = typeof item.master_metadata_album_album_name === 'string' && item.master_metadata_album_album_name.trim()
      ? item.master_metadata_album_album_name.trim()
      : 'Unknown Album';

    cleaned.push({
      timestampMs,
      isoTs: item.ts,
      msPlayed,
      trackName,
      artistName,
      albumName,
      platform: normalizePlatform(item.platform),
      shuffle: Boolean(item.shuffle),
      skipped: isRecordSkipped(item),
      reasonStart: (item.reason_start || 'unknown').toLowerCase(),
      reasonEnd: (item.reason_end || 'unknown').toLowerCase(),
      releaseYear: typeof item.release_year === 'number' && item.release_year >= 1900 && item.release_year <= 2030
        ? item.release_year
        : null,
    });
  }
  cleaned.sort((a, b) => a.timestampMs - b.timestampMs);
  return cleaned;
}

export function filterStreamRecords(
  records: CleanStreamRecord[],
  filter: FilterConfig
): { windowRecords: CleanStreamRecord[]; activeRecords: CleanStreamRecord[] } {
  const startMs = filter.startDate ? Date.parse(`${filter.startDate}T00:00:00.000Z`) : -Infinity;
  const endMs = filter.endDate ? Date.parse(`${filter.endDate}T23:59:59.999Z`) : Infinity;

  const windowRecords = records.filter((r) => {
    if (r.timestampMs < startMs || r.timestampMs > endMs) return false;
    if (filter.selectedArtist && r.artistName !== filter.selectedArtist) return false;
    return true;
  });

  const activeRecords = filter.excludeSub30s
    ? windowRecords.filter((r) => r.msPlayed >= SUB_30S_MS)
    : windowRecords;

  return { windowRecords, activeRecords };
}

/**
 * Exact Gini Coefficient (0 to 1) over non-negative values.
 */
export function computeGini(values: number[]): number {
  const positives = values.filter((v) => v > 0).sort((a, b) => a - b);
  const n = positives.length;
  if (n <= 1) return 0;
  const total = positives.reduce((acc, v) => acc + v, 0);
  if (total <= 0) return 0;

  let weightedSum = 0;
  for (let i = 0; i < n; i++) {
    weightedSum += (2 * (i + 1) - n - 1) * positives[i];
  }
  const gini = weightedSum / (n * total);
  return Math.max(0, Math.min(1, gini));
}

/**
 * Herfindahl-Hirschman Index (HHI) on standard 0-10,000 scale and normalized 0-1.
 */
export function computeHHI(values: number[]): { hhi: number; normalized: number } {
  const total = values.reduce((acc, v) => acc + (v > 0 ? v : 0), 0);
  if (total <= 0) return { hhi: 0, normalized: 0 };
  let sumSq = 0;
  for (const v of values) {
    if (v <= 0) continue;
    const share = v / total;
    sumSq += share * share;
  }
  return {
    hhi: sumSq * 10_000,
    normalized: sumSq,
  };
}

export function classifyArchetype(top5SharePct: number): UserArchetype {
  if (top5SharePct >= 50) return 'Loyalist';
  if (top5SharePct >= 20) return 'Balanced';
  return 'Grazer';
}

export function computeConcentration(records: CleanStreamRecord[]): ConcentrationMetrics {
  const artistMap = new Map<
    string,
    { ms: number; streams: number; tracks: Set<string>; skips: number }
  >();

  let totalMs = 0;
  for (const r of records) {
    totalMs += r.msPlayed;
    let entry = artistMap.get(r.artistName);
    if (!entry) {
      entry = { ms: 0, streams: 0, tracks: new Set<string>(), skips: 0 };
      artistMap.set(r.artistName, entry);
    }
    entry.ms += r.msPlayed;
    entry.streams += 1;
    entry.tracks.add(r.trackName);
    if (r.skipped) entry.skips += 1;
  }

  const sortedDesc = Array.from(artistMap.entries())
    .map(([artistName, data]) => ({
      artistName,
      ms: data.ms,
      streams: data.streams,
      uniqueTracks: data.tracks.size,
      skips: data.skips,
    }))
    .sort((a, b) => b.ms - a.ms || b.streams - a.streams);

  const msValues = sortedDesc.map((a) => a.ms);
  const gini = roundTo(computeGini(msValues), 4);
  const { hhi, normalized } = computeHHI(msValues);
  const hhiRounded = Math.round(hhi);
  const hhiClassification =
    hhiRounded >= 2500
      ? 'Highly Concentrated'
      : hhiRounded >= 1500
        ? 'Moderately Concentrated'
        : 'Unconcentrated';

  let runningShare = 0;
  const allArtists: ArtistStat[] = sortedDesc.map((a) => {
    const sharePct = totalMs > 0 ? (a.ms / totalMs) * 100 : 0;
    runningShare += sharePct;
    return {
      artistName: a.artistName,
      streams: a.streams,
      totalMinutes: roundTo(a.ms / MS_PER_MINUTE, 1),
      totalHours: roundTo(a.ms / MS_PER_HOUR, 2),
      sharePct: roundTo(sharePct, 2),
      cumulativeSharePct: roundTo(Math.min(100, runningShare), 2),
      uniqueTracks: a.uniqueTracks,
      skipRatePct: a.streams > 0 ? roundTo((a.skips / a.streams) * 100, 1) : 0,
      avgPlaySeconds: a.streams > 0 ? Math.round(a.ms / a.streams / 1000) : 0,
    };
  });

  const top5Pct = roundTo(
    allArtists.slice(0, 5).reduce((sum, a) => sum + a.sharePct, 0),
    1
  );
  const top20Pct = roundTo(
    allArtists.slice(0, 20).reduce((sum, a) => sum + a.sharePct, 0),
    1
  );

  // Build Lorenz curve (ascending cumulative share of artists vs cumulative share of playtime)
  const ascMs = [...msValues].sort((a, b) => a - b);
  const lorenzCurve: LorenzPoint[] = [{ artistPct: 0, playtimePct: 0, equalityPct: 0 }];
  if (ascMs.length > 0 && totalMs > 0) {
    const steps = Math.min(40, ascMs.length);
    let cumMs = 0;
    let prevIdx = 0;
    for (let s = 1; s <= steps; s++) {
      const targetIdx = Math.round((s / steps) * ascMs.length);
      for (let i = prevIdx; i < targetIdx; i++) {
        cumMs += ascMs[i];
      }
      prevIdx = targetIdx;
      const artistPct = roundTo((targetIdx / ascMs.length) * 100, 1);
      const playtimePct = roundTo((cumMs / totalMs) * 100, 1);
      lorenzCurve.push({ artistPct, playtimePct, equalityPct: artistPct });
    }
  }

  return {
    gini,
    hhi: hhiRounded,
    hhiNormalized: roundTo(normalized, 4),
    hhiClassification,
    top5Pct,
    top20Pct,
    lorenzCurve,
    paretoTop20: allArtists.slice(0, 20),
    allArtists,
  };
}

/**
 * Exact Pearson r and OLS linear regression for Track Play Count (x) vs Total Minutes (y).
 */
export function computeLinearRegression(points: Array<{ x: number; y: number }>): {
  pearsonR: number;
  rSquared: number;
  slope: number;
  intercept: number;
} {
  const n = points.length;
  if (n < 2) {
    return { pearsonR: 0, rSquared: 0, slope: 0, intercept: 0 };
  }
  let sumX = 0;
  let sumY = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let covXY = 0;
  let varX = 0;
  let varY = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    covXY += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  if (varX === 0 || varY === 0) {
    return { pearsonR: 0, rSquared: 0, slope: 0, intercept: meanY };
  }

  const slope = covXY / varX;
  const intercept = meanY - slope * meanX;
  const pearsonR = covXY / Math.sqrt(varX * varY);
  const clampedR = Math.max(-1, Math.min(1, pearsonR));

  return {
    pearsonR: roundTo(clampedR, 4),
    rSquared: roundTo(clampedR * clampedR, 4),
    slope: roundTo(slope, 3),
    intercept: roundTo(intercept, 3),
  };
}

export function computeBivariate(records: CleanStreamRecord[]): BivariateMetrics {
  const trackMap = new Map<
    string,
    { trackName: string; artistName: string; albumName: string; plays: number; ms: number; skips: number }
  >();

  for (const r of records) {
    const key = `${r.trackName}|||${r.artistName}`;
    let entry = trackMap.get(key);
    if (!entry) {
      entry = {
        trackName: r.trackName,
        artistName: r.artistName,
        albumName: r.albumName,
        plays: 0,
        ms: 0,
        skips: 0,
      };
      trackMap.set(key, entry);
    }
    entry.plays += 1;
    entry.ms += r.msPlayed;
    if (r.skipped) entry.skips += 1;
  }

  const rawTracks = Array.from(trackMap.entries())
    .map(([trackKey, d]) => ({
      trackKey,
      trackName: d.trackName,
      artistName: d.artistName,
      albumName: d.albumName,
      playCount: d.plays,
      totalMinutes: roundTo(d.ms / MS_PER_MINUTE, 2),
      avgMinutesPerPlay: d.plays > 0 ? roundTo(d.ms / MS_PER_MINUTE / d.plays, 2) : 0,
      skipRatePct: d.plays > 0 ? roundTo((d.skips / d.plays) * 100, 1) : 0,
    }))
    .sort((a, b) => b.totalMinutes - a.totalMinutes || b.playCount - a.playCount);

  const regression = computeLinearRegression(
    rawTracks.map((t) => ({ x: t.playCount, y: t.totalMinutes }))
  );

  const tracks: TrackStat[] = rawTracks.map((t) => {
    const predictedMinutes = roundTo(regression.slope * t.playCount + regression.intercept, 2);
    const residualMinutes = roundTo(t.totalMinutes - predictedMinutes, 2);
    let outlierType: TrackStat['outlierType'] = 'core';
    if (t.playCount >= 8 && t.avgMinutesPerPlay < 2.4 && residualMinutes < -4) {
      outlierType = 'short-repeat';
    } else if (t.playCount >= 3 && t.avgMinutesPerPlay > 5.4 && residualMinutes > 6) {
      outlierType = 'long-immersion';
    }
    return {
      ...t,
      predictedMinutes,
      residualMinutes,
      outlierType,
    };
  });

  const maxPlays = tracks.reduce((m, t) => Math.max(m, t.playCount), 0);
  const regressionLine =
    maxPlays > 0
      ? [
          { x: 1, y: roundTo(Math.max(0, regression.slope * 1 + regression.intercept), 2) },
          { x: maxPlays, y: roundTo(Math.max(0, regression.slope * maxPlays + regression.intercept), 2) },
        ]
      : [];

  const shortRepeatOutliers = tracks
    .filter((t) => t.outlierType === 'short-repeat')
    .sort((a, b) => a.residualMinutes - b.residualMinutes)
    .slice(0, 6);

  const longImmersionOutliers = tracks
    .filter((t) => t.outlierType === 'long-immersion')
    .sort((a, b) => b.residualMinutes - a.residualMinutes)
    .slice(0, 6);

  return {
    ...regression,
    tracks: tracks.slice(0, 180),
    regressionLine,
    shortRepeatOutliers,
    longImmersionOutliers,
  };
}

/**
 * Kaplan-Meier Survival Estimator over playback seconds [0..300].
 * Failure event = skipped play at t = msPlayed / 1000.
 * Censored = completed play (not skipped) at t = msPlayed / 1000.
 */
export function computeKaplanMeier(records: CleanStreamRecord[]): SkipSurvivalMetrics {
  const total = records.length;
  if (total === 0) {
    return {
      curve: [],
      survivalAt30sPct: 100,
      survivalAt60sPct: 100,
      survivalAt180sPct: 100,
      medianSurvivalSeconds: null,
      overallSkipRatePct: 0,
      reasonStartTable: [],
      shuffleComparison: [],
    };
  }

  // Exact product-limit estimator evaluated at 1-second integer resolution up to 300s
  const maxSec = 300;
  const skipsAtSec = new Array<number>(maxSec + 1).fill(0);
  const censoredAtSec = new Array<number>(maxSec + 1).fill(0);

  let totalSkips = 0;
  for (const r of records) {
    const sec = Math.min(maxSec, Math.max(0, Math.floor(r.msPlayed / 1000)));
    if (r.skipped) {
      totalSkips += 1;
      skipsAtSec[sec] += 1;
    } else {
      censoredAtSec[sec] += 1;
    }
  }

  let atRisk = total;
  let survival = 1.0;
  const survivalBySec = new Array<number>(maxSec + 1).fill(100);
  const atRiskBySec = new Array<number>(maxSec + 1).fill(total);
  let medianSurvivalSeconds: number | null = null;

  for (let s = 0; s <= maxSec; s++) {
    const d = skipsAtSec[s];
    const c = censoredAtSec[s];
    atRiskBySec[s] = atRisk;
    if (atRisk > 0 && d > 0) {
      survival *= 1 - d / atRisk;
    }
    const pct = roundTo(survival * 100, 2);
    survivalBySec[s] = pct;
    if (medianSurvivalSeconds === null && survival <= 0.5) {
      medianSurvivalSeconds = s;
    }
    atRisk -= d + c;
  }

  // Sample curve at 5-second grid points (always including 0, 5, 10, ..., 30, ..., 300)
  const curve: KaplanMeierPoint[] = [];
  for (let s = 0; s <= maxSec; s += 5) {
    let binSkips = 0;
    const binStart = Math.max(0, s - 4);
    for (let k = binStart; k <= s; k++) binSkips += skipsAtSec[k];
    curve.push({
      second: s,
      survivalPct: survivalBySec[s],
      atRisk: atRiskBySec[s],
      skipsInBin: binSkips,
    });
  }

  const buildFrictionRows = (
    groupType: 'reason_start' | 'shuffle',
    groups: Map<string, CleanStreamRecord[]>
  ): FrictionGroupRow[] => {
    const labelMap: Record<string, string> = {
      clickrow: 'Direct Click (clickrow)',
      trackdone: 'Sequential Auto-Advance (trackdone)',
      fwdbtn: 'Forward Skip Trigger (fwdbtn)',
      playbtn: 'Play Button (playbtn)',
      remote: 'Remote / Cast (remote)',
      backbtn: 'Back Button (backbtn)',
      appload: 'App Resume (appload)',
      shuffled: 'Shuffle On',
      sequential: 'Sequential (Shuffle Off)',
    };

    return Array.from(groups.entries())
      .map(([key, items]) => {
        const skips = items.filter((i) => i.skipped).length;
        const bounces = items.filter((i) => i.msPlayed < SUB_30S_MS).length;
        const secs = items.map((i) => i.msPlayed / 1000);
        const meanSec = secs.reduce((a, b) => a + b, 0) / items.length;
        return {
          groupType,
          key,
          label: labelMap[key] || key,
          streams: items.length,
          sharePct: roundTo((items.length / total) * 100, 1),
          skipRatePct: roundTo((skips / items.length) * 100, 1),
          bounceRatePct: roundTo((bounces / items.length) * 100, 1),
          medianSeconds: Math.round(median(secs)),
          meanSeconds: Math.round(meanSec),
        };
      })
      .sort((a, b) => b.streams - a.streams);
  };

  const byReason = new Map<string, CleanStreamRecord[]>();
  const byShuffle = new Map<string, CleanStreamRecord[]>();
  for (const r of records) {
    const rk = r.reasonStart || 'unknown';
    if (!byReason.has(rk)) byReason.set(rk, []);
    byReason.get(rk)!.push(r);

    const sk = r.shuffle ? 'shuffled' : 'sequential';
    if (!byShuffle.has(sk)) byShuffle.set(sk, []);
    byShuffle.get(sk)!.push(r);
  }

  return {
    curve,
    survivalAt30sPct: roundTo(survivalBySec[30], 1),
    survivalAt60sPct: roundTo(survivalBySec[60], 1),
    survivalAt180sPct: roundTo(survivalBySec[180], 1),
    medianSurvivalSeconds,
    overallSkipRatePct: roundTo((totalSkips / total) * 100, 1),
    reasonStartTable: buildFrictionRows('reason_start', byReason).slice(0, 8),
    shuffleComparison: buildFrictionRows('shuffle', byShuffle),
  };
}

/**
 * Discovery Velocity & Artist Retention Half-Life (Mode B).
 */
export function computeDiscoveryAndRetention(records: CleanStreamRecord[]): DiscoveryMetrics {
  if (records.length === 0) {
    return {
      monthlySeries: [],
      avgDiscoveryRatePct: 0,
      retentionHalfLifeMonths: null,
      cohortEvaluatedCount: 0,
      retentionCurve: [],
    };
  }

  const byMonth = new Map<string, CleanStreamRecord[]>();
  for (const r of records) {
    const d = new Date(r.timestampMs);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(r);
  }

  const monthKeys = Array.from(byMonth.keys()).sort();
  const seenBefore = new Set<string>();
  const artistFirstMonthIdx = new Map<string, number>();
  const artistLastMonthIdx = new Map<string, number>();

  const monthlySeries: MonthlyDiscoveryPoint[] = monthKeys.map((month, idx) => {
    const items = byMonth.get(month)!;
    const monthArtists = new Set<string>();
    const newlyDiscovered = new Set<string>();
    let newArtistStreams = 0;
    let totalMs = 0;

    for (const r of items) {
      totalMs += r.msPlayed;
      monthArtists.add(r.artistName);
      if (!seenBefore.has(r.artistName)) {
        newArtistStreams += 1;
        newlyDiscovered.add(r.artistName);
      }
      if (!artistFirstMonthIdx.has(r.artistName)) {
        artistFirstMonthIdx.set(r.artistName, idx);
      }
      artistLastMonthIdx.set(r.artistName, idx);
    }

    for (const a of monthArtists) seenBefore.add(a);

    const [yr, mo] = month.split('-').map(Number);
    const label = `${MONTH_NAMES[(mo - 1) % 12]} '${String(yr).slice(2)}`;

    return {
      month,
      label,
      totalHours: roundTo(totalMs / MS_PER_HOUR, 1),
      totalStreams: items.length,
      discoveryRatePct: items.length > 0 ? roundTo((newArtistStreams / items.length) * 100, 1) : 0,
      newArtists: newlyDiscovered.size,
      activeArtists: monthArtists.size,
      isBaseline: idx === 0,
    };
  });

  const nonBaseline = monthlySeries.slice(1);
  const avgDiscoveryRatePct =
    nonBaseline.length > 0
      ? roundTo(
          nonBaseline.reduce((sum, m) => sum + m.discoveryRatePct, 0) / nonBaseline.length,
          1
        )
      : monthlySeries[0]?.discoveryRatePct ?? 0;

  // Artist Retention Half-Life: evaluate newly discovered artists from months 1..(N-3)
  // so they have at least 2 months of observable follow-up.
  const totalMonths = monthKeys.length;
  const maxEligibleFirstIdx = Math.max(0, totalMonths - 3);
  const lifespans: number[] = [];

  for (const [artist, firstIdx] of artistFirstMonthIdx.entries()) {
    if (firstIdx === 0 && totalMonths > 3) continue; // Skip initial baseline catalog
    if (firstIdx > maxEligibleFirstIdx) continue;
    const lastIdx = artistLastMonthIdx.get(artist) ?? firstIdx;
    lifespans.push(lastIdx - firstIdx);
  }

  // Fallback if dataset is short (<= 3 months)
  if (lifespans.length === 0 && artistFirstMonthIdx.size > 0) {
    for (const [artist, firstIdx] of artistFirstMonthIdx.entries()) {
      const lastIdx = artistLastMonthIdx.get(artist) ?? firstIdx;
      lifespans.push(lastIdx - firstIdx);
    }
  }

  const maxOffset = Math.min(12, Math.max(1, totalMonths - 1));
  const retentionCurve: Array<{ monthOffset: number; retainedPct: number }> = [];
  if (lifespans.length > 0) {
    for (let m = 0; m <= maxOffset; m++) {
      const retained = lifespans.filter((span) => span >= m).length;
      retentionCurve.push({
        monthOffset: m,
        retainedPct: roundTo((retained / lifespans.length) * 100, 1),
      });
    }
  }

  const retentionHalfLifeMonths =
    lifespans.length > 0 ? roundTo(median(lifespans), 1) : null;

  return {
    monthlySeries,
    avgDiscoveryRatePct,
    retentionHalfLifeMonths,
    cohortEvaluatedCount: lifespans.length,
    retentionCurve,
  };
}

/**
 * 7x24 Circadian Heatmap, Sessionization (>30m gap), and Micro-Loop Detector (>=3 consecutive repeats).
 */
export function computeCadenceAndSessions(records: CleanStreamRecord[]): CadenceSessionMetrics {
  const gridMinutes = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const gridStreams = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));

  let weekdayMs = 0;
  let weekendMs = 0;
  let lateNightMs = 0;
  let totalMs = 0;
  let shuffledCount = 0;

  const weekdayDates = new Set<string>();
  const weekendDates = new Set<string>();
  const platformMap = new Map<string, { streams: number; ms: number }>();

  for (const r of records) {
    const d = new Date(r.timestampMs);
    const jsDay = d.getDay(); // 0=Sun..6=Sat
    const dayIndex = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
    const hour = d.getHours();
    const dateKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

    gridMinutes[dayIndex][hour] += r.msPlayed / MS_PER_MINUTE;
    gridStreams[dayIndex][hour] += 1;
    totalMs += r.msPlayed;

    if (dayIndex < 5) {
      weekdayMs += r.msPlayed;
      weekdayDates.add(dateKey);
    } else {
      weekendMs += r.msPlayed;
      weekendDates.add(dateKey);
    }

    if (hour >= 22 || hour < 5) {
      lateNightMs += r.msPlayed;
    }

    if (r.shuffle) shuffledCount += 1;

    const pEntry = platformMap.get(r.platform) ?? { streams: 0, ms: 0 };
    pEntry.streams += 1;
    pEntry.ms += r.msPlayed;
    platformMap.set(r.platform, pEntry);
  }

  let maxCellMinutes = 0;
  let peakDayIdx = 0;
  let peakHour = 0;

  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      if (gridMinutes[day][hour] > maxCellMinutes) {
        maxCellMinutes = gridMinutes[day][hour];
        peakDayIdx = day;
        peakHour = hour;
      }
    }
  }

  const heatmap: HeatmapCell[] = [];
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const mins = gridMinutes[day][hour];
      heatmap.push({
        dayIndex: day,
        dayLabel: DAY_LABELS[day],
        hour,
        minutes: roundTo(mins, 1),
        streams: gridStreams[day][hour],
        intensity: maxCellMinutes > 0 ? mins / maxCellMinutes : 0,
      });
    }
  }

  // Sessionization: gap > 30 minutes separates sequential plays into distinct sessions
  const sessions: CleanStreamRecord[][] = [];
  let currentSession: CleanStreamRecord[] = [];
  for (const r of records) {
    if (currentSession.length === 0) {
      currentSession.push(r);
      continue;
    }
    const prev = currentSession[currentSession.length - 1];
    const prevEnd = prev.timestampMs + prev.msPlayed;
    const gap = r.timestampMs - prevEnd;
    if (gap > SESSION_GAP_MS) {
      sessions.push(currentSession);
      currentSession = [r];
    } else {
      currentSession.push(r);
    }
  }
  if (currentSession.length > 0) sessions.push(currentSession);

  const sessionLengthsMin: number[] = [];
  const sessionTrackCounts: number[] = [];
  const microLoops: MicroLoopCluster[] = [];

  for (const sess of sessions) {
    const sessMs = sess.reduce((acc, s) => acc + s.msPlayed, 0);
    sessionLengthsMin.push(sessMs / MS_PER_MINUTE);
    sessionTrackCounts.push(sess.length);

    // Detect consecutive micro-loops (>= 3 identical track+artist in a row within same session)
    let runStart = 0;
    while (runStart < sess.length) {
      let runEnd = runStart + 1;
      const base = sess[runStart];
      while (
        runEnd < sess.length &&
        sess[runEnd].trackName === base.trackName &&
        sess[runEnd].artistName === base.artistName
      ) {
        runEnd++;
      }
      const count = runEnd - runStart;
      if (count >= 3) {
        const clusterSlice = sess.slice(runStart, runEnd);
        const clusterMins = clusterSlice.reduce((a, b) => a + b.msPlayed, 0) / MS_PER_MINUTE;
        const avgSec = (clusterMins * 60) / count;
        const tag: MicroLoopCluster['tag'] =
          count >= 5
            ? 'Mix Reference'
            : avgSec < 120
              ? 'Study Anchor'
              : 'Deep Loop';

        microLoops.push({
          id: `${base.timestampMs}-${base.trackName}`,
          trackName: base.trackName,
          artistName: base.artistName,
          albumName: base.albumName,
          repeatCount: count,
          totalMinutes: roundTo(clusterMins, 1),
          startedAt: base.isoTs,
          tag,
        });
      }
      runStart = runEnd;
    }
  }

  microLoops.sort((a, b) => b.repeatCount - a.repeatCount || b.totalMinutes - a.totalMinutes);

  const platforms: PlatformShare[] = Array.from(platformMap.entries())
    .map(([platform, data]) => ({
      platform,
      streams: data.streams,
      hours: roundTo(data.ms / MS_PER_HOUR, 1),
      sharePct: records.length > 0 ? roundTo((data.streams / records.length) * 100, 1) : 0,
    }))
    .sort((a, b) => b.streams - a.streams);

  const formatHour = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const shufflePct = records.length > 0 ? roundTo((shuffledCount / records.length) * 100, 1) : 0;

  return {
    heatmap,
    maxCellMinutes: roundTo(maxCellMinutes, 1),
    peakDay: DAY_LABELS[peakDayIdx],
    peakHour,
    peakWindowLabel: `${DAY_LABELS[peakDayIdx]} ${formatHour(peakHour)}–${formatHour((peakHour + 1) % 24)}`,
    weekdayAvgMinutes: weekdayDates.size > 0 ? roundTo(weekdayMs / MS_PER_MINUTE / weekdayDates.size, 1) : 0,
    weekendAvgMinutes: weekendDates.size > 0 ? roundTo(weekendMs / MS_PER_MINUTE / weekendDates.size, 1) : 0,
    weekdaySharePct: totalMs > 0 ? roundTo((weekdayMs / totalMs) * 100, 1) : 0,
    weekendSharePct: totalMs > 0 ? roundTo((weekendMs / totalMs) * 100, 1) : 0,
    lateNightSharePct: totalMs > 0 ? roundTo((lateNightMs / totalMs) * 100, 1) : 0,
    totalSessions: sessions.length,
    medianSessionMinutes: roundTo(median(sessionLengthsMin), 1),
    meanSessionMinutes:
      sessionLengthsMin.length > 0
        ? roundTo(sessionLengthsMin.reduce((a, b) => a + b, 0) / sessionLengthsMin.length, 1)
        : 0,
    longestSessionMinutes: sessionLengthsMin.length > 0 ? roundTo(Math.max(...sessionLengthsMin), 1) : 0,
    medianTracksPerSession: roundTo(median(sessionTrackCounts), 1),
    meanTracksPerSession:
      sessionTrackCounts.length > 0
        ? roundTo(sessionTrackCounts.reduce((a, b) => a + b, 0) / sessionTrackCounts.length, 1)
        : 0,
    shufflePct,
    sequentialPct: roundTo(100 - shufflePct, 1),
    platforms,
    microLoops,
  };
}

function classifyDrift(
  longRank: number | null,
  mediumRank: number | null,
  shortRank: number | null
): { delta: number | null; classification: DriftClassification } {
  const baseline = longRank ?? mediumRank;
  const delta = baseline !== null && shortRank !== null ? baseline - shortRank : null;

  if (
    longRank !== null &&
    mediumRank !== null &&
    shortRank !== null &&
    longRank <= 15 &&
    mediumRank <= 15 &&
    shortRank <= 15 &&
    Math.abs(longRank - shortRank) <= 5
  ) {
    return { delta, classification: 'Evergreen Anchor' };
  }
  if (
    (delta !== null && delta >= 5) ||
    (longRank === null && shortRank !== null && shortRank <= 20)
  ) {
    return { delta, classification: 'Rising' };
  }
  if (
    (delta !== null && delta <= -5) ||
    (longRank !== null && longRank <= 20 && shortRank === null)
  ) {
    return { delta, classification: 'Decaying' };
  }
  return { delta, classification: 'Stable' };
}

function buildEraDistribution(years: number[]): {
  buckets: EraBucket[];
  medianYear: number | null;
} {
  if (years.length === 0) return { buckets: [], medianYear: null };
  const decadeMap = new Map<number, number>();
  for (const y of years) {
    const decade = Math.floor(y / 10) * 10;
    decadeMap.set(decade, (decadeMap.get(decade) ?? 0) + 1);
  }
  const buckets: EraBucket[] = Array.from(decadeMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dec, count]) => ({
      decade: `${dec}s`,
      count,
      sharePct: roundTo((count / years.length) * 100, 1),
    }));

  return {
    buckets,
    medianYear: Math.round(median(years)),
  };
}

export function computeRankDriftAndEras(
  apiSnapshot: SpotifyApiSnapshot | null,
  records: CleanStreamRecord[]
): RankDriftAndEraMetrics {
  if (apiSnapshot) {
    const artistMap = new Map<
      string,
      { name: string; sublabel?: string; longRank: number | null; mediumRank: number | null; shortRank: number | null }
    >();

    const registerArtistList = (list: SpotifyApiSnapshot['topArtists']['long_term'], term: 'longRank' | 'mediumRank' | 'shortRank') => {
      list.forEach((a, idx) => {
        const existing = artistMap.get(a.name) ?? {
          name: a.name,
          sublabel: a.genres[0],
          longRank: null,
          mediumRank: null,
          shortRank: null,
        };
        existing[term] = idx + 1;
        if (!existing.sublabel && a.genres[0]) existing.sublabel = a.genres[0];
        artistMap.set(a.name, existing);
      });
    };

    registerArtistList(apiSnapshot.topArtists.long_term, 'longRank');
    registerArtistList(apiSnapshot.topArtists.medium_term, 'mediumRank');
    registerArtistList(apiSnapshot.topArtists.short_term, 'shortRank');

    const artists: RankDriftEntry[] = Array.from(artistMap.values())
      .map((entry) => {
        const { delta, classification } = classifyDrift(entry.longRank, entry.mediumRank, entry.shortRank);
        return {
          ...entry,
          deltaLongToShort: delta,
          classification,
        };
      })
      .sort((a, b) => {
        const aBest = Math.min(a.shortRank ?? 99, a.mediumRank ?? 99, a.longRank ?? 99);
        const bBest = Math.min(b.shortRank ?? 99, b.mediumRank ?? 99, b.longRank ?? 99);
        return aBest - bBest;
      });

    const trackMap = new Map<
      string,
      { name: string; sublabel?: string; longRank: number | null; mediumRank: number | null; shortRank: number | null }
    >();
    const registerTrackList = (list: SpotifyApiSnapshot['topTracks']['long_term'], term: 'longRank' | 'mediumRank' | 'shortRank') => {
      list.forEach((t, idx) => {
        const key = `${t.name}|||${t.artistName}`;
        const existing = trackMap.get(key) ?? {
          name: t.name,
          sublabel: t.artistName,
          longRank: null,
          mediumRank: null,
          shortRank: null,
        };
        existing[term] = idx + 1;
        trackMap.set(key, existing);
      });
    };
    registerTrackList(apiSnapshot.topTracks.long_term, 'longRank');
    registerTrackList(apiSnapshot.topTracks.medium_term, 'mediumRank');
    registerTrackList(apiSnapshot.topTracks.short_term, 'shortRank');

    const tracks: RankDriftEntry[] = Array.from(trackMap.values())
      .map((entry) => {
        const { delta, classification } = classifyDrift(entry.longRank, entry.mediumRank, entry.shortRank);
        return {
          ...entry,
          deltaLongToShort: delta,
          classification,
        };
      })
      .sort((a, b) => {
        const aBest = Math.min(a.shortRank ?? 99, a.mediumRank ?? 99, a.longRank ?? 99);
        const bBest = Math.min(b.shortRank ?? 99, b.mediumRank ?? 99, b.longRank ?? 99);
        return aBest - bBest;
      });

    // Era distribution from saved tracks + owned playlist tracks + top tracks + saved albums
    const years: number[] = [];
    const seenTrackIds = new Set<string>();
    const playlistTracks = (apiSnapshot.ownedPlaylists ?? []).flatMap((pl) => pl.tracks);
    const savedAlbumTracks = (apiSnapshot.savedAlbums ?? []).flatMap((alb) => alb.tracks);
    const collectTracks = [
      ...apiSnapshot.savedTracks,
      ...savedAlbumTracks,
      ...playlistTracks,
      ...apiSnapshot.topTracks.long_term,
      ...apiSnapshot.topTracks.medium_term,
      ...apiSnapshot.topTracks.short_term,
    ];
    for (const t of collectTracks) {
      if (seenTrackIds.has(t.id)) continue;
      seenTrackIds.add(t.id);
      if (t.releaseYear) years.push(t.releaseYear);
    }
    for (const y of apiSnapshot.savedAlbumYears) {
      if (y >= 1900 && y <= 2030) years.push(y);
    }

    const { buckets, medianYear } = buildEraDistribution(years);

    return {
      source: 'api',
      artists,
      tracks,
      risersCount: artists.filter((a) => a.classification === 'Rising').length,
      evergreenCount: artists.filter((a) => a.classification === 'Evergreen Anchor').length,
      decayingCount: artists.filter((a) => a.classification === 'Decaying').length,
      eraDistribution: buckets,
      medianReleaseYear: medianYear,
      totalDatedItems: years.length,
    };
  }

  // Fallback: infer long_term / medium_term (last 180d) / short_term (last 35d) from Mode B streaming history
  if (records.length === 0) {
    return {
      source: 'inferred-history',
      artists: [],
      tracks: [],
      risersCount: 0,
      evergreenCount: 0,
      decayingCount: 0,
      eraDistribution: [],
      medianReleaseYear: null,
      totalDatedItems: 0,
    };
  }

  const maxTs = records[records.length - 1].timestampMs;
  const medCutoff = maxTs - 180 * MS_PER_DAY;
  const shortCutoff = maxTs - 35 * MS_PER_DAY;

  const rankByArtist = (subset: CleanStreamRecord[]): Map<string, number> => {
    const totals = new Map<string, number>();
    for (const r of subset) {
      totals.set(r.artistName, (totals.get(r.artistName) ?? 0) + r.msPlayed);
    }
    const sorted = Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50);
    return new Map(sorted.map(([name], idx) => [name, idx + 1]));
  };

  const longRanks = rankByArtist(records);
  const medRanks = rankByArtist(records.filter((r) => r.timestampMs >= medCutoff));
  const shortRanks = rankByArtist(records.filter((r) => r.timestampMs >= shortCutoff));

  const allNames = new Set<string>([...longRanks.keys(), ...medRanks.keys(), ...shortRanks.keys()]);
  const artists: RankDriftEntry[] = Array.from(allNames)
    .map((name) => {
      const longRank = longRanks.get(name) ?? null;
      const mediumRank = medRanks.get(name) ?? null;
      const shortRank = shortRanks.get(name) ?? null;
      const { delta, classification } = classifyDrift(longRank, mediumRank, shortRank);
      return { name, longRank, mediumRank, shortRank, deltaLongToShort: delta, classification };
    })
    .sort((a, b) => {
      const aBest = Math.min(a.shortRank ?? 99, a.mediumRank ?? 99, a.longRank ?? 99);
      const bBest = Math.min(b.shortRank ?? 99, b.mediumRank ?? 99, b.longRank ?? 99);
      return aBest - bBest;
    });

  const years = records.map((r) => r.releaseYear).filter((y): y is number => y !== null);
  const { buckets, medianYear } = buildEraDistribution(years);

  return {
    source: 'inferred-history',
    artists,
    tracks: [],
    risersCount: artists.filter((a) => a.classification === 'Rising').length,
    evergreenCount: artists.filter((a) => a.classification === 'Evergreen Anchor').length,
    decayingCount: artists.filter((a) => a.classification === 'Decaying').length,
    eraDistribution: buckets,
    medianReleaseYear: medianYear,
    totalDatedItems: years.length,
  };
}

function normalizeEntityKey(value: string): string {
  return value.trim().toLowerCase();
}

function getTrackDedupeKey(track: SpotifyApiTrack): string {
  if (track.id && !track.id.includes(':::')) {
    return `id:${track.id}`;
  }
  return `name:${normalizeEntityKey(track.name)}|||${normalizeEntityKey(track.artistName)}`;
}

function getAlbumDedupeKey(albumId: string | undefined, albumName: string, artistName: string): string {
  if (albumId && !albumId.includes(':::')) {
    return `id:${albumId}`;
  }
  return `name:${normalizeEntityKey(albumName)}|||${normalizeEntityKey(artistName)}`;
}

/**
 * Computes Full-Library Analytics across Saved Tracks + Saved Albums + Owned/Collaborative Playlists + Followed Artists:
 * - Total deduplicated unique tracks, unique artists, and unique albums
 * - Curation Velocity time-series (monthly & yearly) from `added_at` timestamps
 * - Artist Catalog Depth comparing saved track count against Top-50 rank-drift status
 */
export function computeLibraryAnalytics(
  apiSnapshot: SpotifyApiSnapshot | null,
  rankDrift: RankDriftAndEraMetrics,
  filter?: FilterConfig
): LibraryAnalyticsMetrics | null {
  if (!apiSnapshot) return null;

  const selectedArtist = filter?.selectedArtist ?? null;
  const savedTracks = apiSnapshot.savedTracks ?? [];
  const savedAlbums = apiSnapshot.savedAlbums ?? [];
  const followedArtists = apiSnapshot.followedArtists ?? [];
  const ownedPlaylists = apiSnapshot.ownedPlaylists ?? [];

  const uniqueTrackKeys = new Set<string>();
  const uniqueArtistKeys = new Set<string>();
  const uniqueAlbumKeys = new Set<string>();

  const registerTrackArtists = (track: SpotifyApiTrack) => {
    const names = track.artists && track.artists.length > 0 ? track.artists : [track.artistName];
    for (const name of names) {
      const norm = normalizeEntityKey(name);
      if (norm && norm !== 'unknown artist') uniqueArtistKeys.add(norm);
    }
  };

  // Per-artist deduplicated library tracking (saved vs total across saved + albums + playlists)
  const artistSavedTrackSets = new Map<string, Set<string>>();
  const artistPlaylistTrackSets = new Map<string, Set<string>>();
  const artistAllTrackSets = new Map<string, Set<string>>();
  const artistDisplayNames = new Map<string, string>();

  const recordArtistTrack = (
    artistName: string,
    trackKey: string,
    source: 'saved' | 'playlist' | 'album'
  ) => {
    const norm = normalizeEntityKey(artistName);
    if (!norm || norm === 'unknown artist') return;
    if (!artistDisplayNames.has(norm)) artistDisplayNames.set(norm, artistName);
    if (!artistAllTrackSets.has(norm)) artistAllTrackSets.set(norm, new Set<string>());
    artistAllTrackSets.get(norm)!.add(trackKey);

    if (source === 'saved') {
      if (!artistSavedTrackSets.has(norm)) artistSavedTrackSets.set(norm, new Set<string>());
      artistSavedTrackSets.get(norm)!.add(trackKey);
    } else if (source === 'playlist') {
      if (!artistPlaylistTrackSets.has(norm)) artistPlaylistTrackSets.set(norm, new Set<string>());
      artistPlaylistTrackSets.get(norm)!.add(trackKey);
    }
  };

  // Curation velocity buckets (monthly YYYY-MM and yearly YYYY)
  const monthlyVelocityMap = new Map<string, { saved: number; playlist: number }>();
  const yearlyVelocityMap = new Map<string, { saved: number; playlist: number }>();
  let totalDatedAdditions = 0;

  const recordAddedAt = (iso: string | null | undefined, kind: 'saved' | 'playlist') => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return;
    const d = new Date(ms);
    const yr = d.getUTCFullYear();
    if (yr < 2006 || yr > 2035) return;
    const monthKey = `${yr}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const yearKey = String(yr);

    const mBucket = monthlyVelocityMap.get(monthKey) ?? { saved: 0, playlist: 0 };
    mBucket[kind] += 1;
    monthlyVelocityMap.set(monthKey, mBucket);

    const yBucket = yearlyVelocityMap.get(yearKey) ?? { saved: 0, playlist: 0 };
    yBucket[kind] += 1;
    yearlyVelocityMap.set(yearKey, yBucket);
    totalDatedAdditions += 1;
  };

  // 1. Saved Tracks
  for (const t of savedTracks) {
    if (selectedArtist && t.artistName !== selectedArtist && !(t.artists ?? []).includes(selectedArtist)) {
      continue;
    }
    const tk = getTrackDedupeKey(t);
    uniqueTrackKeys.add(tk);
    registerTrackArtists(t);
    if (t.albumName && normalizeEntityKey(t.albumName) !== 'unknown album') {
      uniqueAlbumKeys.add(getAlbumDedupeKey(t.albumId, t.albumName, t.artistName));
    }
    recordArtistTrack(t.artistName, tk, 'saved');
    recordAddedAt(t.addedAt, 'saved');
  }

  // 2. Saved Albums (album metadata + embedded album tracks)
  for (const alb of savedAlbums) {
    if (selectedArtist && alb.artistName !== selectedArtist && !alb.artists.includes(selectedArtist)) {
      continue;
    }
    uniqueAlbumKeys.add(getAlbumDedupeKey(alb.id, alb.name, alb.artistName));
    for (const aName of alb.artists) {
      const norm = normalizeEntityKey(aName);
      if (norm && norm !== 'unknown artist') uniqueArtistKeys.add(norm);
    }
    for (const t of alb.tracks) {
      const tk = getTrackDedupeKey(t);
      uniqueTrackKeys.add(tk);
      registerTrackArtists(t);
      recordArtistTrack(t.artistName, tk, 'album');
    }
  }

  // 3. Owned / Collaborative Playlists
  let playlistTracksCount = 0;
  for (const pl of ownedPlaylists) {
    for (const t of pl.tracks) {
      if (selectedArtist && t.artistName !== selectedArtist && !(t.artists ?? []).includes(selectedArtist)) {
        continue;
      }
      playlistTracksCount += 1;
      const tk = getTrackDedupeKey(t);
      uniqueTrackKeys.add(tk);
      registerTrackArtists(t);
      if (t.albumName && normalizeEntityKey(t.albumName) !== 'unknown album') {
        uniqueAlbumKeys.add(getAlbumDedupeKey(t.albumId, t.albumName, t.artistName));
      }
      recordArtistTrack(t.artistName, tk, 'playlist');
      recordAddedAt(t.addedAt, 'playlist');
    }
  }

  // Build sorted Curation Velocity series (Monthly + Yearly)
  const sortedMonthKeys = Array.from(monthlyVelocityMap.keys()).sort();
  let cumSavedMonthly = 0;
  let peakCurationMonth: { label: string; count: number } | null = null;

  const curationVelocityMonthly: CurationVelocityPoint[] = sortedMonthKeys.map((monthKey) => {
    const bucket = monthlyVelocityMap.get(monthKey)!;
    const totalAdded = bucket.saved + bucket.playlist;
    cumSavedMonthly += bucket.saved;
    const [yr, mo] = monthKey.split('-').map(Number);
    const label = `${MONTH_NAMES[(mo - 1) % 12]} '${String(yr).slice(2)}`;
    if (!peakCurationMonth || totalAdded > peakCurationMonth.count) {
      peakCurationMonth = { label, count: totalAdded };
    }
    return {
      period: monthKey,
      label,
      savedTracksAdded: bucket.saved,
      playlistTracksAdded: bucket.playlist,
      totalAdded,
      cumulativeSaved: cumSavedMonthly,
    };
  });

  const sortedYearKeys = Array.from(yearlyVelocityMap.keys()).sort();
  let cumSavedYearly = 0;
  const curationVelocityYearly: CurationVelocityPoint[] = sortedYearKeys.map((yearKey) => {
    const bucket = yearlyVelocityMap.get(yearKey)!;
    cumSavedYearly += bucket.saved;
    return {
      period: yearKey,
      label: yearKey,
      savedTracksAdded: bucket.saved,
      playlistTracksAdded: bucket.playlist,
      totalAdded: bucket.saved + bucket.playlist,
      cumulativeSaved: cumSavedYearly,
    };
  });

  const avgMonthlyAdditions =
    curationVelocityMonthly.length > 0
      ? roundTo(totalDatedAdditions / curationVelocityMonthly.length, 1)
      : 0;

  // Build Artist Catalog Depth comparing saved track count vs Top-50 rank-drift status
  const driftByNormArtist = new Map<string, RankDriftEntry>();
  for (const entry of rankDrift.artists) {
    driftByNormArtist.set(normalizeEntityKey(entry.name), entry);
  }

  const followedNormSet = new Set<string>(followedArtists.map((a) => normalizeEntityKey(a.name)));
  let followedInTop50Count = 0;
  for (const norm of followedNormSet) {
    if (driftByNormArtist.has(norm)) followedInTop50Count++;
  }
  const followedInTop50Pct =
    followedNormSet.size > 0 ? roundTo((followedInTop50Count / followedNormSet.size) * 100, 1) : 0;

  const depthCandidates = new Set<string>([
    ...artistAllTrackSets.keys(),
    ...driftByNormArtist.keys(),
  ]);

  const artistCatalogDepth: ArtistCatalogDepthEntry[] = Array.from(depthCandidates)
    .map((norm) => {
      const drift = driftByNormArtist.get(norm);
      const displayName = drift?.name ?? artistDisplayNames.get(norm) ?? norm;
      const savedCount = artistSavedTrackSets.get(norm)?.size ?? 0;
      const totalLib = artistAllTrackSets.get(norm)?.size ?? 0;
      const playlistCount = artistPlaylistTrackSets.get(norm)?.size ?? 0;
      const driftStatus: CatalogDriftStatus = drift ? drift.classification : 'Outside Top 50';

      return {
        artistName: displayName,
        savedTrackCount: savedCount,
        totalLibraryTracks: totalLib,
        playlistTrackCount: playlistCount,
        driftStatus,
        longRank: drift?.longRank ?? null,
        mediumRank: drift?.mediumRank ?? null,
        shortRank: drift?.shortRank ?? null,
        isFollowed: followedNormSet.has(norm),
      };
    })
    .filter((entry) => entry.savedTrackCount > 0 || entry.totalLibraryTracks > 0)
    .sort(
      (a, b) =>
        b.savedTrackCount - a.savedTrackCount ||
        b.totalLibraryTracks - a.totalLibraryTracks ||
        a.artistName.localeCompare(b.artistName)
    );

  const deepArchiveOutsideTop50 = artistCatalogDepth
    .filter((a) => a.driftStatus === 'Outside Top 50' && a.savedTrackCount > 0)
    .slice(0, 10);

  return {
    lastSyncedAt: apiSnapshot.fetchedAt,
    deduplicatedUniqueTracks: uniqueTrackKeys.size,
    deduplicatedUniqueArtists: uniqueArtistKeys.size,
    deduplicatedUniqueAlbums: uniqueAlbumKeys.size,
    savedTracksCount: savedTracks.length,
    savedAlbumsCount: savedAlbums.length || apiSnapshot.savedAlbumsCount,
    followedArtistsCount: followedArtists.length,
    ownedPlaylistsCount: ownedPlaylists.length,
    playlistTracksCount,
    curationVelocityMonthly,
    curationVelocityYearly,
    totalDatedAdditions,
    avgMonthlyAdditions,
    peakCurationMonth,
    artistCatalogDepth,
    deepArchiveOutsideTop50,
    followedInTop50Count,
    followedInTop50Pct,
  };
}

/**
 * Synthesizes an API-only AnalyticsBundle (Mode A) when no Extended Streaming History JSON is loaded.
 */
function buildApiOnlyBundle(apiSnapshot: SpotifyApiSnapshot, filter: FilterConfig): AnalyticsBundle {
  const recentRecords: CleanStreamRecord[] = apiSnapshot.recentlyPlayed
    .filter((item) => !filter.selectedArtist || item.track.artistName === filter.selectedArtist)
    .map((item) => ({
      timestampMs: Date.parse(item.playedAt) || Date.now(),
      isoTs: item.playedAt,
      msPlayed: item.track.durationMs,
      trackName: item.track.name,
      artistName: item.track.artistName,
      albumName: item.track.albumName,
      platform: 'Spotify Web API',
      shuffle: false,
      skipped: false,
      reasonStart: 'api',
      reasonEnd: 'trackdone',
      releaseYear: item.track.releaseYear,
    }));

  // Combine saved tracks + playlist tracks into library-backed records when recent history is small
  const allPlaylistTracks = (apiSnapshot.ownedPlaylists ?? []).flatMap((pl) => pl.tracks);
  const combinedLibraryTracks = [...apiSnapshot.savedTracks, ...allPlaylistTracks].filter(
    (t) => !filter.selectedArtist || t.artistName === filter.selectedArtist
  );

  const syntheticRecords: CleanStreamRecord[] =
    combinedLibraryTracks.length > 0
      ? combinedLibraryTracks.map((t, idx) => ({
          timestampMs: t.addedAt ? Date.parse(t.addedAt) || Date.now() - idx * 3_600_000 : Date.now() - idx * 3_600_000,
          isoTs: t.addedAt || new Date(Date.now() - idx * 3_600_000).toISOString(),
          msPlayed: t.durationMs,
          trackName: t.name,
          artistName: t.artistName,
          albumName: t.albumName,
          platform: 'Spotify Library',
          shuffle: false,
          skipped: false,
          reasonStart: 'library',
          reasonEnd: 'trackdone',
          releaseYear: t.releaseYear,
        }))
      : recentRecords;

  const concentration = computeConcentration(syntheticRecords);
  const bivariate = computeBivariate(syntheticRecords);
  const rankDrift = computeRankDriftAndEras(apiSnapshot, []);
  const libraryAnalytics = computeLibraryAnalytics(apiSnapshot, rankDrift, filter);

  const totalMs = syntheticRecords.reduce((s, r) => s + r.msPlayed, 0);
  const uniqueArtists =
    libraryAnalytics && libraryAnalytics.deduplicatedUniqueArtists > 0
      ? libraryAnalytics.deduplicatedUniqueArtists
      : new Set(
          [
            ...apiSnapshot.topArtists.long_term.map((a) => a.name),
            ...apiSnapshot.savedTracks.map((t) => t.artistName),
            ...apiSnapshot.recentlyPlayed.map((r) => r.track.artistName),
          ].filter((n) => !filter.selectedArtist || n === filter.selectedArtist)
        ).size;
  const uniqueTracks =
    libraryAnalytics && libraryAnalytics.deduplicatedUniqueTracks > 0
      ? libraryAnalytics.deduplicatedUniqueTracks
      : new Set(
          [
            ...apiSnapshot.savedTracks.map((t) => t.id),
            ...apiSnapshot.topTracks.long_term.map((t) => t.id),
            ...apiSnapshot.recentlyPlayed.map((r) => r.track.id),
          ]
        ).size;

  const kpis: KpiMetrics = {
    totalHours: roundTo(totalMs / MS_PER_HOUR, 1),
    totalStreams: syntheticRecords.length,
    rawMusicStreamsInWindow: syntheticRecords.length,
    excludedSub30sCount: 0,
    uniqueArtists,
    uniqueTracks,
    // Mode A reflects catalog duration/items, never actual daily playback volume
    avgDailyMinutes: 0,
    bounceRatePct: 0,
    archetype: classifyArchetype(concentration.top5Pct),
    top5SharePct: concentration.top5Pct,
    dateSpanLabel: `Full Library (${apiSnapshot.savedTracks.length.toLocaleString()} saved · ${apiSnapshot.savedAlbumsCount.toLocaleString()} albums · ${(apiSnapshot.ownedPlaylists ?? []).length} playlists)`,
    activeDays: 0,
  };

  return {
    hasHistoryTelemetry: false,
    hasApiSnapshot: true,
    kpis,
    concentration,
    bivariate,
    rankDrift,
    discovery: null,
    skipSurvival: null,
    cadence: null,
    libraryAnalytics,
  };
}

/**
 * Master entry point: computes all statistical modules from Mode B history and/or Mode A API snapshot.
 */
export function computeAnalyticsBundle(
  allRecords: CleanStreamRecord[],
  apiSnapshot: SpotifyApiSnapshot | null,
  filter: FilterConfig
): AnalyticsBundle {
  if (allRecords.length === 0 && apiSnapshot) {
    return buildApiOnlyBundle(apiSnapshot, filter);
  }

  const { windowRecords, activeRecords } = filterStreamRecords(allRecords, filter);
  const concentration = computeConcentration(activeRecords);
  const bivariate = computeBivariate(activeRecords);
  const rankDrift = computeRankDriftAndEras(apiSnapshot, activeRecords);
  const libraryAnalytics = computeLibraryAnalytics(apiSnapshot, rankDrift, filter);
  const discovery = computeDiscoveryAndRetention(activeRecords);
  // Skip survival always inspects windowRecords so <30s drops appear in the survival curve
  const skipSurvival = computeKaplanMeier(windowRecords);
  const cadence = computeCadenceAndSessions(activeRecords);

  const totalMs = activeRecords.reduce((sum, r) => sum + r.msPlayed, 0);
  const uniqueArtists = concentration.allArtists.length;
  const uniqueTracks = new Set(activeRecords.map((r) => `${r.trackName}|||${r.artistName}`)).size;
  const bounceCount = windowRecords.filter((r) => r.msPlayed < SUB_30S_MS).length;
  const bounceRatePct =
    windowRecords.length > 0 ? roundTo((bounceCount / windowRecords.length) * 100, 1) : 0;

  let spanDays = 1;
  let dateSpanLabel = 'No records in range';
  if (activeRecords.length > 0) {
    const minTs = activeRecords[0].timestampMs;
    const maxTs = activeRecords[activeRecords.length - 1].timestampMs;
    spanDays = Math.max(1, Math.ceil((maxTs - minTs) / MS_PER_DAY) + 1);
    const fmt = (ms: number) =>
      new Date(ms).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    dateSpanLabel = `${fmt(minTs)} – ${fmt(maxTs)}`;
  }

  const activeDaySet = new Set(
    activeRecords.map((r) => new Date(r.timestampMs).toISOString().slice(0, 10))
  );

  const kpis: KpiMetrics = {
    totalHours: roundTo(totalMs / MS_PER_HOUR, 1),
    totalStreams: activeRecords.length,
    rawMusicStreamsInWindow: windowRecords.length,
    excludedSub30sCount: filter.excludeSub30s ? bounceCount : 0,
    uniqueArtists,
    uniqueTracks,
    avgDailyMinutes: roundTo(totalMs / MS_PER_MINUTE / spanDays, 1),
    bounceRatePct,
    archetype: classifyArchetype(concentration.top5Pct),
    top5SharePct: concentration.top5Pct,
    dateSpanLabel,
    activeDays: activeDaySet.size,
  };

  return {
    hasHistoryTelemetry: allRecords.length > 0,
    hasApiSnapshot: Boolean(apiSnapshot),
    kpis,
    concentration,
    bivariate,
    rankDrift,
    discovery,
    skipSurvival,
    cadence,
    libraryAnalytics,
  };
}
