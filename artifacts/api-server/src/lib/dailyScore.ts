// 每日評分（後端版）。純函式，資料庫讀取在 dailyScoreSource.ts。
// 2026-11-29 起畫面上叫「今日活動量」（規格 §E1）：好作品 4★ 2 點、5★ 3 點；心得 1、修正／推翻 2，一天最多 4；
// 和核心圈好好相處 2（一天最多 2，取代「見人 2」）、久違重聯 2（一天最多 2）。
// 2026-11-29（幸福指數 v4）起日分修正退場：每日評分只當「當天活動紀錄」（時間軸、日報），不再加減幸福指數；
// 當天的事改由玩樂、關係、心智的事件池直接推高幸福值（見 happinessIndex.ts）。以下是 2026-10-30 版的原始說明：
// 使用者 2026-10-30：「每日分數應該跟當日幸福度掛勾 目前似乎沒有關聯 幫我設計」。
// 幸福指數是存量（窗口長，當天做什麼幾乎動不了它），每日評分是當天流量；兩者分開算，再用一項修正連起來：
//   修正＝(今日分 − 自己近 28 天平均) × 0.15，上下限 ±6
// 平常的一天等於 0，比平常好就加、比平常差就減。23:55 快照前一天還沒過完，只加不扣（早上分數一定低）。
//
// 評分公式與前端 gis-portal/src/dailyScore.ts 相同（時間軸要逐日現算，兩邊各一份）；
// 常數一致由 gis-portal 的 dailyScore.test.ts 讀這支檔比對。生活面向（見人、新店、旅行、運動）的逐日資料見 dailyLife.ts。
// 使用者 2026-11-14 選定：見人計數改算人數但點數不變（一天最多 2 點）；運動改每項 1 點、上限 4（2 項＝2 點，與舊制同）。
import type { HermesIdea } from "@workspace/db";
import type { LifeDay } from "./dailyLife";

export const ACHIEVEMENT_WEIGHT = 0.8;
export const AI_WEIGHT = 0.2;
export const IDEA_DONE_POINTS = 2;
export const SOCIAL_POINTS = 2;
export const NEW_PLACE_POINTS = 1;
export const TRIP_DAY_POINTS = 2;
export const WORKOUT_POINTS = 1;
/** 運動一天最多算幾點（使用者 2026-11-14 選 4） */
export const WORKOUT_CAP = 4;
export const HALF_POINTS = 3;
export const WORK4_POINTS = 2;
export const WORK5_POINTS = 3;
export const INSIGHT_DEEP_POINTS = 2;
/** 心得一天最多算幾點 */
export const INSIGHT_CAP = 4;
export const RECONNECT_POINTS = 2;
/** 基準線往回看幾天、至少要幾天才有基準 */
export const BASELINE_DAYS = 28;
export const MIN_BASELINE_DAYS = 7;

/** social＝好好相處的核心圈人數、reconnect＝久違重聯人數、work4／work5＝4★／5★ 作品數、insight／insightDeep＝新增強化／修正推翻的心得數；workout＝運動項目數（2026-11-14 起；先前一天都只算 1）；tripDay 一天最多 1；newPlaces 每間算一次 */
export interface DayCounts { tasks: number; ideasNew: number; ideasDone: number; social: number; newPlaces: number; tripDay: number; workout: number; reconnect: number; work4: number; work5: number; insight: number; insightDeep: number }

export interface DayScore {
  total: number;
  achievement: number;
  points: number;
  counts: DayCounts;
  /** 日報 📊 分數；那天沒有＝null，總分只用成果分 */
  ai: number | null;
}

export function dayScoreOf(counts: DayCounts, ai: number | null): DayScore {
  const points = counts.tasks + counts.ideasNew + IDEA_DONE_POINTS * counts.ideasDone
    + SOCIAL_POINTS * Math.min(1, counts.social) + NEW_PLACE_POINTS * counts.newPlaces + TRIP_DAY_POINTS * counts.tripDay + WORKOUT_POINTS * Math.min(WORKOUT_CAP, counts.workout)
    + RECONNECT_POINTS * Math.min(1, counts.reconnect) + WORK4_POINTS * counts.work4 + WORK5_POINTS * counts.work5
    + Math.min(INSIGHT_CAP, counts.insight + INSIGHT_DEEP_POINTS * counts.insightDeep);
  const achievement = Math.round(100 * (1 - 0.5 ** (Math.max(0, points) / HALF_POINTS)));
  const total = ai === null ? achievement : ACHIEVEMENT_WEIGHT * achievement + AI_WEIGHT * ai;
  return { total: Math.round(total), achievement, points, counts, ai };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 計數規則與前端 milestones.dailyIndex 相同：bornAt 那天算新想法，history 第一次 done 那天算實行（回補想法的 done 是補登日，不算） */
export function dayCounter(ideas: HermesIdea[], tasksByDate: Map<string, number>, life: ReadonlyMap<string, LifeDay> = new Map()): (date: string) => DayCounts {
  const born = new Map<string, number>();
  const done = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const it of ideas) {
    const b = String(it.bornAt ?? "").slice(0, 10);
    if (DATE.test(b)) bump(born, b);
    const first = it.backfill ? undefined : (it.history ?? []).filter((h) => h.status === "done").map((h) => String(h.at ?? "").slice(0, 10)).filter((d) => DATE.test(d)).sort()[0];
    if (first) bump(done, first);
  }
  return (date) => {
    const l = life.get(date);
    return {
      tasks: tasksByDate.get(date) ?? 0, ideasNew: born.get(date) ?? 0, ideasDone: done.get(date) ?? 0,
      social: l?.coreNames.length ?? 0, newPlaces: l?.newPlaces.length ?? 0, tripDay: l?.trip ? 1 : 0, workout: l?.workouts.length ?? 0,
      reconnect: l?.reconnected.length ?? 0,
      work4: l?.works.filter((w) => w.stars === 4).length ?? 0, work5: l?.works.filter((w) => w.stars >= 5).length ?? 0,
      insight: l?.insights.filter((x) => x.relation === "new" || x.relation === "reinforce").length ?? 0,
      insightDeep: l?.insights.filter((x) => x.relation === "refine" || x.relation === "overturn").length ?? 0,
    };
  };
}

/** feed tasks-done 的 payload → 日期對完成數；格式不對回 null（當成讀不到，不是 0） */
export function tasksByDateOf(payload: unknown): Map<string, number> | null {
  const days = (payload as { days?: unknown } | null)?.days;
  if (!Array.isArray(days)) return null;
  const out = new Map<string, number>();
  for (const d of days as Array<{ date?: unknown; count?: unknown }>) {
    if (typeof d?.date === "string" && typeof d.count === "number") out.set(d.date, d.count);
  }
  return out;
}

export interface DayLink extends DayScore {
  /** 近 28 天平均；基準天數不足＝null */
  baseline: number | null;
  /** 舊版的幸福指數日分修正；v4 起一律 0（欄位保留給舊前端與舊歷史列） */
  adjust: number;
}

/** 近 28 天平均（和自己平常比，前端顯示用）；不足 7 天＝null */
export function baselineOf(baseline: readonly number[]): number | null {
  if (baseline.length < MIN_BASELINE_DAYS) return null;
  return Math.round((baseline.reduce((s, v) => s + v, 0) / baseline.length) * 10) / 10;
}
