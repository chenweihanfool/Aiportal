// 🧭 目標的「對準度」（偏航角）：純函式，不碰資料庫與時鐘（today 由呼叫端傳入），方便單元測試。
// 規格：docs/goals-api.md、任務規格 A3。四個證據項各算出 [-1,1]，缺資料的項目權重重分給其他項；
// 四項都沒有資料＝unknown（angle 0）。
export const GOAL_DIM_KEYS = ["lifeFreedom", "fitness", "calm", "mind", "social", "travel"] as const;
export type GoalDimKey = (typeof GOAL_DIM_KEYS)[number];

export type AlignmentBand = "aligned" | "drift" | "off" | "unknown";

export interface AlignmentHistoryRow {
  date: string; // YYYY-MM-DD
  scores: Partial<Record<GoalDimKey, number | null>>;
}
export interface AlignmentCheckpoint {
  due: string | null; // YYYY-MM-DD
  done: boolean;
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
  checkpoints: readonly AlignmentCheckpoint[];
  /** 掛在目標上的想法，各自「近 14 天有沒有前進」（見 ideaAdvanced） */
  ideas: readonly { advanced: boolean }[];
  /** goal-ai feed 裡該目標的 evidence（可含 14 天以前的，函式內會過濾） */
  evidence: readonly AlignmentEvidence[];
}
export interface AlignmentParts {
  dims: number | null;
  ideas: number | null;
  checkpoints: number | null;
  evidence: number | null;
}
export interface Alignment {
  angle: number; // -45～45 整數，0＝正對
  band: AlignmentBand;
  parts: AlignmentParts;
  note: string;
}

export const WEIGHTS = { dims: 0.4, evidence: 0.3, checkpoints: 0.2, ideas: 0.1 } as const;
const DIM_FULL_SCALE = 10; // ±10 分對應 ±1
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

/** dims 項：各面向「近 7 天均 − 前 14 天均」的平均，±10 分＝±1。任何面向兩段都有資料才算；一個都算不出＝null。 */
export function dimsPart(input: Pick<AlignmentInput, "today" | "dims" | "history">): number | null {
  const diffs: number[] = [];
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
    if (r !== null && b !== null) diffs.push(r - b);
  }
  const avg = mean(diffs);
  return avg === null ? null : clamp1(avg / DIM_FULL_SCALE);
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

/**
 * checkpoints 項：沒有檢查點＝null。有「已過期限但未完成」的 → 負值（−過期占比，至少 −0.25 以免單一過期被沖淡）；
 * 沒有過期 → 完成占比（0～1）。
 */
export function checkpointsPart(input: Pick<AlignmentInput, "today" | "checkpoints">): number | null {
  const total = input.checkpoints.length;
  if (total === 0) return null;
  const overdue = input.checkpoints.filter((c) => !c.done && c.due !== null && dayDiff(input.today, c.due) > 0).length;
  const done = input.checkpoints.filter((c) => c.done).length;
  if (overdue > 0) return clamp1(-Math.max(overdue / total, 0.25));
  return clamp1(done / total);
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
    checkpoints: checkpointsPart(input),
    evidence: evidencePart(input),
  };
  let wSum = 0;
  let acc = 0;
  for (const k of ["dims", "evidence", "checkpoints", "ideas"] as const) {
    const v = parts[k];
    if (v === null) continue;
    wSum += WEIGHTS[k];
    acc += WEIGHTS[k] * v;
  }
  if (wSum === 0) return { angle: 0, band: "unknown", parts, note: "還沒有足夠資料判斷方向" };
  const score = clamp1(acc / wSum); // 權重重分：缺的項目把權重讓給其他項
  const deviation = Math.round(((1 - score) / 2) * MAX_DEVIATION);
  const angle = (score >= 0 ? 1 : -1) * deviation || 0; // 避免 -0
  const band = bandOfAngle(angle);
  const note =
    band === "aligned" ? "正朝著這個方向走" : band === "drift" ? (angle >= 0 ? "大致朝著走，有些偏差" : "稍微偏離了") : angle >= 0 ? "偏差不小，需要拉回來" : "正在遠離這個方向";
  return { angle, band, parts, note };
}
