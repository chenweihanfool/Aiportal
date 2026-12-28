import { Router, type Request, type Response } from "express";
import { db, happinessIndexHistoryTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { loadLifeDays } from "../lib/dailyScoreSource";
import { taipeiToday } from "../lib/hermesTrips";
import { SUMMARY_SOURCES } from "../lib/summarySources";
import { isAuthorized } from "../lib/adminSession";
import { computeDimensionSeries } from "../lib/happinessDimensionHistory";
import { summaryCache } from "../lib/dashboardSummary";
import { recomputeHistory } from "../lib/happinessRecompute";
import { logger } from "../lib/logger";

const router = Router();

// 先回快取：60 秒內直接回；超過 60 秒但不到 10 分鐘先回舊的、背景更新；更舊才等重抓。
// 各面向的資料年齡看每筆的 fetchedAt；回應另附 cache.ageSec／stale 表示這份清單本身多久前抓的。
// （快取在 lib/dashboardSummary.ts）

// Serves the subsystem summaries fetched DIRECTLY from their origin APIs on
// every page load. Previously read from a 20-minute DB cache; now real-time
// so the portal shows current data (with the caveat that Vikunja's busyness
// index is still yesterday's since it only computes once per day).
//
// Private subsystems' data is redacted unless the caller unlocks with the
// same admin password used for the private link zone.
router.get("/dashboard", async (req: Request, res: Response) => {
  const unlocked = isAuthorized(req.headers["x-admin-password"]);

  try {
    const { value: freshMap, ageSec, stale } = await summaryCache.get();

    // Iterate the map itself, not SUMMARY_SOURCES — "hhi" is computed from
    // the other three's results rather than being one of the fetched
    // sources, so it's only present in freshMap, never in SUMMARY_SOURCES.
    const summaries = Array.from(freshMap.values()).map((row) => ({
      subsystemId: row.subsystemId,
      name: row.name,
      isPrivate: row.isPrivate,
      status: row.status,
      errorMessage: row.errorMessage,
      fetchedAt: row.fetchedAt,
      data: row.isPrivate && !unlocked ? null : row.data,
    }));

    // Explicit signal for "was the caller's password actually accepted",
    // separate from any individual private source's data being null — a
    // private source's own fetch can fail (wrong/missing token, origin
    // down, ...) for a correctly-unlocked caller too, and `data === null`
    // looks identical in both cases. The frontend used to *infer* a
    // rejected password from "some private summary has data === null",
    // which was wrong the moment any private source could fail on its own
    // (first hit by the travel/AdventureLog source) — it would silently
    // clear a perfectly valid stored password and re-lock the UI.
    res.json({ summaries, unlocked, cache: { ageSec, stale } });
  } catch (err) {
    // If the real-time fetch itself crashes (e.g. DB unreachable), fall back
    // to the old cached rows so the page isn't completely blank.
    const { db, subsystemSummariesTable } = await import("@workspace/db");
    const rows = await db.select().from(subsystemSummariesTable);
    const bySubsystem = new Map<string, any>(rows.map((row: any) => [row.subsystemId, row]));

    const summaries = SUMMARY_SOURCES.map((source: { id: string; name: string; isPrivate: boolean }) => {
      const row = bySubsystem.get(source.id);
      if (!row) {
        return {
          subsystemId: source.id,
          name: source.name,
          isPrivate: source.isPrivate,
          status: "pending" as const,
          errorMessage: null,
          fetchedAt: null,
          data: null,
        };
      }
      return {
        subsystemId: row.subsystemId,
        name: row.name,
        isPrivate: row.isPrivate,
        status: row.status,
        errorMessage: row.errorMessage,
        fetchedAt: row.fetchedAt,
        data: row.isPrivate && !unlocked ? null : row.data,
      };
    });

    res.json({ summaries, unlocked });
  }
});

// 每日評分的生活項目（見 lib/dailyLife.ts）：時間軸與日報用它逐日算分，與日分修正同一份資料。
router.get("/daily-life", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }
  const { value: freshMap } = await summaryCache.get();
  const life = await loadLifeDays(taipeiToday(new Date()), freshMap.get("fitnessforge")?.data?.workoutDays);
  return res.json({ days: [...life.values()] });
});

// Daily HHI history for the trend-line chart on the happiness card — a
// separate endpoint from /dashboard because this data only changes once a
// day and there's no reason to re-send a growing history array on every
// page-load poll. Same private-zone password gate as /dashboard.
router.get("/happiness/history", async (req: Request, res: Response) => {
  const unlocked = isAuthorized(req.headers["x-admin-password"]);
  if (!unlocked) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }

  const daysParam = Number(req.query["days"]);
  const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(daysParam, 4000) : 30;

  // weakestComponent included so the frontend can derive "本月最常見短板"
  // and similar stats without a new endpoint — it's already computed and
  // stored here daily, just never surfaced past the single day it's for.
  //
  // components（2026-10-15）：每面向當天的分數，給首頁六張面向小卡畫迷你線；
  // 規則與 /api/dashboard 共用 lib/happinessDimensionHistory.ts。
  const rows = await db
    .select({
      date: happinessIndexHistoryTable.date,
      finalScore: happinessIndexHistoryTable.finalScore,
      displayedScore: happinessIndexHistoryTable.displayedScore,
      weakestComponent: happinessIndexHistoryTable.weakestComponent,
      lifeFreedomRaw: happinessIndexHistoryTable.lifeFreedomRaw,
      fitnessHabitRaw: happinessIndexHistoryTable.fitnessHabitRaw,
      calmRaw: happinessIndexHistoryTable.calmRaw,
      mindRaw: happinessIndexHistoryTable.mindRaw,
      travelRaw: happinessIndexHistoryTable.travelRaw,
      socialRaw: happinessIndexHistoryTable.socialRaw,
      dayScore: happinessIndexHistoryTable.dayScore,
      dayAdjust: happinessIndexHistoryTable.dayAdjust,
      formula: happinessIndexHistoryTable.formula,
      v4Score: happinessIndexHistoryTable.v4Score,
      v4Dims: happinessIndexHistoryTable.v4Dims,
    })
    .from(happinessIndexHistoryTable)
    .orderBy(desc(happinessIndexHistoryTable.date))
    .limit(days);

  // Chronological order (oldest first) — easier for the frontend chart to
  // plot left-to-right without re-sorting.
  const asc = rows.reverse();
  const series = computeDimensionSeries(asc, days);
  const history = asc.map((r, i) => ({
    date: r.date,
    // 舊公式的列有重算值就用重算的；formula：v4＝當天就是新公式、v4-recomputed＝事後重算、legacy＝舊公式（不同一把尺）
    finalScore: r.formula === null && r.v4Score !== null ? r.v4Score : r.finalScore,
    displayedScore: r.formula === null && r.v4Score !== null ? r.v4Score : r.displayedScore,
    legacyScore: r.formula === null ? r.displayedScore : null,
    formula: r.formula ?? (r.v4Score !== null ? "v4-recomputed" : "legacy"),
    weakestComponent: r.weakestComponent,
    components: series[i]!.components,
    dayScore: r.dayScore,
    dayAdjust: r.dayAdjust,
  }));
  return res.json({ history });
});

// 歷史重算（規格 §A5）：舊公式的列用 v4 重算、另存欄位，不覆寫原分數；可重複執行。
router.post("/admin/happiness/recompute", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  try {
    const result = await recomputeHistory();
    summaryCache.clear();
    return res.json(result);
  } catch (err) {
    logger.error({ err }, "happiness recompute failed");
    return res.status(500).json({ message: "重算失敗" });
  }
});

export default router;
