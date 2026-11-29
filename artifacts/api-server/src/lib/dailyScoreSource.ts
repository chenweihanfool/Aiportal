import { db, feedSnapshotTable, hermesIdeasSnapshotTable, hermesPlacesSnapshotTable, hermesTimelineEntryTable, hermesTripsSnapshotTable } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { BASELINE_DAYS, baselineOf, dayCounter, dayScoreOf, tasksByDateOf, type DayLink } from "./dailyScore";
import { lifeDaysOf, type LifeDay } from "./dailyLife";
import { parseReportScore } from "./reportScore";
import { loadMindData } from "./mindCombinedSource";
import { loadPlayData } from "./playSource";
import { computeRelation, coreDaysOf } from "./relationScore";
import { loadPreviousCore, loadRelationData } from "./relationSource";

const shiftDate = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** 逐日的生活項目（見 dailyLife.ts）。workoutDays 來自已抓回的 FitnessForge 摘要，不在這裡再打一次 */
export async function loadLifeDays(today: string, workoutDays: unknown): Promise<Map<string, LifeDay>> {
  // 作品、心得、核心圈讀不到就當沒有（前後天一樣缺），不讓整份活動紀錄失敗
  const [[companionRow], [placesRow], [tripsRow], works, insights, coreDays] = await Promise.all([
    db.select({ payload: feedSnapshotTable.payload }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "companion")).limit(1),
    db.select({ places: hermesPlacesSnapshotTable.places }).from(hermesPlacesSnapshotTable).where(eq(hermesPlacesSnapshotTable.id, "latest")).limit(1),
    db.select({ trips: hermesTripsSnapshotTable.trips }).from(hermesTripsSnapshotTable).where(eq(hermesTripsSnapshotTable.id, "latest")).limit(1),
    loadPlayData().then((p) => p.sources.works ?? []).catch(() => []),
    loadMindData().then((m) => m.insights ?? []).catch(() => []),
    Promise.all([loadRelationData(), loadPreviousCore(today)])
      .then(([data, previousCore]) => coreDaysOf(data, computeRelation({ ...data, previousCore }, today).core, today))
      .catch(() => []),
  ]);
  return lifeDaysOf({ companion: companionRow?.payload ?? null, places: placesRow?.places ?? [], trips: tripsRow?.trips ?? [], workoutDays, works, insights, coreDays }, today);
}

// 今天的每日評分（v4 起不再修正幸福指數，adjust 一律 0）。基準線由想法庫、完成任務、日報現算，不依賴已存的列，上線第一天就有近 28 天可比。
// 想法庫或完成任務讀不到＝null（不修正），不把讀不到當成「今天什麼都沒做」。
export async function loadDayLink(today: string, workoutDays: unknown = null): Promise<DayLink | null> {
  const dates = Array.from({ length: BASELINE_DAYS + 1 }, (_, i) => shiftDate(today, -i));
  const [[ideasRow], [tasksRow], reportRows, life] = await Promise.all([
    db.select({ ideas: hermesIdeasSnapshotTable.ideas }).from(hermesIdeasSnapshotTable).where(eq(hermesIdeasSnapshotTable.id, "latest")).limit(1),
    db.select({ payload: feedSnapshotTable.payload }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "tasks-done")).limit(1),
    db
      .select({ date: hermesTimelineEntryTable.periodKey, bodyMd: hermesTimelineEntryTable.bodyMd })
      .from(hermesTimelineEntryTable)
      .where(and(eq(hermesTimelineEntryTable.level, "day"), inArray(hermesTimelineEntryTable.periodKey, dates))),
    loadLifeDays(today, workoutDays),
  ]);
  const tasks = tasksByDateOf(tasksRow?.payload);
  if (!ideasRow || !tasks) return null;

  const reports = new Map<string, number>();
  for (const r of reportRows) {
    const s = parseReportScore(r.bodyMd);
    if (s) reports.set(r.date, s.total);
  }
  const count = dayCounter(ideasRow.ideas, tasks, life);
  const scoreOf = (d: string) => dayScoreOf(count(d), reports.get(d) ?? null);
  const score = scoreOf(today);
  const baseline = dates.slice(1).map((d) => scoreOf(d).total);
  return { ...score, baseline: baselineOf(baseline), adjust: 0 };
}
