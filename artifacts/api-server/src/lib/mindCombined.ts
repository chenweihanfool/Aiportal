// 🧮 心智分數（2026-12-30 起）：做了幾件事，慢慢消退。純函式，資料讀取在 mindCombinedSource.ts。
// 使用者 2026-12-30：「心智能否採用新算法 … 新想法+已實現想法+心得+今日已完成任務數」；隔天怎麼算選「慢慢消退」。
//   每一件算 1，不加權：新想法、已實現想法（第一次 done）、心得、完成任務。
//   池＝每件 × 0.5^(過了幾天 ÷ MIND_HALF_LIFE)；分數＝100 × (1 − 0.5^(池 ÷ MIND_HALF_POOL))。
//   今天做的當天全額反映，之後逐日退掉（和玩樂同一種算法，見 playScore.ts）。
// 取代 2026-11-29 的「想法 50%＋心得 30%＋日報 20%」；日報 2026-12-29 起不再打分數。
import type { DimensionToday } from "./todayItems";

/** 幾天退掉一半 */
export const MIND_HALF_LIFE = 3;
/**
 * 池裡有幾件拿 50 分。依 2026-10-09～12-29 的真實件數訂（一天中位 4 件、平均 4.7、最多 11）：
 * 12 時分數中位 73、十天有八天在 63～82、最高 85；和舊算法的中位 77 接近，做得更多仍看得到差別。
 */
export const MIND_HALF_POOL = 12;
/** 這天起 happiness_index_history.mind_raw 存的是合成版；之前是日記篇數版，不拿來當百分位歷史。 */
export const MIND_COMBINED_SINCE = "2026-10-10";

export const MIND_KINDS = ["ideasNew", "ideasDone", "insights", "tasks"] as const;
export type MindKind = (typeof MIND_KINDS)[number];
export const MIND_LABEL: Record<MindKind, string> = { ideasNew: "新想法", ideasDone: "已實現想法", insights: "心得", tasks: "完成任務" };

/** 某一天的一件事；完成任務沒帶標題時 text＝""，n＝那天沒標題的件數 */
export interface MindEvent { date: string; kind: MindKind; text: string; n: number }

export interface CombinedMind {
  /** 想法庫或完成任務讀不到＝null（不當成 0 件） */
  score: number | null;
  pool: number;
  /** 想法分數（ideasMind.ts）：只另存進歷史 mind_ideas_raw，不計入分數 */
  ideas: number | null;
  /** 今天四項各幾件、是哪幾件 */
  counts: Record<MindKind, number> | null;
  items: Array<{ kind: MindKind; text: string }>;
  halfLife: number;
  halfPool: number;
  /** 今天 ▲ 的明細用：拿掉今天的事會是幾分、今天有哪些事 */
  today?: DimensionToday;
}

export const emptyMind = (): CombinedMind => ({ score: null, pool: 0, ideas: null, counts: null, items: [], halfLife: MIND_HALF_LIFE, halfPool: MIND_HALF_POOL });

const dayNo = (d: string): number => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

/** 到 today 為止還剩幾件的餘韻；未來與壞日期不算 */
export function mindPool(events: readonly MindEvent[], today: string): number {
  const t = dayNo(today);
  let pool = 0;
  for (const e of events) {
    const age = t - dayNo(e.date);
    if (Number.isFinite(age) && age >= 0) pool += e.n * 0.5 ** (age / MIND_HALF_LIFE);
  }
  return pool;
}

export const mindScoreOf = (pool: number): number => Math.round(1000 * (1 - 0.5 ** (Math.max(0, pool) / MIND_HALF_POOL))) / 10;
