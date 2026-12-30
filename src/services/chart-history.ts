import { and, asc, count, desc, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  genieDailyChartRanks,
  genieHot100HourlyRanks,
  liveFilterSnapshots,
  trackDailyChartRanks,
} from "../db/schema.js";
import { findNearestChartSnapshot } from "./snapshot-selection.js";
import type { LiveChartKey, LiveChartPosition, LiveFilterData } from "./playlist.js";

export const HISTORY_CHARTS: Array<{ key: LiveChartKey; label: string }> = [
  { key: "top100", label: "Top 100" },
  { key: "hot100_30", label: "Hot 100 · 30d" },
  { key: "hot100_100", label: "Hot 100 · 100d" },
  { key: "day", label: "Daily" },
  { key: "week", label: "Weekly" },
  { key: "month", label: "Monthly" },
];

const chartKeys = HISTORY_CHARTS.map((chart) => chart.key);
const snapshotPageSize = 500;
const playlistId = "529294115";
type RankMovement = LiveChartPosition["movement"];

export async function getChartHistoryCalendar() {
  const dateExpression = sql<string>`to_char(${liveFilterSnapshots.capturedAt} AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD')`;
  const [snapshotRows, genieDailyRows, genieHourlyRows, trackDailyRows] = await Promise.all([
    db
      .select({ date: dateExpression, snapshotCount: count() })
      .from(liveFilterSnapshots)
      .where(
        and(
          eq(liveFilterSnapshots.playlistId, playlistId),
          sql`jsonb_path_exists(${liveFilterSnapshots.payload}, '$.tracks[*].positions.* ? (@.rank like_regex "^[1-9][0-9]*$")')`,
        ),
      )
      .groupBy(dateExpression),
    db
      .select({ date: genieDailyChartRanks.chartDate, manualEntryCount: count() })
      .from(genieDailyChartRanks)
      .where(gt(genieDailyChartRanks.rank, 0))
      .groupBy(genieDailyChartRanks.chartDate),
    db
      .select({ date: genieHot100HourlyRanks.chartDate, manualEntryCount: count() })
      .from(genieHot100HourlyRanks)
      .where(gt(genieHot100HourlyRanks.rank, 0))
      .groupBy(genieHot100HourlyRanks.chartDate),
    db
      .select({ date: trackDailyChartRanks.chartDate, manualEntryCount: count() })
      .from(trackDailyChartRanks)
      .where(gt(trackDailyChartRanks.rank, 0))
      .groupBy(trackDailyChartRanks.chartDate),
  ]);
  const dates = new Map<string, { snapshotCount: number; manualEntryCount: number }>();

  for (const { date, snapshotCount } of snapshotRows) {
    dates.set(date, { snapshotCount, manualEntryCount: 0 });
  }
  for (const rows of [genieDailyRows, genieHourlyRows, trackDailyRows]) {
    for (const { date, manualEntryCount } of rows) {
      const existing = dates.get(date) ?? { snapshotCount: 0, manualEntryCount: 0 };
      existing.manualEntryCount += manualEntryCount;
      dates.set(date, existing);
    }
  }

  const sortedDates = Array.from(dates, ([date, counts]) => ({ date, ...counts })).sort(
    (left, right) => left.date.localeCompare(right.date),
  );

  return {
    dates: sortedDates,
    latestDate: sortedDates.length ? sortedDates[sortedDates.length - 1]!.date : null,
  };
}

type Snapshot = {
  id: number;
  capturedAt: Date;
  payload: LiveFilterData;
};

export interface ChartHistoryEntry {
  id: string;
  snapshotId: number;
  capturedAt: string;
  songId: string;
  title: string;
  artists: string[];
  album: string;
  imageUrl: string;
  chartKey: LiveChartKey;
  chartLabel: string;
  rank: number;
  previousRank: number | null;
  rankDelta: number | null;
  melonMovement: RankMovement | null;
  peakRank: number | null;
  officialTime: string | null;
}

export interface ChartHistoryOptions {
  from: Date;
  toExclusive: Date;
  chart: LiveChartKey | "all";
  search: string;
  songId?: string;
  sort: "date_desc" | "date_asc" | "rank_asc" | "rank_desc";
  page: number;
  pageSize: number;
  snapshotMode?: boolean;
  snapshotAt?: Date;
  includeManualEntries?: boolean;
}

function pairKey(songId: string, chartKey: LiveChartKey): string {
  return songId + ":" + chartKey;
}

function rankValue(value: string | null | undefined): number | null {
  if (!value) return null;
  const rank = Number.parseInt(value, 10);
  return Number.isInteger(rank) && rank > 0 ? rank : null;
}

function selectedCharts(chart: ChartHistoryOptions["chart"]): LiveChartKey[] {
  return chart === "all" ? chartKeys : [chart];
}

function matchesSearch(
  track: LiveFilterData["tracks"][number],
  options: ChartHistoryOptions,
): boolean {
  if (options.songId && track.songId !== options.songId) return false;
  const search = options.search.trim().toLocaleLowerCase();
  if (!search) return true;
  return [track.title, ...(track.artists ?? [])]
    .join(" ")
    .toLocaleLowerCase()
    .includes(search);
}

async function readLatestPlaylistTracks() {
  const [snapshot] = await db
    .select({ payload: liveFilterSnapshots.payload })
    .from(liveFilterSnapshots)
    .where(eq(liveFilterSnapshots.playlistId, playlistId))
    .orderBy(desc(liveFilterSnapshots.capturedAt), desc(liveFilterSnapshots.id))
    .limit(1);
  const seen = new Set<string>();
  const tracks: Array<{ songId: string; title: string; artists: string[]; albumId: string | null; imageUrl: string }> = [];

  for (const track of snapshot?.payload?.tracks ?? []) {
    if (!track.songId || seen.has(track.songId)) continue;
    seen.add(track.songId);
    tracks.push({
      songId: track.songId,
      title: track.title || "Untitled track",
      artists: Array.isArray(track.artists) ? track.artists.filter(Boolean) : [],
      albumId: typeof track.albumId === "string" ? track.albumId : null,
      imageUrl: typeof track.imageUrl === "string" ? track.imageUrl : "",
    });
  }

  return tracks;
}

async function readRange(from: Date, toExclusive: Date): Promise<Snapshot[]> {
  const snapshots: Snapshot[] = [];
  let cursor: { capturedAt: Date; id: number } | undefined;

  while (true) {
    const cursorCondition = cursor
      ? or(
          gt(liveFilterSnapshots.capturedAt, cursor.capturedAt),
          and(
            eq(liveFilterSnapshots.capturedAt, cursor.capturedAt),
            gt(liveFilterSnapshots.id, cursor.id),
          ),
        )
      : undefined;
    const batch = await db
      .select({
        id: liveFilterSnapshots.id,
        capturedAt: liveFilterSnapshots.capturedAt,
        payload: liveFilterSnapshots.payload,
      })
      .from(liveFilterSnapshots)
      .where(
        and(
          eq(liveFilterSnapshots.playlistId, playlistId),
          gte(liveFilterSnapshots.capturedAt, from),
          lt(liveFilterSnapshots.capturedAt, toExclusive),
          cursorCondition,
        ),
      )
      .orderBy(asc(liveFilterSnapshots.capturedAt), asc(liveFilterSnapshots.id))
      .limit(snapshotPageSize);

    if (!batch.length) break;
    snapshots.push(...batch);
    const last = batch[batch.length - 1]!;
    cursor = { capturedAt: last.capturedAt, id: last.id };
    if (batch.length < snapshotPageSize) break;
  }

  return snapshots;
}

async function readPriorRanks(
  from: Date,
  targetPairs: Set<string>,
): Promise<Map<string, number | null>> {
  const priorRanks = new Map<string, number | null>();
  if (!targetPairs.size) return priorRanks;

  let cursor: { capturedAt: Date; id: number } | undefined;
  while (priorRanks.size < targetPairs.size) {
    const cursorCondition = cursor
      ? or(
          lt(liveFilterSnapshots.capturedAt, cursor.capturedAt),
          and(
            eq(liveFilterSnapshots.capturedAt, cursor.capturedAt),
            lt(liveFilterSnapshots.id, cursor.id),
          ),
        )
      : undefined;
    const batch = await db
      .select({
        id: liveFilterSnapshots.id,
        capturedAt: liveFilterSnapshots.capturedAt,
        payload: liveFilterSnapshots.payload,
      })
      .from(liveFilterSnapshots)
      .where(
        and(
          eq(liveFilterSnapshots.playlistId, playlistId),
          lt(liveFilterSnapshots.capturedAt, from),
          cursorCondition,
        ),
      )
      .orderBy(desc(liveFilterSnapshots.capturedAt), desc(liveFilterSnapshots.id))
      .limit(snapshotPageSize);

    if (!batch.length) break;
    for (const snapshot of batch) {
      for (const track of snapshot.payload?.tracks ?? []) {
        if (!track.songId) continue;
        for (const chartKey of chartKeys) {
          const key = pairKey(track.songId, chartKey);
          const chartLabel = HISTORY_CHARTS.find((item) => item.key === chartKey)!.label;
          if (
            !targetPairs.has(key) ||
            priorRanks.has(key) ||
            snapshot.payload.unavailableCharts?.includes(chartLabel)
          ) continue;
          const position = track.positions?.[chartKey];
          if (position === undefined) continue;
          priorRanks.set(key, rankValue(position?.rank));
        }
      }
    }
    const last = batch[batch.length - 1]!;
    cursor = { capturedAt: last.capturedAt, id: last.id };
    if (batch.length < snapshotPageSize) break;
  }

  return priorRanks;
}

export async function getChartHistory(options: ChartHistoryOptions) {
  const [rangeSnapshots, playlistTracks] = await Promise.all([
    options.snapshotMode && options.snapshotAt
      ? readRange(new Date("2000-01-01T00:00:00.000Z"), new Date("2100-01-01T00:00:00.000Z"))
      : readRange(options.from, options.toExclusive),
    readLatestPlaylistTracks(),
  ]);
  const selectedSnapshot = options.snapshotMode && options.snapshotAt
    ? findNearestChartSnapshot(rangeSnapshots, options.snapshotAt, selectedCharts(options.chart))
    : undefined;
  const snapshots = options.snapshotMode
    ? selectedSnapshot ? [selectedSnapshot] : []
    : rangeSnapshots;
  const charts = selectedCharts(options.chart);
  const targetPairs = new Set<string>();

  for (const snapshot of snapshots) {
    for (const track of snapshot.payload?.tracks ?? []) {
      if (!track.songId || !matchesSearch(track, options)) continue;
      for (const chartKey of charts) {
        if (rankValue(track.positions?.[chartKey]?.rank) !== null) {
          targetPairs.add(pairKey(track.songId, chartKey));
        }
      }
    }
  }

  const priorRanksFrom = options.snapshotMode && selectedSnapshot
    ? selectedSnapshot.capturedAt
    : options.from;
  const lastRanks = await readPriorRanks(priorRanksFrom, targetPairs);
  const entries: ChartHistoryEntry[] = [];

  if (options.includeManualEntries && !options.songId) {
    const fromDateKst = new Date(options.from.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const toDateKst = new Date(options.toExclusive.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const [genieDailyRows, genieHourlyRows, trackDailyRows] = await Promise.all([
      db.select().from(genieDailyChartRanks).where(and(
        gte(genieDailyChartRanks.chartDate, fromDateKst),
        lt(genieDailyChartRanks.chartDate, toDateKst),
        gt(genieDailyChartRanks.rank, 0),
      )),
      db.select().from(genieHot100HourlyRanks).where(and(
        gte(genieHot100HourlyRanks.chartDate, fromDateKst),
        lt(genieHot100HourlyRanks.chartDate, toDateKst),
        gt(genieHot100HourlyRanks.rank, 0),
      )),
      db.select().from(trackDailyChartRanks).where(and(
        gte(trackDailyChartRanks.chartDate, fromDateKst),
        lt(trackDailyChartRanks.chartDate, toDateKst),
        gt(trackDailyChartRanks.rank, 0),
      )),
    ]);
    const tracksById = new Map(playlistTracks.map((track) => [track.songId, track]));
    const genieTrack = playlistTracks.find((track) => track.title.trim().toLocaleUpperCase() === "GENIE")
      ?? { songId: "", title: "GENIE", artists: [] };
    const noProblemTrack = playlistTracks.find((track) => /\bNO PROBLEM\b/i.test(track.title))
      ?? { songId: "", title: "No Problem", artists: [] };

    for (const row of genieHourlyRows) {
      const track = row.songId ? tracksById.get(row.songId) ?? {
        songId: row.songId,
        title: "Untitled track",
        artists: [],
      } : genieTrack;
      const chartKey: LiveChartKey = row.periodDays === 30 ? "hot100_30" : "hot100_100";
      if (!charts.includes(chartKey)) continue;
      const capturedAt = new Date(`${row.chartDate}T${String(row.chartHour).padStart(2, "0")}:00:00+09:00`);
      entries.push({
        id: `manual-hourly:${row.id}`,
        snapshotId: row.id,
        capturedAt: capturedAt.toISOString(),
        songId: track.songId,
        title: track.title,
        artists: track.artists,
        album: "",
        imageUrl: "",
        chartKey,
        chartLabel: row.songId ? HISTORY_CHARTS.find((chart) => chart.key === chartKey)!.label : `Genie Hot 100 · ${row.periodDays}d`,
        rank: row.rank,
        previousRank: null,
        rankDelta: null,
        melonMovement: null,
        peakRank: null,
        officialTime: `${String(row.chartHour).padStart(2, "0")}:00 KST`,
      });
    }

    if (charts.includes("day")) {
      for (const row of genieDailyRows) {
        const capturedAt = new Date(`${row.chartDate}T00:00:00+09:00`);
        entries.push({
          id: `manual-genie-daily:${row.id}`,
          snapshotId: row.id,
          capturedAt: capturedAt.toISOString(),
          songId: noProblemTrack.songId,
          title: noProblemTrack.title,
          artists: noProblemTrack.artists,
          album: "",
          imageUrl: "",
          chartKey: "day",
          chartLabel: "Daily",
          rank: row.rank,
          previousRank: null,
          rankDelta: null,
          melonMovement: null,
          peakRank: null,
          officialTime: row.chartDate,
        });
      }

      for (const row of trackDailyRows) {
        const track = tracksById.get(row.songId) ?? {
          songId: row.songId,
          title: "Untitled track",
          artists: [],
        };
        const capturedAt = new Date(`${row.chartDate}T00:00:00+09:00`);
        entries.push({
          id: `manual-track-daily:${row.id}`,
          snapshotId: row.id,
          capturedAt: capturedAt.toISOString(),
          songId: track.songId,
          title: track.title,
          artists: track.artists,
          album: "",
          imageUrl: "",
          chartKey: "day",
          chartLabel: "Daily",
          rank: row.rank,
          previousRank: null,
          rankDelta: null,
          melonMovement: null,
          peakRank: null,
          officialTime: row.chartDate,
        });
      }
    }
  }

  for (const snapshot of snapshots) {
    for (const track of snapshot.payload?.tracks ?? []) {
      if (!track.songId || !matchesSearch(track, options)) continue;
      for (const chartKey of charts) {
        const chartLabel = HISTORY_CHARTS.find((item) => item.key === chartKey)!.label;
        if (snapshot.payload.unavailableCharts?.includes(chartLabel)) continue;
        const position = track.positions?.[chartKey];
        if (position === undefined) continue;
        const rank = rankValue(position?.rank);
        const key = pairKey(track.songId, chartKey);
        if (rank === null) {
          if (targetPairs.has(key)) lastRanks.set(key, null);
          continue;
        }

        if (!targetPairs.has(key)) continue;
        const previousRank = lastRanks.get(key) ?? null;
        const rankDelta = previousRank === null ? null : previousRank - rank;
        lastRanks.set(key, rank);
        entries.push({
          id: snapshot.id + ":" + chartKey + ":" + track.songId,
          snapshotId: snapshot.id,
          capturedAt: snapshot.capturedAt.toISOString(),
          songId: track.songId,
          title: track.title || "Untitled track",
          artists: Array.isArray(track.artists) ? track.artists.filter(Boolean) : [],
          album: track.album || "",
          imageUrl: track.imageUrl || "",
          chartKey,
          chartLabel,
          rank,
          previousRank,
          rankDelta,
          melonMovement: position?.movement ?? position?.rankChange ?? null,
          peakRank: track.peakRanks?.[chartKey] ?? position?.peakRank ?? null,
          officialTime: position?.officialTime ?? null,
        });
      }
    }
  }

  const genieTrack = options.songId
    ? playlistTracks.find((track) => track.songId === options.songId && track.title.trim().toLocaleUpperCase() === "GENIE")
    : undefined;
  const noProblemTrack = options.songId
    ? playlistTracks.find((track) =>
        track.songId === options.songId &&
        /\bNO PROBLEM\b/i.test(track.title),
      )
    : undefined;
  const historyTrack = options.songId
    ? playlistTracks.find((track) =>
        track.songId === options.songId &&
        (/\bUNFAIR\b/i.test(track.title) ||
          track.title.trim().toLocaleUpperCase() === "REV IT UP" ||
          track.title.trim().toLocaleUpperCase() === "SLOW IT DOWN"),
      )
    : undefined;
  if (genieTrack) {
    const genieRanks = await db
      .select()
      .from(genieHot100HourlyRanks)
      .where(isNull(genieHot100HourlyRanks.songId))
      .orderBy(asc(genieHot100HourlyRanks.chartDate), asc(genieHot100HourlyRanks.chartHour));
    for (const row of genieRanks) {
      const chartKey: LiveChartKey = row.periodDays === 30 ? "hot100_30" : "hot100_100";
      if (!charts.includes(chartKey)) continue;
      const capturedAt = new Date(`${row.chartDate}T${String(row.chartHour).padStart(2, "0")}:00:00+09:00`);
      if (capturedAt < options.from || capturedAt >= options.toExclusive) continue;
      entries.push({
        id: `genie:${row.id}`,
        snapshotId: row.id,
        capturedAt: capturedAt.toISOString(),
        songId: genieTrack.songId,
        title: genieTrack.title,
        artists: genieTrack.artists,
        album: "",
        imageUrl: "",
        chartKey,
        chartLabel: `Genie Hot 100 · ${row.periodDays}d`,
        rank: row.rank,
        previousRank: null,
        rankDelta: null,
        melonMovement: null,
        peakRank: null,
        officialTime: `${String(row.chartHour).padStart(2, "0")}:00 KST`,
      });
    }
    for (const chartKey of ["day", "hot100_30", "hot100_100"] as const) {
      const genieEntries = entries
        .filter((entry) => entry.chartLabel.startsWith("Genie ") && entry.chartKey === chartKey)
        .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt));
      for (let index = 1; index < genieEntries.length; index += 1) {
        const previous = genieEntries[index - 1]!;
        const current = genieEntries[index]!;
        current.previousRank = previous.rank;
        current.rankDelta = previous.rank - current.rank;
      }
    }
  }

  if (historyTrack) {
    const trackRanks = await db
      .select()
      .from(genieHot100HourlyRanks)
      .where(eq(genieHot100HourlyRanks.songId, historyTrack.songId))
      .orderBy(asc(genieHot100HourlyRanks.chartDate), asc(genieHot100HourlyRanks.chartHour));

    for (const row of trackRanks) {
      const chartKey: LiveChartKey = row.periodDays === 30 ? "hot100_30" : "hot100_100";
      if (!charts.includes(chartKey)) continue;
      const capturedAt = new Date(`${row.chartDate}T${String(row.chartHour).padStart(2, "0")}:00:00+09:00`);
      if (capturedAt < options.from || capturedAt >= options.toExclusive) continue;
      entries.push({
        id: `track-history:${row.id}`,
        snapshotId: row.id,
        capturedAt: capturedAt.toISOString(),
        songId: historyTrack.songId,
        title: historyTrack.title,
        artists: historyTrack.artists,
        album: "",
        imageUrl: "",
        chartKey,
        chartLabel: HISTORY_CHARTS.find((chart) => chart.key === chartKey)!.label,
        rank: row.rank,
        previousRank: null,
        rankDelta: null,
        melonMovement: null,
        peakRank: null,
        officialTime: `${String(row.chartHour).padStart(2, "0")}:00 KST`,
      });
    }

    if (charts.includes("day")) {
      const dailyRanks = await db
        .select()
        .from(trackDailyChartRanks)
        .where(eq(trackDailyChartRanks.songId, historyTrack.songId))
        .orderBy(asc(trackDailyChartRanks.chartDate));
      const fromDateKst = new Date(options.from.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const toDateKst = new Date(options.toExclusive.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      for (const row of dailyRanks) {
        if (row.chartDate < fromDateKst || row.chartDate >= toDateKst) continue;
        const capturedAt = new Date(`${row.chartDate}T00:00:00+09:00`);
        entries.push({
          id: `track-daily:${row.id}`,
          snapshotId: row.id,
          capturedAt: capturedAt.toISOString(),
          songId: historyTrack.songId,
          title: historyTrack.title,
          artists: historyTrack.artists,
          album: "",
          imageUrl: "",
          chartKey: "day",
          chartLabel: "Daily",
          rank: row.rank,
          previousRank: null,
          rankDelta: null,
          melonMovement: null,
          peakRank: null,
          officialTime: row.chartDate,
        });
      }
    }

    for (const chartKey of ["day", "hot100_30", "hot100_100"] as const) {
      const unfairEntries = entries
        .filter((entry) => entry.songId === historyTrack.songId && entry.chartKey === chartKey)
        .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt));
      for (let index = 1; index < unfairEntries.length; index += 1) {
        const previous = unfairEntries[index - 1]!;
        const current = unfairEntries[index]!;
        current.previousRank = previous.rank;
        current.rankDelta = previous.rank - current.rank;
      }
    }
  }

  if (noProblemTrack && charts.includes("day")) {
    const dailyRanks = await db
      .select()
      .from(genieDailyChartRanks)
      .orderBy(asc(genieDailyChartRanks.chartDate));
    const fromDateKst = new Date(options.from.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const toDateKst = new Date(options.toExclusive.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const row of dailyRanks) {
      if (row.chartDate < fromDateKst || row.chartDate >= toDateKst) continue;
      const capturedAt = new Date(`${row.chartDate}T00:00:00+09:00`);
      entries.push({
        id: `genie-daily:${row.id}`,
        snapshotId: row.id,
        capturedAt: capturedAt.toISOString(),
        songId: noProblemTrack.songId,
        title: noProblemTrack.title,
        artists: noProblemTrack.artists,
        album: "",
        imageUrl: "",
        chartKey: "day",
        chartLabel: "Daily",
        rank: row.rank,
        previousRank: null,
        rankDelta: null,
        melonMovement: null,
        peakRank: null,
        officialTime: row.chartDate,
      });
    }
    const noProblemDailyEntries = entries
      .filter((entry) => entry.chartLabel === "Daily")
      .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt));
    for (let index = 1; index < noProblemDailyEntries.length; index += 1) {
      const previous = noProblemDailyEntries[index - 1]!;
      const current = noProblemDailyEntries[index]!;
      current.previousRank = previous.rank;
      current.rankDelta = previous.rank - current.rank;
    }
  }

  entries.sort((left, right) => {
    if (options.sort === "date_asc") {
      return left.capturedAt.localeCompare(right.capturedAt) || left.rank - right.rank;
    }
    if (options.sort === "rank_asc") {
      return left.rank - right.rank || right.capturedAt.localeCompare(left.capturedAt);
    }
    if (options.sort === "rank_desc") {
      return right.rank - left.rank || right.capturedAt.localeCompare(left.capturedAt);
    }
    return right.capturedAt.localeCompare(left.capturedAt) || left.rank - right.rank;
  });

  const total = entries.length;
  const start = (options.page - 1) * options.pageSize;
  const rows = entries.slice(start, start + options.pageSize);
  const trackSeries = options.songId
    ? entries
        .filter((entry) => entry.songId === options.songId)
        .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt))
        .slice(-1000)
    : [];
  const uniqueTracks = new Set(entries.map((entry) => entry.songId));
  const snapshotTracks = selectedSnapshot
    ? (selectedSnapshot.payload?.tracks ?? []).filter((track) =>
        track.songId &&
        matchesSearch(track, options) &&
        charts.some((chartKey) => rankValue(track.positions?.[chartKey]?.rank) !== null &&
          !selectedSnapshot.payload.unavailableCharts?.includes(HISTORY_CHARTS.find((chart) => chart.key === chartKey)!.label)),
      )
    : [];
  const oldest = entries.reduce<string | null>(
    (value, entry) => value === null || entry.capturedAt < value ? entry.capturedAt : value,
    null,
  );
  const newest = entries.reduce<string | null>(
    (value, entry) => value === null || entry.capturedAt > value ? entry.capturedAt : value,
    null,
  );

  return {
    rows,
    total,
    page: options.page,
    pageSize: options.pageSize,
    pageCount: Math.ceil(total / options.pageSize),
    trackCount: uniqueTracks.size,
    oldest,
    newest,
    market: { code: "KR", label: "South Korea · Melon" },
    playlistTracks,
    trackSeries,
    snapshot: selectedSnapshot
      ? {
          capturedAt: selectedSnapshot.capturedAt.toISOString(),
          tracks: snapshotTracks,
          unavailableCharts: selectedSnapshot.payload.unavailableCharts ?? [],
        }
      : null,
  };
}
