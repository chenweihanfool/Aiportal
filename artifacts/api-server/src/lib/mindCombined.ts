// 🧮 心智分數：0.5 × 想法分數 ＋ 0.3 × 心得分數 ＋ 0.2 × 每日報告分數（幸福指數 v4，2026-11-29 起）。
// 使用者 2026-11-28：「心得目前缺漏了 應該也要納入」。心得分＝100×(1−0.5^(近 14 天點數÷5))，
// 新增／強化 1 點、修正／推翻 2 點（推翻與修正代表真的長進了）。心得或日報缺就把其餘權重重新正規化。
// 以下是 2026-10-10 版（0.8 想法＋0.2 日報）的原始說明：
// 使用者 2026-10-10：「心智分數根據每日報告分數20%+現有想法分數80%計算」→「直接採用今天的最新合成版 可直接上線 舊的就不要了」。
// 取代原本的「近 3 天日記篇數」（dailyEngagementScore）。
// 想法分數是主體：沒有想法分數就不算；沒有日報分數（沒寫日記、舊日報沒有 📊 段）就只用想法分數。
// 日報分數取「最新一份」：今天的日報 22:00 產出，推送總管約 10 分鐘內推上入口網（kb-pipeline#146），
// 所以白天用的是昨天那份，23:55 快照用的是當天那份。
import type { ReportScore } from "./reportScore";
import type { DimensionToday } from "./todayItems";

export const MIND_IDEAS_WEIGHT = 0.5;
export const MIND_INSIGHTS_WEIGHT = 0.3;
export const MIND_REPORT_WEIGHT = 0.2;
export const INSIGHT_WINDOW_DAYS = 14;
export const INSIGHT_HALF_POINTS = 5; // 2026-10-22～11-29 每 14 天點數的中位數＝5（範圍 2～10）
export const INSIGHT_POINTS: Record<string, number> = { new: 1, reinforce: 1, refine: 2, overturn: 2 };
/** 這天起 happiness_index_history.mind_raw 存的是合成版；之前是日記篇數版，不拿來當百分位歷史。 */
export const MIND_COMBINED_SINCE = "2026-10-10";
/** 這天起想法分數改用修正後的公式（見 ideasMind.ts）；之前的 mind_raw 飽和，不和新分數畫在一起。 */
export const MIND_V3_SINCE = "2026-10-31";

export interface InsightsMind {
  score: number;
  /** 近 14 天心得則數與點數 */
  count: number;
  points: number;
}

export interface CombinedMind {
  score: number | null;
  ideas: number | null;
  /** 心得分；讀不到＝null */
  insights?: InsightsMind | null;
  report: (ReportScore & { date: string }) | null;
  /** 今天 ▲ 的明細用：拿掉今天的想法與心得會是幾分、今天有哪些事 */
  today?: DimensionToday;
}

export function combineMind(ideas: number | null, report: number | null, insights: number | null = null): number | null {
  if (ideas === null || !Number.isFinite(ideas)) return null;
  const parts: Array<[number, number]> = [[ideas, MIND_IDEAS_WEIGHT]];
  if (insights !== null && Number.isFinite(insights)) parts.push([insights, MIND_INSIGHTS_WEIGHT]);
  if (report !== null && Number.isFinite(report)) parts.push([report, MIND_REPORT_WEIGHT]);
  const w = parts.reduce((s, [, x]) => s + x, 0);
  return Math.round((parts.reduce((s, [v, x]) => s + v * x, 0) / w) * 10) / 10;
}

/** 近 14 天（含今天）的心得 → 心得分；relation 不認得的不算 */
export function computeInsightsMind(items: ReadonlyArray<{ date: string; relation: string }>, today: string): InsightsMind {
  const end = Date.parse(`${today}T00:00:00Z`);
  const from = end - (INSIGHT_WINDOW_DAYS - 1) * 86_400_000;
  let count = 0;
  let points = 0;
  for (const it of items) {
    const t = Date.parse(`${it.date}T00:00:00Z`);
    const p = INSIGHT_POINTS[it.relation];
    if (!Number.isFinite(t) || t < from || t > end || p === undefined) continue;
    count++;
    points += p;
  }
  return { score: Math.round(1000 * (1 - 0.5 ** (points / INSIGHT_HALF_POINTS))) / 10, count, points };
}

/** 今天的日報分數優先，沒有就用昨天的；都沒有＝null。 */
export function pickLatestReport(reports: Map<string, ReportScore>, today: string, yesterday: string): (ReportScore & { date: string }) | null {
  for (const d of [today, yesterday]) {
    const s = reports.get(d);
    if (s) return { date: d, ...s };
  }
  return null;
}
