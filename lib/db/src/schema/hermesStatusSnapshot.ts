import { pgTable, text, real, jsonb, timestamp } from "drizzle-orm/pg-core";

// Single-row "latest known state" table — a new snapshot POSTed by the
// host-side collector script (services/hermes-status/collect.ps1) always
// upserts the same `id: 'latest'` row rather than accumulating history, so
// reads never need to scan/sort. Unlike mind_index_history / happiness /
// busyness_index_history (one row per day), this data changes every few
// minutes and nobody needs to look back at yesterday's CPU load.
export interface PusherHealth {
  feed: string;
  path: string | null;
  lastOk: string | null;
  lastFail: string | null;
  lastError: string | null;
  ageMin: number | null;
  expectedEveryMin: number | null;
  /** 資料自己多久沒更新才算舊（分）；null＝有變動才送、不判斷；舊版 pusher 沒帶這欄＝undefined（前端用內建預設） */
  dataEveryMin?: number | null;
  bytes: number | null;
  okCount: number;
  failCount: number;
  level: "ok" | "warn" | "crit";
  // 以下 7.1.0 起，舊版 pusher 沒帶＝undefined
  /** 內容最後一次真的不同 */
  lastChange?: string | null;
  /** 最後一次真的送出整份（沒變就只確認、不送） */
  lastSent?: string | null;
  /** 主要清單的筆數 */
  items?: number | null;
  /** 為什麼要看一下（level 不是 ok 時） */
  reason?: string | null;
  /** 顯示用中文名（GET /api/hermes-status 依後端登記表補上，不存資料庫） */
  label?: string;
  /** 所屬頁面分組（GET /api/hermes-status 依後端登記表補上，不存資料庫） */
  page?: string;
}

export const hermesStatusSnapshotTable = pgTable("hermes_status_snapshot", {
  id: text("id").primaryKey().default("latest"),
  cpuPercent: real("cpu_percent"),
  memPercent: real("mem_percent"),
  disks: jsonb("disks").$type<Array<{ drive: string; percentUsed: number; freeGb: number; totalGb: number }>>(),
  containers: jsonb("containers").$type<Array<{ name: string; project: string | null; status: string; health: string | null }>>(),
  // 磁碟佔用分項（2026-10-01）：[{label, bytes}]，由 status pusher 量測 vault／Postgres／docker／logs 等大戶；
  // 沒有就是 null（舊 pusher 不送），讀端照常顯示總量
  storage: jsonb("storage").$type<Array<{ label: string; bytes: number; note?: string }>>(),
  // 入口網推送健康（2026-10-09）：kb-pipeline 的 kbcore/portal_push 記錄每種資料最後一次推送成功／失敗，
  // 由 status pusher 一起帶上來；舊 pusher 不送就是 null，戰情室不顯示這區。
  pushers: jsonb("pushers").$type<PusherHealth[]>(),
  scheduledTasks: jsonb("scheduled_tasks").$type<Array<{ name: string; lastRunTime: string | null; lastTaskResult: number | null; schedule?: string | null }>>(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

export type HermesStatusSnapshotRow = typeof hermesStatusSnapshotTable.$inferSelect;
