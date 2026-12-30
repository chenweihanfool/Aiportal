// 歷史重算（幸福指數 v4，規格 §A5）：舊公式的列用 v4 重算，寫進 v4_score／v4_dims，原分數不動。可重複執行。
//   財務、身體、從容：公式沒變，用那天存下的面向分；玩樂、心智、關係：用現在的資料往回算到那一天（只看那天以前的紀錄）。
//   從 RECOMPUTE_SINCE 起算（想法庫起點），更早缺想法資料不硬補。期待加分不重算（不知道當時有沒有排行程）。
//   2026-12-30 起也重算 v4 但心智還是舊算法的列：只換心智，其他面向用那天存下的分數。
//   同日起放假也算玩樂：v4 的列把「有算放假」與「沒算放假」的差額加到那天存下的玩樂分（當天的期待加分因此保留）。個人請假也一樣；7.7.2 的列已經算過週末與國定假日，只補請假的差額。7.8.1 起放假日退三分之一：7.7.2、7.7.3 的列扣回當時「放假不退」算出來的分數，再換成現在的。已經是現在這版的列不動。
//   核心圈逐日往下傳（遲滯）；退休模式不影響過去。
import { db, happinessIndexHistoryTable } from "@workspace/db";
import { asc, eq, gte } from "drizzle-orm";
import { clamp, computeHappinessComponents, getHappinessConfigVersion, HAPPINESS_CONFIG, SCORING_MODE_BEFORE_FADE, SCORING_MODE_BEFORE_LEAVE, SCORING_MODE_BEFORE_REST } from "./happinessIndex";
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
  // 讀不到就不要動歷史，免得把整段心智重算成空的
  if (!mind.ideas || !mind.tasks) throw new Error("想法庫或完成任務沒有資料，不重算");
  if (!play.sources.leave) throw new Error("pf-cwh 還沒提供請假日期，不重算");
  const current = new Set([getHappinessConfigVersion(HAPPINESS_CONFIG, false), getHappinessConfigVersion(HAPPINESS_CONFIG, true)]);
  const versionsOf = (scoringMode: string) => [false, true].map((retired) => getHappinessConfigVersion({ ...HAPPINESS_CONFIG, scoringMode }, retired));
  const leaveCounted = new Set(versionsOf(SCORING_MODE_BEFORE_FADE));
  const restCounted = new Set([...leaveCounted, ...versionsOf(SCORING_MODE_BEFORE_LEAVE)]);
  const mindKept = new Set([...restCounted, ...versionsOf(SCORING_MODE_BEFORE_REST)]);
  const trips = play.sources.trips;
  // 那天還不知道的期待（行程、想玩的作品）不算
  const playAt = (date: string, opts: { rest: boolean; leave: boolean; restFade?: number }) => computePlay({ ...play.sources, trips: trips ? trips.filter((t) => t.start <= date) : null, wishes: [], leave: opts.leave ? play.sources.leave : null }, date, { rest: opts.rest, restFade: opts.restFade }).score;
  const NOW = { rest: true, leave: true };
  let previousCore: { date: string; core: CoreState[] } | null = null;
  let recomputed = 0;
  const done: string[] = [];
  for (const row of rows) {
    if (current.has(row.configVersion)) continue;
    const date = String(row.date);
    if (row.formula) {
      const m = mindKept.has(row.configVersion) ? row.mindRaw : mindAt(mind, date).score;
      const now = playAt(date, NOW), then = playAt(date, { rest: restCounted.has(row.configVersion), leave: leaveCounted.has(row.configVersion), restFade: 0 });
      const travel = row.travelRaw === null || now === null || then === null ? row.travelRaw : clamp(row.travelRaw + now - then, 0, 100);
      const r = computeHappinessComponents({
        lifeFreedomScore: row.lifeFreedomRaw, fitnessHabitScore: row.fitnessHabitRaw, busynessScore: row.calmRaw === null ? null : 100 - row.calmRaw,
        mindScore: m, travelScore: travel, socialScore: row.socialRaw,
      });
      if (r.finalScore === null) continue;
      const v4Dims = { lifeFreedom: row.lifeFreedomRaw, fitness: row.fitnessHabitRaw, calm: row.calmRaw, mind: m, travel, social: row.socialRaw };
      await db.update(happinessIndexHistoryTable).set({ v4Score: r.finalScore, v4Dims }).where(eq(happinessIndexHistoryTable.date, row.date));
      recomputed++;
      done.push(date);
      continue;
    }
    const travel = playAt(date, NOW);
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
