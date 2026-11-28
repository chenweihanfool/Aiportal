import { db, pool, busynessIndexHistoryTable, happinessIndexHistoryTable } from "@workspace/db";
import { TASK_ACTIONS_SQL, parseTaskActionsRow } from "./taskActions";
import { loadCombinedMind } from "./mindCombinedSource";
import type { CombinedMind } from "./mindCombined";
import { DIMENSION_KEYS, rawsOfRow, scoresOfRaws, type DimensionKey, type DimensionRaws, type DimensionScores } from "./happinessDimensionHistory";
import { todayItemsOf, type DimensionToday, type TodayItem } from "./todayItems";
import { loadRetired } from "./portalSettings";
import type { PlayResult } from "./playScore";
import type { HappinessIndexHistoryRow } from "@workspace/db";
import { loadDayLink } from "./dailyScoreSource";
import type { DayLink } from "./dailyScore";
import { desc, eq, lt } from "drizzle-orm";
import {
  HAPPINESS_CONFIG,
  clamp,
  computeDisplayedScore,
  computeHappinessComponents,
  getHappinessConfigVersion,
  type HappinessInputs,
  type HappinessResult,
} from "./happinessIndex";
import { fetchMindIndex } from "./mindIndex";
import { fetchPlayIndex } from "./playSource";
import { fetchRelationIndex } from "./relationSource";
import type { RelationResult } from "./relationScore";

export interface SummarySource {
  id: string;
  name: string;
  isPrivate: boolean;
  // Returns the JSON payload to cache as-is.
  fetch: () => Promise<unknown>;
}

async function fetchJson(url: string, timeoutMs = 8000, summaryKey?: string): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    // pf-cwh / FitnessForge 設了 SUMMARY_API_KEY 之後要帶這個標頭；沒設金鑰就不送。
    headers: summaryKey ? { "x-summary-key": summaryKey } : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Vikunja's busyness score is no longer computed here — it's now the
// production output of the standalone Python service
// (services/busyness-index/), which writes to busyness_index_history on its
// own daily cron. This just reads the latest row.
//
// 2026-09-21：這是六個 HHI 維度裡唯一沒有 staleness 保護的——mind/social
// 兩個同樣「讀最近一筆」的維度都有 36 小時過期旗標（見 lib/mindIndex.ts
// 的 STALE_THRESHOLD_MS），這裡先前沒有：compute_daily.py 的每日排程如果
// 哪天默默停了，面板會一直顯示舊分數、不會有任何警告。補上同一套判定，
// 36 小時對得上「每天一次」的排程週期（同 mind index 的理由：斷流超過一
// 天半才算 stale，不是排程稍微晚跑就誤判）。
const STALE_THRESHOLD_MS = 36 * 60 * 60 * 1000;

async function fetchVikunjaBusynessFromHistory(): Promise<unknown> {
  const [row] = await db
    .select()
    .from(busynessIndexHistoryTable)
    .orderBy(desc(busynessIndexHistoryTable.date))
    .limit(1);
  if (!row) {
    throw new Error(
      "busyness_index_history has no rows yet — has services/busyness-index/compute_daily.py run at least once?"
    );
  }
  // 可行動數字（P2-6）：欄位由 kb-pipeline 新增，還沒建或查詢失敗就當沒有，不影響其餘欄位
  let taskActions = null;
  try {
    const r = await pool.query(TASK_ACTIONS_SQL, [row.date]);
    taskActions = parseTaskActionsRow(r.rows[0]);
  } catch {
    taskActions = null;
  }
  return {
    taskActions,
    busyIndex: row.score,
    overdueScore: row.overdueScore,
    loadScore: row.loadScore,
    stagnationScore: row.stagnationScore,
    completionScore: row.completionScore,
    nullComponents: row.nullComponents,
    approximatedCount: row.approximatedCount,
    configVersion: row.configVersion,
    computedAt: row.computedAt,
    stale: Date.now() - row.computedAt.getTime() > STALE_THRESHOLD_MS,
  };
}

export function taipeiDateString(date: Date): string {
  // en-CA formats as YYYY-MM-DD, which is both what Postgres DATE columns
  // expect and directly sortable/comparable as a string.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Add one entry per subsystem as it comes online. summaryFetchJob polls
// every source on the same schedule and caches the result in
// subsystem_summaries as a fallback for when the real-time dashboard fetch
// (fetchFreshSummaries, below) can't reach the DB at all. "hhi" is computed
// separately in fetchFreshSummaries from the other three's live results, so
// it's not listed here.
export const SUMMARY_SOURCES: SummarySource[] = [
  {
    id: "pf-cwh",
    name: "人生進度管理系統",
    isPrivate: true,
    fetch: () =>
      fetchJson(
        process.env["PF_CWH_SUMMARY_URL"] ?? "https://cwh2023.synology.me/pf/api/public/summary",
        undefined,
        process.env["PF_CWH_SUMMARY_KEY"],
      ),
  },
  {
    id: "fitnessforge",
    name: "運動 APP 系統",
    isPrivate: true,
    fetch: () =>
      fetchJson(
        process.env["FITNESSFORGE_SUMMARY_URL"] ?? "https://cwh2023.synology.me/fitness/api/public/summary",
        undefined,
        process.env["FITNESSFORGE_SUMMARY_KEY"],
      ),
  },
  {
    id: "vikunja",
    name: "任務追蹤系統",
    isPrivate: true,
    fetch: fetchVikunjaBusynessFromHistory,
  },
  {
    id: "mind-index",
    name: "心智指標",
    isPrivate: true,
    fetch: fetchMindIndex,
  },
  {
    id: "travel",
    name: "玩樂",
    isPrivate: true,
    fetch: () => fetchPlayIndex(), // v4：旅行＋新店＋作品的體驗池（見 playScore.ts）；舊旅遊欄位照舊附上
  },
  {
    id: "social-index",
    name: "關係",
    isPrivate: true,
    fetch: () => fetchRelationIndex(), // v4：核心圈照顧率＋好時光（見 relationScore.ts）；舊社交欄位照舊附上
  },
];
// REAL-TIME FETCH — for /api/dashboard on page load (not cached)
// ─────────────────────────────────────────────

export interface DashboardSummary {
  subsystemId: string;
  name: string;
  isPrivate: boolean;
  status: "ok" | "error" | "pending";
  errorMessage: string | null;
  fetchedAt: string | null;
  data: Record<string, unknown> | null;
}

/** Fetches every raw subsystem source (pf-cwh, fitnessforge, vikunja,
 *  mind-index, travel, social-index, ...) concurrently and returns the
 *  results keyed by subsystemId — no "hhi" entry, no DB write. Shared by
 *  both fetchFreshSummaries (display path, below) and
 *  computeAndPersistDailySnapshot (23:55 persist path, further below) so
 *  neither has to duplicate the fetch-and-catch loop or trigger it twice. */
async function fetchRawSummaryResults(): Promise<Map<string, DashboardSummary>> {
  const results = new Map<string, DashboardSummary>();

  const rawSources = SUMMARY_SOURCES.filter((s) => s.id !== "hhi");
  const fetchPromises = rawSources.map(async (source) => {
    try {
      const data = await source.fetch();
      return {
        subsystemId: source.id,
        name: source.name,
        isPrivate: source.isPrivate,
        status: "ok" as const,
        errorMessage: null,
        fetchedAt: new Date().toISOString(),
        data: data as Record<string, unknown>,
      };
    } catch (err) {
      const message = (err as Error).message;
      return {
        subsystemId: source.id,
        name: source.name,
        isPrivate: source.isPrivate,
        status: "error" as const,
        errorMessage: message,
        fetchedAt: new Date().toISOString(),
        data: null,
      };
    }
  });

  const rawResults = await Promise.all(fetchPromises);
  rawResults.forEach((r) => results.set(r.subsystemId, r));
  return results;
}

/** Fetch all subsystem data directly from their origin APIs (or DB history
 *  for sources like Vikunja that are already persisted). Returns a map
 *  keyed by subsystemId so the dashboard route can assemble the response.
 *  On failure, returns the error as the data payload so the UI shows
 *  "暫時無法取得資料" rather than crashing. */
export async function fetchFreshSummaries(): Promise<Map<string, DashboardSummary>> {
  const results = await fetchRawSummaryResults();

  const today = taipeiDateString(new Date());
  // v4 起每日評分只當活動紀錄，不修正幸福指數（見 lib/dailyScore.ts）
  const dayLink = await loadDayLink(today, results.get("fitnessforge")?.data?.workoutDays).catch((): DayLink | null => null);
  const { result, busynessScore, usingStaleData, mindCombined } = await extractHappinessResult(results, today);
  const parts = { travel: (results.get("travel")?.data?.play as PlayResult | undefined)?.today, social: results.get("social-index")?.data?.relationToday as DimensionToday | undefined, mind: mindCombined.today };
  const retired = await retiredOn();
  const hhiData = await buildHappinessDisplayData(result, busynessScore, usingStaleData, mindCombined, dayLink, parts, retired);
  const hhiEntry: DashboardSummary = {
    subsystemId: "hhi",
    name: "翰翰仔幸福指數",
    isPrivate: true,
    status: hhiData.finalScore !== null ? "ok" : "pending",
    errorMessage: hhiData.finalScore !== null ? null : "資料準備中",
    fetchedAt: new Date().toISOString(),
    data: hhiData,
  };
  results.set("hhi", hhiEntry);

  return results;
}

/** Pure(ish) extraction step shared by the display path (fetchFreshSummaries,
 *  above) and the 23:55 daily-persist path (computeAndPersistDailySnapshot,
 *  below) — pulls each dimension's score out of the already-fetched raw
 *  results (2026-10-30 起面向分數就是公式分，見 happinessDimensionHistory.ts),
 *  then runs computeHappinessComponents. No DB write happens here. */
async function extractHappinessResult(
  results: Map<string, DashboardSummary>,
  today: string = taipeiDateString(new Date())
): Promise<{
  result: HappinessResult;
  rawComponents: HappinessInputs;
  busynessScore: number | null;
  usingStaleData: boolean;
  mindCombined: CombinedMind;
}> {
  const pf = results.get("pf-cwh");
  const ff = results.get("fitnessforge");
  const vk = results.get("vikunja");
  const tv = results.get("travel");
  const si = results.get("social-index");

  const lifeFreedomRaw = pf?.status === "ok" ? (pf.data)?.lifeFreedomIndex as number | null : null;
  const fitnessHabitRaw = ff?.status === "ok" ? (ff.data)?.habitIndex as number | null : null;
  const busynessScore = vk?.status === "ok" ? (vk.data)?.busyIndex as number | null : null;
  // 2026-10-10 起心智維度＝合成版：0.8 × 想法分數 ＋ 0.2 × 最新一份日報分數（見 lib/mindCombined.ts）。
  // 取代「近 3 天日記篇數」（dailyEngagementScore）。讀失敗或沒有想法分數＝null，跟其他缺資料的維度一樣走重新正規化。
  const mindCombined = await loadCombinedMind(today).catch((): CombinedMind => ({ score: null, ideas: null, report: null }));
  const mindRaw = mindCombined.score;
  const travelRaw = tv?.status === "ok" ? (tv.data)?.travelScore as number | null : null;
  const socialRaw = si?.status === "ok" ? (si.data)?.socialScore as number | null : null;

  // 社交指標是「檔案讀取成功，但值本身可能是舊的」情境（collect.ps1 停止推送一段時間），
  // 跟其他來源的 fetch 失敗（status === "error"）是不同概念，算進 usingStaleData。
  // （心智 2026-10-10 起改讀合成版，不再來自 mind-index 檔，所以不再有它的 stale 旗標。）
  const socialStale = si?.status === "ok" ? (si.data)?.stale === true : false;
  const usingStaleData = socialStale;

  const calmRaw = busynessScore === null ? null : clamp(100 - busynessScore, 0, 100);

  const normalized = scoresOfRaws({ lifeFreedom: lifeFreedomRaw, fitness: fitnessHabitRaw, calm: calmRaw, mind: mindRaw, social: socialRaw, travel: travelRaw });
  const lifeFreedomScore = normalized.lifeFreedom;
  const fitnessHabitScore = normalized.fitness;
  const calmScore = normalized.calm;
  const mindScore = normalized.mind;
  const travelScore = normalized.travel;
  const socialScore = normalized.social;

  // computeHappinessComponents inverts busynessScore internally
  // (calmScore = 100 - busynessScore) — it was kept unchanged (and its
  // existing tests with it) rather than reworked to take calmScore
  // directly, so we invert calmScore back here to cancel that internal
  // inversion out and land on exactly the calmScore computed above.
  const normalizedBusynessInput = calmScore === null ? null : 100 - calmScore;

  const result = computeHappinessComponents({
    lifeFreedomScore,
    fitnessHabitScore,
    busynessScore: normalizedBusynessInput,
    mindScore,
    travelScore,
    socialScore,
  }, HAPPINESS_CONFIG);

  const rawComponents: HappinessInputs = {
    lifeFreedomScore: lifeFreedomRaw,
    fitnessHabitScore: fitnessHabitRaw,
    busynessScore,
    mindScore: mindRaw,
    travelScore: travelRaw,
    socialScore: socialRaw,
  };

  return { result, rawComponents, busynessScore, usingStaleData, mindCombined };
}

/** 讀不到設定就當沒退休（不讓設定表的問題弄壞整張儀表板） */
const retiredOn = (): Promise<boolean> => loadRetired().then((r) => r.on).catch(() => false);

const HAPPINESS_WEIGHTS = {
  lifeFreedomWeight: HAPPINESS_CONFIG.lifeFreedomWeight,
  fitnessWeight: HAPPINESS_CONFIG.fitnessWeight,
  calmWeight: HAPPINESS_CONFIG.calmWeight,
  mindWeight: HAPPINESS_CONFIG.mindWeight,
  travelWeight: HAPPINESS_CONFIG.travelWeight,
  socialWeight: HAPPINESS_CONFIG.socialWeight,
};

export interface TodayDelta {
  /** 比較對象（最近一筆快照）的日期與幸福值 */
  since: string;
  previous: number;
  delta: number;
  /** 各面向今天的分數 − 那一筆的面向分數；任一邊缺＝不列 */
  components: Partial<Record<"lifeFreedom" | "fitness" | "calm" | "mind" | "travel" | "social", number>>;
  /** 事件明細（加總＝delta） */
  items: TodayItem[];
}

/** 比較對象：v4 的列用當天的分數；舊公式的列有重算值就用重算的；都沒有＝null（不同一把尺不比） */
export function comparableOf(
  row: (Pick<HappinessIndexHistoryRow, "date" | "displayedScore" | "configVersion" | "v4Score" | "v4Dims" | "lifeFreedomRaw" | "fitnessHabitRaw" | "calmRaw" | "mindRaw" | "travelRaw" | "socialRaw">) | null,
  configVersion: string
): { date: string; score: number; dims: DimensionScores } | null {
  if (!row) return null;
  if (row.configVersion === configVersion) return { date: String(row.date), score: row.displayedScore, dims: scoresOfRaws(rawsOfRow({ ...row, date: String(row.date) })) };
  if (row.v4Score === null || row.v4Dims === null) return null;
  const dims = scoresOfRaws(Object.fromEntries(DIMENSION_KEYS.map((k) => [k, row.v4Dims![k] ?? null])) as DimensionRaws);
  return { date: String(row.date), score: row.v4Score, dims };
}

/** 幸福值今天的變化＋各面向差＋事件明細。純函式。 */
export function todayDeltaOf(
  displayedScore: number,
  result: HappinessResult,
  prior: { date: string; score: number; dims: DimensionScores } | null,
  parts: Partial<Record<DimensionKey, DimensionToday>> = {}
): TodayDelta | null {
  if (!prior) return null;
  const c = result.components;
  const now: DimensionScores = { lifeFreedom: c.lifeFreedomScore, fitness: c.fitnessHabitScore, calm: c.calmScore, mind: c.mindScore, travel: c.travelScore, social: c.socialScore };
  const components: TodayDelta["components"] = {};
  for (const k of DIMENSION_KEYS) if (now[k] !== null && prior.dims[k] !== null) components[k] = Math.round(now[k]! - prior.dims[k]!);
  const delta = displayedScore - prior.score;
  const cfg = HAPPINESS_CONFIG;
  const weights = { lifeFreedom: cfg.lifeFreedomWeight, fitness: cfg.fitnessWeight, calm: cfg.calmWeight, mind: cfg.mindWeight, travel: cfg.travelWeight, social: cfg.socialWeight };
  const items = todayItemsOf({ delta, now, previous: prior.dims, weights, weakestLinkWeight: cfg.weakestLinkWeight, parts });
  return { since: prior.date, previous: prior.score, delta, components, items };
}

/** Builds the /api/dashboard display payload — reads happiness_index_history
 *  but never writes it (writing is now exclusively jobs/dailySnapshotJob.ts's
 *  job, once/day at 23:55 Taipei). Before today's row has been snapshotted,
 *  this returns a live recompute (isSnapshotFinal: false, "今日暫定") smoothed
 *  against the most recent already-persisted day; once today's snapshot
 *  exists, it freezes on that exact stored row (isSnapshotFinal: true) so the
 *  number stops moving for the rest of the day and stays byte-identical to
 *  what /api/happiness/history will later show for today. */
async function buildHappinessDisplayData(
  result: HappinessResult,
  busynessScore: number | null,
  usingStaleData: boolean,
  mindCombined: CombinedMind | null = null,
  dayLink: DayLink | null = null,
  parts: Partial<Record<DimensionKey, DimensionToday>> = {},
  retired = false
): Promise<Record<string, unknown>> {
  const configVersion = getHappinessConfigVersion(HAPPINESS_CONFIG, retired);

  if (result.finalScore === null) {
    // All inputs missing — nothing to persist, nothing fake to show.
    return {
      finalScore: null,
      displayedScore: null,
      today: null,
      baseScore: null,
      weakestScore: null,
      weakestComponent: null,
      isSnapshotFinal: false,
      lifeFreedomScore: null,
      fitnessHabitScore: null,
      calmScore: null,
      mindScore: null,
      travelScore: null,
      socialScore: null,
      busynessScore: null,
      availableComponents: [],
      usingStaleData,
      configVersion,
      weights: HAPPINESS_WEIGHTS,
      mindCombined,
      day: dayLink,
    };
  }

  const today = taipeiDateString(new Date());
  // 今天之前最近一筆快照：平滑的基準，也是「今天 ▲」的比較對象（v4 單一指標）
  const [priorRow] = await db
    .select()
    .from(happinessIndexHistoryTable)
    .where(lt(happinessIndexHistoryTable.date, today))
    .orderBy(desc(happinessIndexHistoryTable.date))
    .limit(1);
  const [rawTodayRow] = await db
    .select()
    .from(happinessIndexHistoryTable)
    .where(eq(happinessIndexHistoryTable.date, today))
    .limit(1);

  // 只有 configVersion 跟現在這版公式一致，才算是「今天已經快照過」——不然
  // 舊版程式碼在改版部署前寫的「今天」那筆（舊版是每次開頁面就即時 upsert，
  // 不是固定 23:55 才寫）會被誤當成這版的快照凍結顯示，六個原始維度分數是
  // 用新公式即時算的，但 weakestComponent/baseScore 卻是舊公式（例如少了
  // 社交指標）算出來的舊值，兩邊對不上。改版部署後的第一天，直到當晚 23:55
  // 計時器真的用新公式寫入前，都會走下面的即時計算分支，這是預期行為。
  const todayRow =
    rawTodayRow && rawTodayRow.configVersion === configVersion ? rawTodayRow : undefined;

  let finalScore: number;
  let displayedScore: number;
  let baseScore: number;
  let weakestScore: number;
  let weakestComponent: string;
  let isSnapshotFinal: boolean;
  let day: Record<string, unknown> | null = dayLink as unknown as Record<string, unknown> | null;

  if (todayRow) {
    // 今天 23:55 已經快照過了——直接凍結用已存的那筆，不要再即時重算，這樣
    // 數字整天不會跳動，也保證跟 /api/happiness/history 之後顯示的今天完全
    // 一致。這正是「今日暫定」語意的關鍵：一旦快照過，就不再是暫定的。
    finalScore = todayRow.finalScore;
    displayedScore = todayRow.displayedScore;
    baseScore = todayRow.baseScore;
    weakestScore = todayRow.weakestScore;
    weakestComponent = todayRow.weakestComponent;
    isSnapshotFinal = true;
    // 快照後修正已定案（含扣分），以存下的為準
    if (todayRow.dayScore !== null) {
      day = { ...dayLink, total: todayRow.dayScore, achievement: todayRow.dayAchievement, ai: todayRow.dayAi, adjust: todayRow.dayAdjust ?? 0 };
    }
  } else {
    // 今天還沒被快照——這就是「今日暫定」：即時 finalScore，跟「最近一筆已
    // 存在的 displayedScore」平滑（不是嚴格等於「昨天」日期，見
    // computeAndPersistDailySnapshot 旁的穩健性說明，這裡是同一個查詢）。
    finalScore = result.finalScore;
    displayedScore = computeDisplayedScore(finalScore, priorRow?.displayedScore ?? null);
    baseScore = result.baseScore!;
    weakestScore = result.weakestScore!;
    weakestComponent = result.weakestComponent!;
    isSnapshotFinal = false;
  }

  return {
    finalScore,
    displayedScore,
    baseScore,
    weakestScore,
    weakestComponent,
    isSnapshotFinal,
    lifeFreedomScore: result.components.lifeFreedomScore,
    fitnessHabitScore: result.components.fitnessHabitScore,
    calmScore: result.components.calmScore,
    mindScore: result.components.mindScore,
    travelScore: result.components.travelScore,
    socialScore: result.components.socialScore,
    busynessScore,
    availableComponents: result.components.availableComponents,
    usingStaleData,
    configVersion,
    weights: HAPPINESS_WEIGHTS,
    mindCombined,   // 心智維度的原始分數與組成（想法分數、心得分數、採用的日報分數與日期），給心智卡片顯示
    today: todayDeltaOf(displayedScore, result, comparableOf(priorRow ?? null, configVersion), parts), // 幸福值今天的變化與事件明細；沒有可比的前一筆＝null
    retired,
    day,            // 今天的每日評分與日分修正（total／achievement／ai／baseline／adjust）；讀不到＝null
  };
}

/** Called ONLY by jobs/dailySnapshotJob.ts's 23:55 Asia/Taipei timer — the
 *  only writer of happiness_index_history going forward (previously
 *  /api/dashboard upserted on every page load; see this module's other
 *  functions for why that changed).
 *
 *  穩健性說明（刻意的小偏離，不是隨口改動）：把「找昨天」從 `date = yesterday`
 *  的精確比對改成 `date < today ORDER BY date DESC LIMIT 1`。這是必要的，不
 *  只是順手更好：以前每次開頁面都會重新 upsert，就算漏了一天，下次請求就自
 *  我修復；改成一天只快照一次之後，如果剛好某天 23:55 那次計時器失敗，嚴格
 *  比對「昨天」會找不到任何 row，永久打斷平滑鏈——即使更早之前明明有資料。
 *  `<` + `ORDER BY DESC LIMIT 1` 在正常情況下行為完全一樣，但在計時器偶爾
 *  失敗時更正確。 */
export async function computeAndPersistDailySnapshot(): Promise<void> {
  const results = await fetchRawSummaryResults();
  const today = taipeiDateString(new Date());
  const dayLink = await loadDayLink(today, results.get("fitnessforge")?.data?.workoutDays).catch((): DayLink | null => null);
  const { result, rawComponents, mindCombined } = await extractHappinessResult(results, today);
  const relation = (results.get("social-index")?.data?.relation ?? null) as RelationResult | null;

  if (result.finalScore === null) return; // 沒東西可存，維持「資料準備中」

  const [priorRow] = await db
    .select({ displayedScore: happinessIndexHistoryTable.displayedScore })
    .from(happinessIndexHistoryTable)
    .where(lt(happinessIndexHistoryTable.date, today))
    .orderBy(desc(happinessIndexHistoryTable.date))
    .limit(1);
  const displayedScore = computeDisplayedScore(result.finalScore, priorRow?.displayedScore ?? null);

  // calmRaw stored here mirrors extractHappinessResult's own calmRaw
  // (100-busyness, clamped) — recomputed rather than threaded through
  // rawComponents since rawComponents.busynessScore intentionally still
  // holds the raw (uninverted) busyness score for display purposes.
  const calmRaw = rawComponents.busynessScore === null ? null : clamp(100 - rawComponents.busynessScore, 0, 100);

  // 💡 想法分數（合成版的 80%）另外存一份，方便日後檢視兩者差異
  const mindIdeasRaw = mindCombined.ideas;

  const historyRow = {
    date: today,
    finalScore: result.finalScore,
    displayedScore,
    baseScore: result.baseScore!,
    weakestScore: result.weakestScore!,
    weakestComponent: result.weakestComponent!,
    availableComponents: result.components.availableComponents,
    configVersion: getHappinessConfigVersion(HAPPINESS_CONFIG, await retiredOn()),
    formula: "v4",
    lifeFreedomRaw: rawComponents.lifeFreedomScore,
    fitnessHabitRaw: rawComponents.fitnessHabitScore,
    calmRaw,
    mindRaw: rawComponents.mindScore,
    travelRaw: rawComponents.travelScore,
    socialRaw: rawComponents.socialScore,
    mindIdeasRaw,
    dayScore: dayLink?.total ?? null,
    dayAchievement: dayLink?.achievement ?? null,
    dayAi: dayLink?.ai ?? null,
    dayAdjust: dayLink?.adjust ?? null,
    relationCore: relation ? relation.core.map((m) => ({ name: m.name, outDays: m.outDays })) : null,
  };

  await db
    .insert(happinessIndexHistoryTable)
    .values(historyRow)
    .onConflictDoUpdate({
      target: happinessIndexHistoryTable.date,
      set: { ...historyRow, computedAt: new Date() },
    });
}