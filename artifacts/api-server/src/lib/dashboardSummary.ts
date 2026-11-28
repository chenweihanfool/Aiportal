// /api/dashboard 的快取，與使用者登記（作品、相處、標記、退休）之後要做的事。
import { db, happinessIndexHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { createStaleWhileRevalidate } from "./dashboardCache";
import { logger } from "./logger";
import { computeAndPersistDailySnapshot, fetchFreshSummaries, taipeiDateString } from "./summarySources";

export const summaryCache = createStaleWhileRevalidate(fetchFreshSummaries, { freshMs: 60_000, maxStaleMs: 10 * 60_000 });

/** 清掉快取讓首頁當次反映；今天的 23:55 快照已經寫過的話，在背景重寫，免得隔天拿舊值比較 */
export function afterUserChange(): void {
  summaryCache.clear();
  void (async () => {
    const [row] = await db
      .select({ formula: happinessIndexHistoryTable.formula })
      .from(happinessIndexHistoryTable)
      .where(eq(happinessIndexHistoryTable.date, taipeiDateString(new Date())))
      .limit(1);
    if (row?.formula) await computeAndPersistDailySnapshot();
  })().catch((err: unknown) => logger.warn({ err }, "rewrite of today's happiness snapshot failed"));
}
