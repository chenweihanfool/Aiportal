// /api/dashboard 的快取，與使用者登記（作品、相處、標記、退休）之後要做的事。
import { db, happinessIndexHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { createStaleWhileRevalidate } from "./dashboardCache";
import { logger } from "./logger";
import { computeAndPersistDailySnapshot, fetchFreshSummaries, taipeiDateString } from "./summarySources";

export const summaryCache = createStaleWhileRevalidate(fetchFreshSummaries, { freshMs: 60_000, maxStaleMs: 10 * 60_000 });

/** 重抓一次要 2 秒，久沒人看時第一個打開的人就得等；定時先備好，讓快取永遠在「先回舊的、背景更新」的範圍內 */
export function startDashboardWarmJob(everyMs = 5 * 60_000): void {
  const warm = () => void summaryCache.get().catch((err: unknown) => logger.warn({ err }, "dashboard warm-up failed"));
  warm();
  setInterval(warm, everyMs).unref();
}

/** 清掉快取讓首頁當次反映；今天的 23:55 快照已經寫過的話，在背景重寫，免得隔天拿舊值比較 */
let rewriting: Promise<void> = Promise.resolve();
export function afterUserChange(): void {
  summaryCache.clear();
  // 排隊依序重寫：連續登記時後面的一定最後寫，不會被較早開始的舊結果蓋掉
  rewriting = rewriting.then(async () => {
    const [row] = await db
      .select({ formula: happinessIndexHistoryTable.formula, dims: happinessIndexHistoryTable.availableComponents })
      .from(happinessIndexHistoryTable)
      .where(eq(happinessIndexHistoryTable.date, taipeiDateString(new Date())))
      .limit(1);
    if (row?.formula) await computeAndPersistDailySnapshot(row.dims);
  }).catch((err: unknown) => logger.warn({ err }, "rewrite of today's happiness snapshot failed"));
}
