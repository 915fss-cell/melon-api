import {
  bigint,
  date,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { LiveFilterData } from "../services/playlist.js";

export const genieDailyChartRanks = pgTable(
  "genie_daily_chart_ranks",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    chartDate: date("chart_date", { mode: "string" }).notNull(),
    rank: smallint("rank").notNull(),
    sourceImage: text("source_image").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("genie_daily_chart_ranks_chart_date_unique").on(table.chartDate)],
);

export const trackDailyChartRanks = pgTable(
  "track_daily_chart_ranks",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    songId: text("song_id").notNull(),
    chartDate: date("chart_date", { mode: "string" }).notNull(),
    rank: smallint("rank").notNull(),
    sourceImage: text("source_image").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("track_daily_chart_ranks_song_date_unique").on(table.songId, table.chartDate)],
);

export const genieHot100HourlyRanks = pgTable(
  "genie_hot100_hourly_ranks",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    periodDays: smallint("period_days").notNull(),
    songId: text("song_id"),
    chartDate: date("chart_date", { mode: "string" }).notNull(),
    chartHour: smallint("chart_hour").notNull(),
    rank: smallint("rank").notNull(),
    sourceImage: text("source_image").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const liveFilterSnapshots = pgTable(
  "live_filter_snapshots",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    playlistId: text("playlist_id").notNull(),
    officialTimeSignature: text("snapshot_hash").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    payload: jsonb("payload").$type<LiveFilterData>().notNull(),
  },
  (table) => [
    uniqueIndex("live_filter_snapshots_playlist_hash_unique").on(
      table.playlistId,
      table.officialTimeSignature,
    ),
    index("live_filter_snapshots_playlist_captured_at_idx").on(
      table.playlistId,
      table.capturedAt,
    ),
  ],
);
