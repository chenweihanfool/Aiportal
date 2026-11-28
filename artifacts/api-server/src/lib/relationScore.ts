// 🤝 關係面向（幸福指數 v4，2026-11-29 起取代「社交指標」，面向 key 仍是 social）。純函式，資料讀取在 relationSource.ts。
// 使用者 2026-11-28：「社交目前在有工作的時候其實沒啥意義 每天其實都見面很多人 系統只記錄我有輸入的 … 這指標只在退休後有用」
// →「核心圈由系統設計公式算出來 或自行長出來」。
//
// 量的是「重要的人有沒有顧到、有沒有好好相處」，不是接觸量：
//   每人關係分＝Σ 互動日權重 × 0.5^(天數÷90) × (0.5＋0.5×有互動的月份數÷4)
//     互動日權重：那天有見面＝3、通話＝2、其他＝1（推送端沒給類型＝2）；同事推送端已排除。
//   核心圈：關係分 ≥3、排前 12；昨天已在圈內的人排名 ≤18 就留著（遲滯，名單不會天天跳）；「不再提醒」的人排除。
//   照顧率：每位成員自己的節奏 g＝互動間隔中位數（至少 7 天；只有一次互動＝30 天）；距上次聯絡 ≤1.5g 得滿分，之後線性降到 3.5g 歸零。
//   好時光：核心圈成員的互動（人日×權重）半衰期 7 天，分數＝100×(1−0.5^(池÷6))。
//   關係分＝0.6×照顧率＋0.4×好時光。退休模式（RETIRED_MODE）另加廣度防孤立：0.45／0.25／0.3。
// 已知限制：資料只有日記寫到的與陪伴卡按的「已聯絡」；同住的家人沒寫就會被當成很久沒聯絡（之後可加「日常」標記）。
import { clamp, roundHalfUp } from "./happinessIndex";

export const RETIRED_MODE = false;
export const PERSON_HALF_LIFE = 90;
export const CORE_MIN_SCORE = 3;
export const CORE_SIZE = 12;
export const CORE_KEEP_RANK = 18;
export const MIN_GAP_DAYS = 7;
export const SINGLE_CONTACT_GAP = 30;
export const GOOD_TIME_HALF_LIFE = 7;
export const GOOD_TIME_HALF_POOL = 6;
export const WEIGHTS = RETIRED_MODE ? { care: 0.45, good: 0.25, breadth: 0.3 } : { care: 0.6, good: 0.4, breadth: 0 };
const BREADTH_WINDOW = 14;
const BREADTH_SCALE = 4;
const MONTHS = 4;

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNo = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** 一個人某天有互動；weight＝那天的互動權重 */
export interface Contact { name: string; date: string; weight: number }

export interface RelationSources {
  /** feed companion 的 payload；null＝讀不到 */
  companion: unknown;
  /** companion_person_actions 的 contacted（updated_at 當聯絡日，台北日期）與 never */
  contacted: ReadonlyArray<{ name: string; date: string }>;
  never: ReadonlySet<string>;
  /** 昨天快照的核心圈名單；沒有＝空陣列 */
  previousCore: readonly string[];
}

export type CareState = "ok" | "due" | "overdue";
export interface CoreMember {
  name: string;
  /** 關係分（一位小數） */
  score: number;
  lastDate: string;
  daysSince: number;
  /** 自己的聯絡節奏（天） */
  gapDays: number;
  /** 0–1 */
  care: number;
  state: CareState;
}

export interface RelationResult {
  score: number | null;
  careScore: number | null;
  goodTimeScore: number | null;
  breadthScore: number | null;
  core: CoreMember[];
  /** 今天新進核心圈的人（昨天不在） */
  joined: string[];
  /** 今天掉出核心圈的人 */
  left: string[];
}

/** feed companion 的 socialDays → 逐人逐日互動（同一人同一天只算一次，取最大權重） */
export function contactsOf(companion: unknown, contacted: RelationSources["contacted"], today: string): Contact[] {
  const map = new Map<string, Contact>();
  const add = (name: string, date: string, weight: number) => {
    const n = name.trim();
    if (!n || !DATE.test(date) || date > today) return;
    const k = `${n}|${date}`;
    const prev = map.get(k);
    if (!prev || prev.weight < weight) map.set(k, { name: n, date, weight });
  };
  const days = (companion as { socialDays?: unknown } | null)?.socialDays;
  if (Array.isArray(days)) {
    for (const d of days as Array<{ date?: unknown; names?: unknown; types?: unknown }>) {
      if (typeof d?.date !== "string" || !Array.isArray(d.names)) continue;
      const t = d.types as { face_to_face?: number; call?: number } | undefined;
      const weight = !t ? 2 : (t.face_to_face ?? 0) > 0 ? 3 : (t.call ?? 0) > 0 ? 2 : 1;
      for (const n of d.names) if (typeof n === "string") add(n, d.date, weight);
    }
  }
  // 陪伴卡按「已聯絡」：沒有類型，當成通話等級
  for (const c of contacted) add(c.name, c.date, 2);
  return [...map.values()];
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** 照顧度：≤1.5g＝1，3.5g＝0，中間線性 */
export function careOf(daysSince: number, gap: number): number {
  return clamp(1 - (daysSince - 1.5 * gap) / (2 * gap), 0, 1);
}

export function computeRelation(src: RelationSources, today: string): RelationResult {
  const empty: RelationResult = { score: null, careScore: null, goodTimeScore: null, breadthScore: null, core: [], joined: [], left: [] };
  if (src.companion === null || src.companion === undefined) return empty;
  const t = dayNo(today);
  const contacts = contactsOf(src.companion, src.contacted, today).filter((c) => !src.never.has(c.name));

  const byPerson = new Map<string, Contact[]>();
  for (const c of contacts) {
    const list = byPerson.get(c.name) ?? [];
    list.push(c);
    byPerson.set(c.name, list);
  }

  const people = [...byPerson.entries()].map(([name, list]) => {
    list.sort((a, b) => (a.date < b.date ? -1 : 1));
    const months = new Set(list.filter((c) => t - dayNo(c.date) < MONTHS * 30).map((c) => Math.floor((t - dayNo(c.date)) / 30))).size;
    const decayed = list.reduce((s, c) => s + c.weight * 0.5 ** ((t - dayNo(c.date)) / PERSON_HALF_LIFE), 0);
    const score = decayed * (0.5 + 0.5 * Math.min(MONTHS, months) / MONTHS);
    return { name, list, score };
  }).sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1));

  const prev = new Set(src.previousCore);
  const core = people.filter((p, i) => p.score >= CORE_MIN_SCORE && (i < CORE_SIZE || (prev.has(p.name) && i < CORE_KEEP_RANK)));

  const members: CoreMember[] = core.map((p) => {
    const days = p.list.map((c) => dayNo(c.date));
    const gaps = days.slice(1).map((d, i) => d - days[i]!).filter((g) => g > 0);
    const gapDays = gaps.length === 0 ? SINGLE_CONTACT_GAP : Math.max(MIN_GAP_DAYS, Math.round(median(gaps)));
    const last = p.list[p.list.length - 1]!.date;
    const daysSince = t - dayNo(last);
    const care = careOf(daysSince, gapDays);
    const state: CareState = care >= 1 ? "ok" : care > 0.5 ? "due" : "overdue";
    return { name: p.name, score: round1(p.score), lastDate: last, daysSince, gapDays, care: Math.round(care * 100) / 100, state };
  });

  const coreNames = new Set(members.map((m) => m.name));
  const joined = src.previousCore.length === 0 ? [] : members.map((m) => m.name).filter((n) => !prev.has(n));
  const left = src.previousCore.filter((n) => !coreNames.has(n));

  // 廣度（退休模式才進分數）：近 14 天不同人數
  const recent = new Set(contacts.filter((c) => t - dayNo(c.date) < BREADTH_WINDOW).map((c) => c.name)).size;
  const breadthScore = roundHalfUp(100 * (1 - Math.exp(-recent / BREADTH_SCALE)));

  if (members.length === 0) return { ...empty, breadthScore, left };

  const careScore = roundHalfUp(100 * members.reduce((s, m) => s + m.care, 0) / members.length);
  const pool = contacts
    .filter((c) => coreNames.has(c.name))
    .reduce((s, c) => s + c.weight * 0.5 ** ((t - dayNo(c.date)) / GOOD_TIME_HALF_LIFE), 0);
  const goodTimeScore = roundHalfUp(100 * (1 - 0.5 ** (pool / GOOD_TIME_HALF_POOL)));
  const score = roundHalfUp(WEIGHTS.care * careScore + WEIGHTS.good * goodTimeScore + WEIGHTS.breadth * breadthScore);
  return { score, careScore, goodTimeScore, breadthScore, core: members, joined, left };
}

/** happiness_index_history.relation_core（jsonb）→ 名單；格式不對＝[] */
export function coreNamesOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
}
