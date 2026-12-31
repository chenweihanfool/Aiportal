// 大宗花費的門檻與上限（純計算；讀寫在 spendRuleSource.ts）。
// 使用者 2026-12-31：「總資產會變動嗎？ 是會年初抓一次最新的？還是？」→ 每年第一次抓到總資產時算一次、整年鎖住；
// 年中資產大變動，跟 HERMES 說「重算開銷上限」才重算，並留下日期與原本的上限。總資產本身不存、不回傳。

export interface SpendLock {
  /** 單筆多少以上才算大宗 */
  min: number;
  /** 全年合計上限 */
  cap: number;
  /** 哪天算的 */
  at: string;
  /** 照哪一次「重算」算的（YYYY-MM-DD HH:MM）；同一次只算一遍 */
  redo?: string;
  /** 重算過才有：年初原本的上限 */
  was?: number;
}
export type SpendLocks = Record<string, SpendLock>;

/** 一筆超過總資產 0.4% 才算大宗（捨去到千元），全年合計不超過 4%（取到五千元） */
export const spendRuleOf = (assets: number): { min: number; cap: number } => ({
  min: Math.max(1000, Math.floor((assets * 0.004) / 1000) * 1000),
  cap: Math.max(5000, Math.round((assets * 0.04) / 5000) * 5000),
});

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const pos = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const REDO = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

export function assetsOf(data: unknown): number | null {
  const n = isRec(data) ? data["totalAssetsTWD"] : null;
  return pos(n) ? n : null;
}

export function locksOf(raw: unknown): SpendLocks {
  const out: SpendLocks = {};
  if (!isRec(raw)) return out;
  for (const [y, v] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(y) || !isRec(v) || !pos(v["min"]) || !pos(v["cap"]) || typeof v["at"] !== "string") continue;
    out[y] = { min: v["min"], cap: v["cap"], at: v["at"], ...(typeof v["redo"] === "string" ? { redo: v["redo"] } : {}), ...(pos(v["was"]) ? { was: v["was"] } : {}) };
  }
  return out;
}

/** 有花費的年份、使用者要求重算的時間；還沒推過就都是空的 */
export function spendFeedOf(payload: unknown): { years: string[]; redo: string[] } {
  const p = isRec(payload) ? payload : {}, list = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    years: [...new Set(list(p["items"]).flatMap((x) => (isRec(x) && typeof x["d"] === "string" && /^\d{4}-/.test(x["d"]) ? [x["d"].slice(0, 4)] : [])))].sort(),
    redo: list(p["redo"]).filter((x): x is string => typeof x === "string" && REDO.test(x)).sort(),
  };
}

/** 該鎖的鎖、該重算的重算；沒有變動就回同一個物件 */
export function nextLocks(cur: SpendLocks, assets: number, feed: { years: string[]; redo: string[] }, today: string): SpendLocks {
  const year = today.slice(0, 4), next = { ...cur };
  let changed = false;
  for (const y of new Set([...feed.years, year])) {
    if (y > year || next[y]) continue;
    next[y] = { ...spendRuleOf(assets), at: today };
    changed = true;
  }
  const lock = next[year]!, ask = feed.redo.filter((r) => r.startsWith(year) && r.slice(0, 10) <= today).at(-1);
  if (ask && ask > (lock.redo ?? "") && ask.slice(0, 10) >= lock.at) {
    next[year] = { ...spendRuleOf(assets), at: today, redo: ask, was: lock.was ?? lock.cap };
    changed = true;
  }
  return changed ? next : cur;
}
