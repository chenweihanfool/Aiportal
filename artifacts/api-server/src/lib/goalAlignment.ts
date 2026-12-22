// 🧭 目標的「對準度」（偏航角）：純函式，不碰資料庫與時鐘（today 由呼叫端傳入），方便單元測試。
// 規格：docs/goals-api.md、任務規格 A3。三個證據項各算出 [-1,1]，缺資料的項目權重重分給其他項；
// 2026-12-22 起不看檢查點（使用者：不要自己打勾），parts.checkpoints 固定 null 只為了相容。三項都沒有資料＝unknown（angle 0）。
export const GOAL_DIM_KEYS = ["lifeFreedom", "fitness", "calm", "mind", "social", "travel"] as const;
export type GoalDimKey = (typeof GOAL_DIM_KEYS)[number];

export type AlignmentBand = "aligned" | "drift" | "off" | "unknown";

export interface AlignmentHistoryRow {
  date: string; // YYYY-MM-DD
  scores: Partial<Record<GoalDimKey, number | null>>;
}
export interface AlignmentEvidence {
  date: string;
  stance: "aligned" | "drift";
}
export interface AlignmentInput {
  today: string; // YYYY-MM-DD
  dims: readonly string[];
  /** 近 28 天 happiness_index_history 的面向分數（順序不拘） */
  history: readonly AlignmentHistoryRow[];
  /** 掛在目標上的想法，各自「近 14 天有沒有前進」（見 ideaAdvanced） */
  ideas: readonly { advanced: boolean }[];
  /** goal-ai feed 裡該目標的 evidence（可含 14 天以前的，函式內會過濾） */
  evidence: readonly AlignmentEvidence[];
}
export interface AlignmentParts {
  dims: number | null;
  ideas: number | null;
  /** 已停用，固定 null */
  checkpoints: null;
  evidence: number | null;
}
export interface Alignment {
  angle: number; // 0～45 整數，0＝正對、越大越偏（2026-12-22 起不分左右，避免分數在 0 附近時指針跳邊）
  band: AlignmentBand;
  parts: AlignmentParts;
  /** 各項實際拉動多少（權重重分後 × 分數；加總＝總分）。缺資料的項目 null */
  contrib: AlignmentParts;
  note: string;
}

export const WEIGHTS = { dims: 0.4, evidence: 0.3, ideas: 0.1 } as const;
const DIM_FULL_SCALE = 10; // 趨勢：±10 分對應 ±1
const DIM_LEVEL_MID = 60; // 水準：60 分＝0
const DIM_LEVEL_SPAN = 20; // 80 分以上＝+1、40 分以下＝−1
const MAX_DEVIATION = 45;

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** YYYY-MM-DD 之間相差幾天（a − b）。 */
export function dayDiff(a: string, b: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((ms(a) - ms(b)) / 86_400_000);
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * dims 項：水準（近 7 天均離 60 分多遠，±20 分＝±1）＋趨勢（近 7 天均 − 前 14 天均，±10 分＝±1），各面向先算再平均。
 * 高檔持平就算對準：只看趨勢會把「維持得好」判成偏航。面向要兩段都有資料才算；一個都算不出＝null。
 */
export function dimsPart(input: Pick<AlignmentInput, "today" | "dims" | "history">): number | null {
  const vals: number[] = [];
  for (const dim of input.dims) {
    if (!(GOAL_DIM_KEYS as readonly string[]).includes(dim)) continue;
    const recent: number[] = [];
    const before: number[] = [];
    for (const row of input.history) {
      const v = row.scores[dim as GoalDimKey];
      if (!isNum(v)) continue;
      const age = dayDiff(input.today, row.date); // 0＝今天
      if (age < 0) continue;
      if (age < 7) recent.push(v);
      else if (age < 21) before.push(v);
    }
    const r = mean(recent);
    const b = mean(before);
    if (r !== null && b !== null) vals.push(clamp1((r - DIM_LEVEL_MID) / DIM_LEVEL_SPAN + (r - b) / DIM_FULL_SCALE));
  }
  return mean(vals);
}

/** evidence 項：近 14 天 (aligned − drift) / max(總數, 1)；沒有任何 evidence＝null。 */
export function evidencePart(input: Pick<AlignmentInput, "today" | "evidence">): number | null {
  const recent = input.evidence.filter((e) => {
    const age = dayDiff(input.today, e.date);
    return age >= 0 && age < 14;
  });
  if (recent.length === 0) return null;
  const aligned = recent.filter((e) => e.stance === "aligned").length;
  const drift = recent.filter((e) => e.stance === "drift").length;
  return clamp1((aligned - drift) / Math.max(recent.length, 1));
}

/** ideas 項：近 14 天有前進的比例 ×2 −1；沒有掛想法＝null。 */
export function ideasPart(input: Pick<AlignmentInput, "ideas">): number | null {
  if (input.ideas.length === 0) return null;
  const adv = input.ideas.filter((i) => i.advanced).length;
  return clamp1((adv / input.ideas.length) * 2 - 1);
}

/** 想法近 14 天有前進＝狀態歷程或最後提及落在近 14 天內。 */
export function ideaAdvanced(
  idea: { lastMentioned?: string | null; history?: ReadonlyArray<{ at: string }> | null },
  today: string,
): boolean {
  const recent = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const age = dayDiff(today, iso.slice(0, 10));
    return age >= 0 && age < 14;
  };
  if (recent(idea.lastMentioned)) return true;
  return (idea.history ?? []).some((h) => recent(h.at));
}

export function bandOfAngle(angle: number): Exclude<AlignmentBand, "unknown"> {
  const a = Math.abs(angle);
  return a <= 10 ? "aligned" : a <= 25 ? "drift" : "off";
}

export function computeAlignment(input: AlignmentInput): Alignment {
  const parts: AlignmentParts = {
    dims: dimsPart(input),
    ideas: ideasPart(input),
    checkpoints: null,
    evidence: evidencePart(input),
  };
  let wSum = 0;
  let acc = 0;
  for (const k of ["dims", "evidence", "ideas"] as const) {
    const v = parts[k];
    if (v === null) continue;
    wSum += WEIGHTS[k];
    acc += WEIGHTS[k] * v;
  }
  if (wSum === 0) return { angle: 0, band: "unknown", parts, contrib: { dims: null, ideas: null, checkpoints: null, evidence: null }, note: "還沒有足夠資料判斷方向" };
  const score = clamp1(acc / wSum); // 權重重分：缺的項目把權重讓給其他項
  const angle = Math.round(((1 - score) / 2) * MAX_DEVIATION);
  const share = (k: keyof typeof WEIGHTS): number | null => (parts[k] === null ? null : Math.round(((WEIGHTS[k] * parts[k]!) / wSum) * 100) / 100 || 0);
  const contrib: AlignmentParts = { dims: share("dims"), ideas: share("ideas"), checkpoints: null, evidence: share("evidence") };
  const band = bandOfAngle(angle);
  const note = band === "aligned" ? "正朝著這個方向走" : score >= 0 ? "大致朝著走，有些偏差" : band === "drift" ? "稍微偏離了" : "正在遠離這個方向";
  return { angle, band, parts, contrib, note };
}
