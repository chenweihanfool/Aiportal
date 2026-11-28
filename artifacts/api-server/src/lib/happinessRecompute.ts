// 歷史重算（幸福指數 v4，規格 §A5）：舊公式的列用 v4 重算，寫進 v4_score／v4_dims，原分數不動。可重複執行。
//   財務、身體、從容：公式沒變，用那天存下的面向分；玩樂、心智、關係：用現在的資料往回算到那一天（只看那天以前的紀錄）。
//   從 RECOMPUTE_SINCE 起算（想法庫起點），更早缺想法資料不硬補。期待加分不重算（不知道當時有沒有排行程）。
//   核心圈逐日往下傳（遲滯）；退休模式不影響過去。
import { db, happinessIndexHistoryTable } from "@workspace/db";
import { asc, eq, gte } from "drizzle-orm";
import { computeHappinessComponents } from "./happinessIndex";
import { computePlay } from "./playScore";
import { computeRelation, type CoreState } from "./relationScore";
import { loadPlayData } from "./playSource";
import { loadRelationData } from "./relationSource";
import { loadMindData, mindAt } from "./mindCombinedSource";

export const RECOMPUTE_SINCE = "2026-10-09";

export async function recomputeHistory(): Promise<{ recomputed: number; skipped: number; from: string | null; to: string | null }> {
  const [rows, play, relation, mind] = await Promise.all([
    db.select().from(happinessIndexHistoryTable).where(gte(happinessIndexHistoryTable.date, RECOMPUTE_SINCE)).orderBy(asc(happinessIndexHistoryTable.date)),
    loadPlayData(),
    loadRelationData(),
    loadMindData(),
  ]);
  const trips = play.sources.trips;
  let previousCore: { date: string; core: CoreState[] } | null = null;
  let recomputed = 0;
  const done: string[] = [];
  for (const row of rows) {
    if (row.formula) continue;
    const date = String(row.date);
    const travel = computePlay({ ...play.sources, trips: trips ? trips.filter((t) => t.start <= date) : null, wishes: [] }, date).score;
    const rel = computeRelation({ ...relation, previousCore, retired: false }, date);
    previousCore = { date, core: rel.core.map((m) => ({ name: m.name, outDays: m.outDays })) };
    const m = mindAt(mind, date).score;
    const calm = row.calmRaw;
    const result = computeHappinessComponents({
      lifeFreedomScore: row.lifeFreedomRaw, fitnessHabitScore: row.fitnessHabitRaw, busynessScore: calm === null ? null : 100 - calm,
      mindScore: m, travelScore: travel, socialScore: rel.score,
    });
    if (result.finalScore === null) continue;
    const v4Dims = { lifeFreedom: row.lifeFreedomRaw, fitness: row.fitnessHabitRaw, calm, mind: m, travel, social: rel.score };
    await db.update(happinessIndexHistoryTable).set({ v4Score: result.finalScore, v4Dims, relationCore: previousCore.core }).where(eq(happinessIndexHistoryTable.date, row.date));
    recomputed++;
    done.push(date);
  }
  return { recomputed, skipped: rows.length - recomputed, from: done[0] ?? null, to: done[done.length - 1] ?? null };
}
