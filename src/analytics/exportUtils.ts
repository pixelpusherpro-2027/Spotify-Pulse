import type {
  AnalyticsBundle,
  ExecutiveSummaryPayload,
  FilterConfig,
  IngestionMode,
} from './types';

/**
 * Compiles the strict compact aggregate payload sent to Gemini AI and exported via JSON.
 * Guarantees zero raw streaming logs are ever serialized or transmitted.
 */
export function buildExecutiveSummaryPayload(
  bundle: AnalyticsBundle,
  mode: IngestionMode,
  filters: FilterConfig
): ExecutiveSummaryPayload {
  return {
    generatedAt: new Date().toISOString(),
    mode,
    hasDeepHistoryTelemetry: bundle.hasHistoryTelemetry,
    activeFilters: { ...filters },
    kpis: { ...bundle.kpis },
    concentration: {
      gini: bundle.concentration.gini,
      hhi: bundle.concentration.hhi,
      hhiClassification: bundle.concentration.hhiClassification,
      top5Pct: bundle.concentration.top5Pct,
      top20Pct: bundle.concentration.top20Pct,
    },
    bivariate: {
      pearsonR: bundle.bivariate.pearsonR,
      rSquared: bundle.bivariate.rSquared,
      slopeMinutesPerPlay: bundle.bivariate.slope,
      shortRepeatOutliers: bundle.bivariate.shortRepeatOutliers.map((t) => ({
        track: t.trackName,
        artist: t.artistName,
        plays: t.playCount,
        totalMinutes: t.totalMinutes,
        avgMinPerPlay: t.avgMinutesPerPlay,
      })),
      longImmersionOutliers: bundle.bivariate.longImmersionOutliers.map((t) => ({
        track: t.trackName,
        artist: t.artistName,
        plays: t.playCount,
        totalMinutes: t.totalMinutes,
        avgMinPerPlay: t.avgMinutesPerPlay,
      })),
    },
    top15Artists: bundle.concentration.allArtists.slice(0, 15).map((a) => ({
      artist: a.artistName,
      hours: a.totalHours,
      streams: a.streams,
      sharePct: a.sharePct,
      skipRatePct: a.skipRatePct,
    })),
    top15Tracks: bundle.bivariate.tracks.slice(0, 15).map((t) => ({
      track: t.trackName,
      artist: t.artistName,
      plays: t.playCount,
      minutes: t.totalMinutes,
      skipRatePct: t.skipRatePct,
    })),
    rankDrift: {
      source: bundle.rankDrift.source,
      risers: bundle.rankDrift.artists
        .filter((a) => a.classification === 'Rising')
        .slice(0, 8)
        .map((a) => ({
          name: a.name,
          longRank: a.longRank,
          shortRank: a.shortRank,
          delta: a.deltaLongToShort,
        })),
      evergreens: bundle.rankDrift.artists
        .filter((a) => a.classification === 'Evergreen Anchor')
        .slice(0, 8)
        .map((a) => ({
          name: a.name,
          longRank: a.longRank,
          mediumRank: a.mediumRank,
          shortRank: a.shortRank,
        })),
      decayers: bundle.rankDrift.artists
        .filter((a) => a.classification === 'Decaying')
        .slice(0, 8)
        .map((a) => ({
          name: a.name,
          longRank: a.longRank,
          shortRank: a.shortRank,
          delta: a.deltaLongToShort,
        })),
      medianReleaseYear: bundle.rankDrift.medianReleaseYear,
      eraDistribution: bundle.rankDrift.eraDistribution,
    },
    fullLibrary: bundle.libraryAnalytics
      ? {
          lastSyncedAt: bundle.libraryAnalytics.lastSyncedAt,
          deduplicatedTotals: {
            uniqueTracks: bundle.libraryAnalytics.deduplicatedUniqueTracks,
            uniqueArtists: bundle.libraryAnalytics.deduplicatedUniqueArtists,
            uniqueAlbums: bundle.libraryAnalytics.deduplicatedUniqueAlbums,
          },
          sourceCounts: {
            savedTracks: bundle.libraryAnalytics.savedTracksCount,
            savedAlbums: bundle.libraryAnalytics.savedAlbumsCount,
            followedArtists: bundle.libraryAnalytics.followedArtistsCount,
            ownedPlaylists: bundle.libraryAnalytics.ownedPlaylistsCount,
            playlistItems: bundle.libraryAnalytics.playlistTracksCount,
          },
          curationVelocity: {
            totalDatedAdditions: bundle.libraryAnalytics.totalDatedAdditions,
            avgMonthlyAdditions: bundle.libraryAnalytics.avgMonthlyAdditions,
            peakMonth: bundle.libraryAnalytics.peakCurationMonth,
            byYear: bundle.libraryAnalytics.curationVelocityYearly.map((y) => ({
              year: y.period,
              savedTracksAdded: y.savedTracksAdded,
              playlistTracksAdded: y.playlistTracksAdded,
              totalAdded: y.totalAdded,
            })),
          },
          artistCatalogDepth: {
            top15SavedArtists: bundle.libraryAnalytics.artistCatalogDepth.slice(0, 15).map((a) => ({
              artist: a.artistName,
              savedTracks: a.savedTrackCount,
              totalLibraryTracks: a.totalLibraryTracks,
              driftStatus: a.driftStatus,
              longRank: a.longRank,
              shortRank: a.shortRank,
              isFollowed: a.isFollowed,
            })),
            deepArchiveOutsideTop50: bundle.libraryAnalytics.deepArchiveOutsideTop50.slice(0, 8).map((a) => ({
              artist: a.artistName,
              savedTracks: a.savedTrackCount,
              totalLibraryTracks: a.totalLibraryTracks,
              isFollowed: a.isFollowed,
            })),
            followedInTop50Count: bundle.libraryAnalytics.followedInTop50Count,
            followedInTop50Pct: bundle.libraryAnalytics.followedInTop50Pct,
          },
        }
      : null,
    skipDiagnostics: bundle.skipSurvival
      ? {
          overallSkipRatePct: bundle.skipSurvival.overallSkipRatePct,
          survivalAt30sPct: bundle.skipSurvival.survivalAt30sPct,
          survivalAt60sPct: bundle.skipSurvival.survivalAt60sPct,
          survivalAt180sPct: bundle.skipSurvival.survivalAt180sPct,
          medianSurvivalSeconds: bundle.skipSurvival.medianSurvivalSeconds,
          byReasonStart: bundle.skipSurvival.reasonStartTable.map((r) => ({
            reason: r.key,
            streams: r.streams,
            skipRatePct: r.skipRatePct,
            medianSeconds: r.medianSeconds,
          })),
          shuffleVsSequential: bundle.skipSurvival.shuffleComparison.map((r) => ({
            mode: r.label,
            streams: r.streams,
            skipRatePct: r.skipRatePct,
            medianSeconds: r.medianSeconds,
          })),
        }
      : null,
    cadenceAndSessions: bundle.cadence
      ? {
          peakWindow: bundle.cadence.peakWindowLabel,
          weekdayAvgMinutes: bundle.cadence.weekdayAvgMinutes,
          weekendAvgMinutes: bundle.cadence.weekendAvgMinutes,
          lateNightSharePct: bundle.cadence.lateNightSharePct,
          totalSessions: bundle.cadence.totalSessions,
          medianSessionMinutes: bundle.cadence.medianSessionMinutes,
          medianTracksPerSession: bundle.cadence.medianTracksPerSession,
          shufflePct: bundle.cadence.shufflePct,
          topPlatforms: bundle.cadence.platforms.slice(0, 5),
          microLoopCount: bundle.cadence.microLoops.length,
          topMicroLoops: bundle.cadence.microLoops.slice(0, 8).map((m) => ({
            track: m.trackName,
            artist: m.artistName,
            repeats: m.repeatCount,
            totalMinutes: m.totalMinutes,
            tag: m.tag,
            startedAt: m.startedAt,
          })),
        }
      : null,
    discoveryAndRetention: bundle.discovery
      ? {
          avgMonthlyDiscoveryRatePct: bundle.discovery.avgDiscoveryRatePct,
          retentionHalfLifeMonths: bundle.discovery.retentionHalfLifeMonths,
          monthsAnalyzed: bundle.discovery.monthlySeries.length,
        }
      : null,
  };
}

export function buildExecutiveMarkdownReport(
  summary: ExecutiveSummaryPayload,
  aiReportMarkdown: string | null
): string {
  const isApiMode = summary.mode === 'api';
  const lines: string[] = [
    '# Spotify Telemetry & Behavioral Analytics — Executive Audit',
    '',
    `- **Generated:** ${new Date(summary.generatedAt).toLocaleString('en-US')}`,
    `- **Ingestion Mode:** ${summary.mode.toUpperCase()}`,
    `- **Observation Window:** ${summary.kpis.dateSpanLabel}`,
    `- **User Archetype:** ${summary.kpis.archetype} (Top-5 Artist Share: ${summary.kpis.top5SharePct}%)`,
    '',
    '## Executive KPI Summary',
    '',
    '| Metric | Value |',
    '| :--- | ---: |',
    isApiMode
      ? `| Catalog Runtime (Summed Track Duration) | ${summary.kpis.totalHours.toLocaleString()} hrs |`
      : `| Total Listening Hours | ${summary.kpis.totalHours.toLocaleString()} hrs |`,
    isApiMode
      ? `| Catalog Items | ${summary.kpis.totalStreams.toLocaleString()} |`
      : `| Total Streams | ${summary.kpis.totalStreams.toLocaleString()} |`,
    `| Unique Artists | ${summary.kpis.uniqueArtists.toLocaleString()} |`,
    `| Unique Tracks | ${summary.kpis.uniqueTracks.toLocaleString()} |`,
    isApiMode
      ? '| Average Daily Listening | N/A (Requires Extended History JSON) |'
      : `| Average Daily Listening | ${summary.kpis.avgDailyMinutes} min/day |`,
    isApiMode
      ? '| <30s Bounce Rate | N/A (Requires Extended History JSON) |'
      : `| <30s Bounce Rate | ${summary.kpis.bounceRatePct}% |`,
    `| Gini Coefficient | ${summary.concentration.gini} |`,
    `| Herfindahl-Hirschman Index (HHI) | ${summary.concentration.hhi} (${summary.concentration.hhiClassification}) |`,
    `| Top-20 Artist Share | ${summary.concentration.top20Pct}% |`,
    `| Frequency vs. Depth Pearson r | ${summary.bivariate.pearsonR} (slope: ${summary.bivariate.slopeMinutesPerPlay} min/play) |`,
    '',
    isApiMode ? '## Top 10 Artists by Catalog Runtime' : '## Top 10 Artists by Listening Time',
    '',
    isApiMode
      ? '| Rank | Artist | Runtime (hrs) | Library Items | Share | Skip Rate |'
      : '| Rank | Artist | Hours | Streams | Share | Skip Rate |',
    '| ---: | :--- | ---: | ---: | ---: | ---: |',
    ...summary.top15Artists.slice(0, 10).map(
      (a, idx) =>
        `| ${idx + 1} | ${a.artist} | ${a.hours} | ${a.streams} | ${a.sharePct}% | ${isApiMode ? 'N/A' : `${a.skipRatePct}%`} |`
    ),
    '',
  ];

  if (summary.fullLibrary) {
    const fl = summary.fullLibrary;
    lines.push(
      '## Full-Library Architecture & Curation Velocity',
      '',
      `- **Deduplicated Catalog Totals:** ${fl.deduplicatedTotals.uniqueTracks.toLocaleString()} unique tracks · ${fl.deduplicatedTotals.uniqueArtists.toLocaleString()} unique artists · ${fl.deduplicatedTotals.uniqueAlbums.toLocaleString()} unique albums`,
      `- **Library Sources:** ${fl.sourceCounts.savedTracks.toLocaleString()} saved tracks · ${fl.sourceCounts.savedAlbums.toLocaleString()} saved albums · ${fl.sourceCounts.followedArtists.toLocaleString()} followed artists · ${fl.sourceCounts.ownedPlaylists} owned/collab playlists (${fl.sourceCounts.playlistItems.toLocaleString()} items)`,
      `- **Curation Velocity:** ${fl.curationVelocity.avgMonthlyAdditions} tracks/month avg${fl.curationVelocity.peakMonth ? ` (Peak: ${fl.curationVelocity.peakMonth.label} with ${fl.curationVelocity.peakMonth.count} additions)` : ''}`,
      `- **Followed Artist Alignment:** ${fl.artistCatalogDepth.followedInTop50Count} of ${fl.sourceCounts.followedArtists} followed artists appear in Top-50 windows (${fl.artistCatalogDepth.followedInTop50Pct}%)`,
      ''
    );
  }

  if (summary.skipDiagnostics) {
    lines.push(
      '## Skip Survival & Trigger Friction',
      '',
      `- **Overall Skip Rate:** ${summary.skipDiagnostics.overallSkipRatePct}%`,
      `- **Kaplan-Meier Survival at 30s:** ${summary.skipDiagnostics.survivalAt30sPct}%`,
      `- **Kaplan-Meier Survival at 60s:** ${summary.skipDiagnostics.survivalAt60sPct}%`,
      `- **Kaplan-Meier Survival at 180s:** ${summary.skipDiagnostics.survivalAt180sPct}%`,
      '',
      '| Start Trigger | Streams | Skip Rate | Median Duration |',
      '| :--- | ---: | ---: | ---: |',
      ...summary.skipDiagnostics.byReasonStart.map(
        (r) => `| ${r.reason} | ${r.streams} | ${r.skipRatePct}% | ${r.medianSeconds}s |`
      ),
      ''
    );
  }

  if (summary.cadenceAndSessions) {
    lines.push(
      '## Circadian Cadence & Session Architecture',
      '',
      `- **Peak Listening Window:** ${summary.cadenceAndSessions.peakWindow}`,
      `- **Weekday vs. Weekend Avg:** ${summary.cadenceAndSessions.weekdayAvgMinutes} min/day vs. ${summary.cadenceAndSessions.weekendAvgMinutes} min/day`,
      `- **Total Sessions (>30m gap):** ${summary.cadenceAndSessions.totalSessions}`,
      `- **Median Session Length:** ${summary.cadenceAndSessions.medianSessionMinutes} min (${summary.cadenceAndSessions.medianTracksPerSession} tracks)`,
      `- **Shuffle Ratio:** ${summary.cadenceAndSessions.shufflePct}%`,
      `- **Detected Micro-Loop Clusters (>=3 consecutive):** ${summary.cadenceAndSessions.microLoopCount}`,
      ''
    );
  }

  if (aiReportMarkdown) {
    lines.push('---', '', '# Gemini AI Executive Analyst Synthesis', '', aiReportMarkdown, '');
  } else {
    lines.push(
      '---',
      '',
      '_Note: Run "Generate Executive Audit" in the AI Executive Brief panel to append the Gemini AI synthesis to this report._',
      ''
    );
  }

  return lines.join('\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
