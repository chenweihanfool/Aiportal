// 翰翰仔幸福指數 (Hanhan Happiness Index / HHI) — a reflective dashboard-navigation
// metric, not a medical, psychological, or scientific diagnosis. Combines six
// composite indices (人生自由/運動習慣/忙碌→從容/心智指標/社交指標/旅遊生活)
// into one number via a weighted average with a "weakest link" correction and
// day-over-day smoothing.
//
// WARNING — changing any weight below breaks longitudinal comparability
// (today's "62" is no longer comparable to last week's "62" once the
// formula changes). Any change must bump CONFIG_VERSION_OVERRIDE or update
// the changelog with the date/reason; getHappinessConfigVersion() hashes
// every value here so happiness_index_history rows can be tied to the exact
// config that produced them.

import { createHash } from "node:crypto";

export interface HappinessConfig {
  lifeFreedomWeight: number;
  fitnessWeight: number;
  calmWeight: number;
  mindWeight: number;
  travelWeight: number;
  socialWeight: number;
  weakestLinkWeight: number;
  smoothingTodayWeight: number;
  smoothingYesterdayWeight: number;
  // HHI v3 (2026-09-01) — bumping this alone (with no weight numbers
  // changing) still needs to change getHappinessConfigVersion()'s hash: the
  // switch from raw sub-scores to percentile-normalized ones (see
  // percentileRank() below) changes what every number in this composite
  // MEANS even though none of the weights moved, and configVersion exists
  // specifically so old happiness_index_history rows aren't misread as
  // comparable to rows produced under a different scoring meaning.
  scoringMode: string;
}

// 2026-08-09: added mindWeight (心智指標). Existing three weights scaled down
// proportionally to make room (45/30/25 -> 36/24/20) rather than picked
// fresh, so their relative balance to each other is unchanged — only "how
// much of the pie" shrank to fit the new dimension.
//
// 2026-08-20: added travelWeight (旅遊生活), same proportional-scaling
// approach (36/24/20/20 -> 31/20/17/17 + 15 for travel). Also swapped what
// mindWeight's input actually measures — it now reads dailyEngagementScore
// (diary + completed tasks that day) instead of HERMES's knowledge-base
// score, which is more "did HERMES's vault stay healthy" than "how is
// 翰翰仔 doing today". The knowledge-base score is still computed and
// displayed (MindIndexCard), just no longer part of this composite.
//
// 2026-08-21 (HHI v2): added socialWeight (社交指標，全被動日記萃取，見
// lib/socialIndex.ts). Weights rebalanced to make room: lifeFreedom
// 31->27, fitness 20->18, calm 17->15, mind 17->15, travel 15->12, social
// new at 13. Also switched mindWeight's input from a single-day count to a
// rolling 3-day sum (still reads dailyEngagementScore, see
// mind_index_history's diaryEntryCount3Day) — a daily reset-to-zero was
// letting the weakest-link correction's effective weight balloon toward
// ~30% on any low-writing day, over-dominating the composite.
// 2026-09-01 (HHI v3): switched every dimension's input from its raw 0-100
// formula output to a percentile rank against that same dimension's own
// trailing 90-day history (see percentileRank() below, wired in by
// summarySources.ts's extractHappinessResult) — the six formulas have wildly
// different shapes (some rarely exceed 60-70 under completely normal real-
// world use, some saturate to 90+ easily), so directly weight-averaging
// their raw outputs meant "80" carried a different meaning in every
// dimension. Weights themselves are unchanged; scoringMode exists purely to
// force configVersion to change anyway, since none of the numbers below did.
//
// 2026-10-10: 心智維度的輸入改成合成版（0.8 × 想法分數 ＋ 0.2 × 最新一份日報 📊 分數，
// 見 lib/mindCombined.ts），取代近 3 天日記篇數（dailyEngagementScore）。權重不變；
// scoringMode 加上 mind-combined 讓 configVersion 跟著變，舊列不會被誤當同一把尺。
// 心智的百分位歷史也只取 2026-10-10 起的列（MIND_COMBINED_SINCE），之前不足 10 天時直接用原始分數。
//
// 2026-10-30：統一成固定校準的絕對分，取代 v3 的滾動百分位（見 happinessDimensionHistory.ts 的 calibrateDimension）。
// 排名的問題：長期維持高水準，分數也會掉回中間，看不出成長；有遞減天性的面向（旅遊）天天墊底；
// 一跌就大幅跳動，再被短板修正放大。權重不變；另加日分修正，讓當天的成果動得了幸福指數。
//
// 2026-11-29（HHI v4，使用者 2026-11-28「照你的權重調 開始做」）：
//   - 旅遊擴充成「玩樂」（key 仍是 travel，見 playScore.ts）、社交改成「關係」（key 仍是 social，見 relationScore.ts）、
//     心智加進心得（mindCombined.ts）。三者都是「事件池＋衰減」：當天做的事當天就推高對應面向。
//   - 單一指標：拿掉日分修正。每日評分不再另外連到幸福指數，首頁的「今天 ▲」就是幸福值本身今天的變化。
//   - 權重：使用者選「甲」（2026-11-29）：底盤組（財務、身體、從容）40%、近況組（心智、玩樂、關係）60%，
//     組內比例照核定的 25/18/15 與 15/15/12 → 17.2／12.4／10.4 與 21.4／21.4／17.2。
//   - 日對日平滑 0.7／0.3 拿掉（1／0）：事件池本身會慢慢退，當天的事要當天全額反映。
//
// 2026-12-23（6.2.0）：關係的好時光多一個來源（親近登記，一筆 9 點）。權重與舊來源的算法都沒動，
//   沒有登記的日子新舊算出來一樣，所以前一版的列仍可直接比較（compatibleConfigVersions）。
//
// 2026-12-30（7.7.0）：心智改成「新想法＋已實現想法＋心得＋完成任務」，每件 1、慢慢消退（mindCombined.ts）。
//   權重沒動，但心智換了尺，之前的列要重算過（POST /api/admin/happiness/recompute）才能比較，所以沒有相容的舊版本。
//
// 2026-12-30（7.7.2）：玩樂把放假算進去（週末與國定假日，playScore.ts），放假日不退。一樣要重算過才能比較。
// 同日（7.7.3）：個人請假也算放假。
// 同日（7.8.1）：放假日改成退上班日的三分之一。

export const HAPPINESS_CONFIG: HappinessConfig = {
  lifeFreedomWeight: 0.172,
  fitnessWeight: 0.124,
  calmWeight: 0.104,
  mindWeight: 0.214,
  travelWeight: 0.214,
  socialWeight: 0.172,
  weakestLinkWeight: 0.15,
  smoothingTodayWeight: 1,
  smoothingYesterdayWeight: 0,
  scoringMode: "v4-40/60-pools(play+rest+leave+fade,relation+near,mind-count)",
};
/** 7.7.3：請假也算了，但放假日完全不退 */
export const SCORING_MODE_BEFORE_FADE = "v4-40/60-pools(play+rest+leave,relation+near,mind-count)";
/** 7.7.2：週末與國定假日算了，個人請假還沒算 */
export const SCORING_MODE_BEFORE_LEAVE = "v4-40/60-pools(play+rest,relation+near,mind-count)";
/** 7.7.0 起到放假算進玩樂之前：心智已是現在的算法，重算時沿用當天存的 */
export const SCORING_MODE_BEFORE_REST = "v4-40/60-pools(play,relation+near,mind-count)";

if (
  Math.abs(
    HAPPINESS_CONFIG.lifeFreedomWeight +
      HAPPINESS_CONFIG.fitnessWeight +
      HAPPINESS_CONFIG.calmWeight +
      HAPPINESS_CONFIG.mindWeight +
      HAPPINESS_CONFIG.travelWeight +
      HAPPINESS_CONFIG.socialWeight -
      1
  ) > 1e-9
) {
  throw new Error(
    "HAPPINESS_CONFIG base weights (lifeFreedom+fitness+calm+mind+travel+social) must sum to 1.0"
  );
}
if (
  Math.abs(HAPPINESS_CONFIG.smoothingTodayWeight + HAPPINESS_CONFIG.smoothingYesterdayWeight - 1) > 1e-9
) {
  throw new Error("HAPPINESS_CONFIG smoothing weights must sum to 1.0");
}

/** retired：退休模式改了關係面向的算法，版本也要跟著變（規格 §D12） */
export function getHappinessConfigVersion(config: HappinessConfig = HAPPINESS_CONFIG, retired = false): string {
  const serialized = JSON.stringify(config, Object.keys(config).sort()) + (retired ? "|retired" : "");
  return createHash("sha256").update(serialized).digest("hex").slice(0, 12);
}

/** 跟現在同一把尺的舊版本。心智、玩樂換算法後沒有；舊列靠重算值（v4_score）比較 */
export function compatibleConfigVersions(_retired = false): string[] {
  return [];
}

// JavaScript's Math.round() already rounds half-up for non-negative inputs
// (Math.round(2.5) === 3, unlike Python's banker's-rounded round(2.5) === 2),
// so this would behave identically to Math.round for the 0-100 score range
// used everywhere in this module. Written explicitly anyway per spec, so
// the rounding rule is documented and auditable rather than relying on
// engine-specific Math.round behavior at the boundary.
export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5);
}

export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x));
}

export interface HappinessInputs {
  lifeFreedomScore: number | null;
  fitnessHabitScore: number | null;
  busynessScore: number | null; // lower is better; converted to calmScore below
  mindScore: number | null; // 心智分數（mindCombined.ts），0-100，higher is better
  travelScore: number | null; // 玩樂（v4：旅行＋新店＋作品的體驗池，見 playScore.ts），0-100，higher is better
  socialScore: number | null; // 關係（v4：核心圈照顧率＋好時光，見 relationScore.ts），0-100，higher is better
}

interface Dimension {
  key: "lifeFreedom" | "fitness" | "calm" | "mind" | "travel" | "social";
  label: string;
  value: number;
  weight: number;
}

export interface HappinessComponents {
  lifeFreedomScore: number | null;
  fitnessHabitScore: number | null;
  calmScore: number | null; // clamp(100 - busynessScore, 0, 100)
  mindScore: number | null;
  travelScore: number | null;
  socialScore: number | null;
  availableComponents: Array<"lifeFreedom" | "fitness" | "calm" | "mind" | "travel" | "social">;
}

export interface HappinessResult {
  finalScore: number | null; // null when all inputs are missing — "資料準備中", never a fake score
  finalRaw: number | null;
  baseScore: number | null;
  weakestScore: number | null;
  weakestComponent: string | null; // human label, e.g. "生活從容"
  components: HappinessComponents;
}

const DIMENSION_LABELS = {
  lifeFreedom: "人生自由",
  fitness: "健身習慣",
  calm: "生活從容",
  mind: "心智指標",
  travel: "玩樂",
  social: "關係",
} as const;

/** Pure calculation — no DB/network access, so it's directly unit-testable
 * against the spec's worked examples without mocking anything. */
export function computeHappinessComponents(
  inputs: HappinessInputs,
  config: HappinessConfig = HAPPINESS_CONFIG
): HappinessResult {
  const calmScore = inputs.busynessScore === null ? null : clamp(100 - inputs.busynessScore, 0, 100);

  const allDimensions: Array<{ key: Dimension["key"]; value: number | null; weight: number }> = [
    { key: "lifeFreedom", value: inputs.lifeFreedomScore, weight: config.lifeFreedomWeight },
    { key: "fitness", value: inputs.fitnessHabitScore, weight: config.fitnessWeight },
    { key: "calm", value: calmScore, weight: config.calmWeight },
    { key: "mind", value: inputs.mindScore, weight: config.mindWeight },
    { key: "travel", value: inputs.travelScore, weight: config.travelWeight },
    { key: "social", value: inputs.socialScore, weight: config.socialWeight },
  ];
  const available: Dimension[] = allDimensions
    .filter((d): d is { key: Dimension["key"]; value: number; weight: number } => d.value !== null)
    .map((d) => ({ ...d, label: DIMENSION_LABELS[d.key] }));

  const components: HappinessComponents = {
    lifeFreedomScore: inputs.lifeFreedomScore,
    fitnessHabitScore: inputs.fitnessHabitScore,
    calmScore,
    mindScore: inputs.mindScore,
    travelScore: inputs.travelScore,
    socialScore: inputs.socialScore,
    availableComponents: available.map((d) => d.key),
  };

  if (available.length === 0) {
    return {
      finalScore: null,
      finalRaw: null,
      baseScore: null,
      weakestScore: null,
      weakestComponent: null,
      components,
    };
  }

  const totalWeight = available.reduce((sum, d) => sum + d.weight, 0);
  const baseScore = available.reduce((sum, d) => sum + d.value * d.weight, 0) / totalWeight;

  const weakest = available.reduce((min, d) => (d.value < min.value ? d : min));

  const finalRaw = (1 - config.weakestLinkWeight) * baseScore + config.weakestLinkWeight * weakest.value;
  const finalScore = roundHalfUp(clamp(finalRaw, 0, 100));

  return {
    finalScore,
    finalRaw,
    baseScore,
    weakestScore: weakest.value,
    weakestComponent: weakest.label,
    components,
  };
}

/** displayedScore smooths finalScore against yesterday's *displayed* value
 * (not yesterday's finalScore) — see this module's header comment for why
 * that damps day-to-day noise without needing yesterday's raw inputs. */
export function computeDisplayedScore(
  finalScore: number,
  yesterdayDisplayedScore: number | null,
  config: HappinessConfig = HAPPINESS_CONFIG
): number {
  if (yesterdayDisplayedScore === null) return finalScore;
  return roundHalfUp(
    config.smoothingTodayWeight * finalScore + config.smoothingYesterdayWeight * yesterdayDisplayedScore
  );
}
