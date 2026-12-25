// 🤝 關係面向（幸福指數 v4，取代「社交指標」，面向 key 仍是 social）。純函式，資料讀取在 relationSource.ts。規格 docs/hhi-v4-spec.md §D。
// 使用者 2026-11-28：「社交目前在有工作的時候其實沒啥意義」「核心圈由系統設計公式算出來 或自行長出來」；
// 2026-11-29：「同事下班互動也排除 那幾乎就沒有社交了 這個要改」→「看性質算」。
//
// 互動日權重＝類型（見面 3、通話 2、訊息 1）× 性質（社交 1、難判 0.5、公事 0）× 品質（深聊／吃飯出遊／互相幫忙 2、其他 1），同人同日取最大。
//   每人關係分＝Σ 權重×0.5^(天數÷90)×(0.5＋0.5×有互動月數÷有資料月數) ＋ 認識多久（每年 1，最多 1）
//   核心圈：關係分 ≥2.5 且排前 12 可進；已在圈內的人連續 60 天掉出前 18（或低於門檻）才移出，所以總數可能略多於 12。
//   釘選＝一定在圈內；移出／不再提醒＝不進圈；日常（同住）＝在圈內但不算照顧率，好時光只算有品質的互動（使用者 2026-11-29「照建議改」：不然天天見面會讓好時光固定滿分）。
//   照顧率：每人自己的節奏 g＝互動間隔中位數（至少 7 天；只有一次＝30 天）；≤1.5g 滿分，線性降到 3.5g 歸零。
//   好時光：核心圈互動權重（久違重聯另加 2），半衰期 7 天，100×(1−0.5^(池÷6))。
//   親密：每天 9 點直接加進好時光的池（不跟同日的互動取最大），同樣半衰期 7 天；不影響核心圈與照顧率。
//   來源是日記萃取的 relationDays（quality=intimate，2026-12-23 起）與舊的 relation_near 表，同一天只算一次。
//   關係分＝0.6×照顧率＋0.4×好時光；退休模式 0.45＋0.25＋0.3×廣度。圈內全是日常時，照顧率不計、權重歸其他項。
// 已知限制：只看得到日記寫到的互動（加上 6.2 以前在頁面登記過的舊資料）。
import { isSelfPerson } from "./selfPerson";
import { clamp, roundHalfUp } from "./happinessIndex";
import { hasControlChar } from "./inputGuards";

export const PERSON_HALF_LIFE = 90;
export const CORE_MIN_SCORE = 2.5;
export const CORE_SIZE = 12;
export const CORE_KEEP_RANK = 18;
export const CORE_OUT_DAYS = 60;
export const MIN_GAP_DAYS = 7;
export const SINGLE_CONTACT_GAP = 30;
export const GOOD_TIME_HALF_LIFE = 7;
export const GOOD_TIME_HALF_POOL = 6;
export const RECONNECT_MIN_DAYS = 30;
export const RECONNECT_POINTS = 2;
/** 親密一天的點數（使用者 2026-12-23 選 9；吃飯出遊是 6） */
export const NEAR_POINTS = 9;
export const TENURE_MAX = 1;
export const WORK_WEIGHTS = { care: 0.6, good: 0.4, breadth: 0 } as const;
export const RETIRED_WEIGHTS = { care: 0.45, good: 0.25, breadth: 0.3 } as const;
const WINDOW_DAYS = 365;
const BREADTH_WINDOW = 14;
const BREADTH_SCALE = 4;

export const CONTACT_TYPES = ["face_to_face", "call", "text"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];
export const QUALITIES = ["deep", "together", "help", "none"] as const;
export type Quality = (typeof QUALITIES)[number];
/** relationDays 專用：親密不當一般互動，只加好時光（見 nearDaysOf） */
export const INTIMATE = "intimate";
const TYPE_POINTS: Record<ContactType, number> = { face_to_face: 3, call: 2, text: 1 };
const NATURE_FACTOR: Record<string, number> = { social: 1, mixed: 0.5, work: 0 };
const QUALITY_FACTOR = 2;

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNo = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** 一個人某天的互動（已合併成一天一筆） */
export interface Contact { name: string; date: string; weight: number; quality: Quality }
export interface Mark { pinned: boolean; daily: boolean; removed: boolean }
export interface CoreState { name: string; outDays: number }
export interface ManualContact { name: string; date: string; type: ContactType; quality: Quality }

export interface RelationSources {
  /** feed companion 的 payload；null＝讀不到 */
  companion: unknown;
  /** 快速登記 */
  manual?: readonly ManualContact[];
  /** 陪伴卡「已聯絡」 */
  contacted?: ReadonlyArray<{ name: string; date: string }>;
  /** 舊的親近登記日期（relation_near 表） */
  near?: readonly string[];
  marks?: ReadonlyMap<string, Mark>;
  /** 陪伴卡「不再提醒」 */
  never?: ReadonlySet<string>;
  /** 前一筆快照的核心圈；null＝沒有前一筆（第一天不列新進） */
  previousCore?: { date: string; core: readonly CoreState[] } | null;
  /** 人名 → 首次進知識庫的時間 */
  firstSeen?: Readonly<Record<string, string>>;
  retired?: boolean;
  /** 不算這一天的互動（今天 ▲ 的明細用） */
  excludeDate?: string;
}

export type CareState = "ok" | "due" | "overdue" | "daily";
export interface CoreMember {
  name: string;
  score: number;
  lastDate: string | null;
  daysSince: number | null;
  gapDays: number;
  /** 0–1；日常＝null（不算照顧率） */
  care: number | null;
  state: CareState;
  pinned: boolean;
  daily: boolean;
  /** 連續掉出前 18 的天數 */
  outDays: number;
}
export interface RelationResult {
  score: number | null;
  careScore: number | null;
  goodTimeScore: number | null;
  breadthScore: number | null;
  retired: boolean;
  core: CoreMember[];
  joined: string[];
  left: string[];
  /** 今天久違重聯的人 */
  reconnected: string[];
  /** 還沒進圈、關係分最高的人（快速登記的選單用） */
  others: string[];
}

const has = <T extends string>(xs: readonly T[], v: unknown): v is T => (xs as readonly unknown[]).includes(v);

/** 資料最早的一天（規律性的分母用） */
export function relationSinceOf(companion: unknown): string | null {
  const s = (companion as { relationSince?: unknown } | null)?.relationSince;
  return typeof s === "string" && DATE.test(s) ? s : null;
}

/** 各來源 → 一人一天一筆（權重取最大；品質取權重最大那筆的）。today 之後與視窗外的不收。 */
export function contactsOf(src: Pick<RelationSources, "companion" | "manual" | "contacted">, today: string): Contact[] {
  const map = new Map<string, Contact>();
  const t = dayNo(today);
  const add = (rawName: string, date: string, weight: number, quality: Quality) => {
    const name = rawName.trim();
    if (!name || isSelfPerson(name) || !DATE.test(date) || date > today || t - dayNo(date) > WINDOW_DAYS || weight <= 0) return;
    const k = `${name}|${date}`;
    const prev = map.get(k);
    if (!prev || prev.weight < weight) map.set(k, { name, date, weight, quality });
  };
  const c = src.companion as { relationDays?: unknown; socialDays?: unknown } | null;
  if (Array.isArray(c?.relationDays)) {
    for (const r of c.relationDays as Array<Record<string, unknown>>) {
      if (typeof r?.["name"] !== "string" || typeof r["date"] !== "string" || !has(CONTACT_TYPES, r["type"])) continue;
      if (r["quality"] === INTIMATE) continue; // 另由 nearDaysOf 計入
      const quality = has(QUALITIES, r["quality"]) ? r["quality"] : "none";
      add(r["name"], r["date"], TYPE_POINTS[r["type"]] * (NATURE_FACTOR[String(r["nature"])] ?? 0) * (quality === "none" ? 1 : QUALITY_FACTOR), quality);
    }
  } else if (Array.isArray(c?.socialDays)) {
    // 推送端還沒更新：退回舊欄位（已排除同事；同一天的人共用當天最高類型）
    for (const d of c.socialDays as Array<{ date?: unknown; names?: unknown; types?: { face_to_face?: number; call?: number } }>) {
      if (typeof d?.date !== "string" || !Array.isArray(d.names)) continue;
      const w = !d.types ? 2 : (d.types.face_to_face ?? 0) > 0 ? 3 : (d.types.call ?? 0) > 0 ? 2 : 1;
      for (const n of d.names) if (typeof n === "string") add(n, d.date, w, "none");
    }
  }
  for (const m of src.manual ?? []) add(m.name, m.date, TYPE_POINTS[m.type] * (m.quality === "none" ? 1 : QUALITY_FACTOR), m.quality);
  for (const a of src.contacted ?? []) add(a.name, a.date, TYPE_POINTS.call, "none");
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name < b.name ? -1 : 1));
}

/** 親密的日子：日記萃取與舊登記聯集，一天一次 */
export function nearDaysOf(src: Pick<RelationSources, "companion" | "near">): Set<string> {
  const days = new Set((src.near ?? []).filter((d) => DATE.test(d)));
  const rows = (src.companion as { relationDays?: unknown } | null)?.relationDays;
  if (Array.isArray(rows)) for (const r of rows as Array<Record<string, unknown>>) if (r?.["quality"] === INTIMATE && typeof r["date"] === "string" && DATE.test(r["date"])) days.add(r["date"]);
  return days;
}

function gapOf(days: readonly number[]): number {
  const gaps = days.slice(1).map((d, i) => d - days[i]!).filter((g) => g > 0).sort((a, b) => a - b);
  if (gaps.length === 0) return SINGLE_CONTACT_GAP;
  const m = gaps.length >> 1;
  return Math.max(MIN_GAP_DAYS, Math.round(gaps.length % 2 ? gaps[m]! : (gaps[m - 1]! + gaps[m]!) / 2));
}

export function careOf(daysSince: number, gap: number): number {
  return clamp(1 - (daysSince - 1.5 * gap) / (2 * gap), 0, 1);
}

/** 這個人哪幾天算久違重聯：距上次 ≥ max(30 天, 3×當時的節奏)，節奏只看那天以前的互動 */
export function reconnectDays(dates: readonly string[]): string[] {
  const days = dates.map(dayNo);
  return dates.filter((_, i) => i > 0 && days[i]! - days[i - 1]! >= Math.max(RECONNECT_MIN_DAYS, 3 * gapOf(days.slice(0, i))));
}

export function computeRelation(src: RelationSources, today: string): RelationResult {
  const retired = src.retired === true;
  const empty: RelationResult = { score: null, careScore: null, goodTimeScore: null, breadthScore: null, retired, core: [], joined: [], left: [], reconnected: [], others: [] };
  if (src.companion === null || src.companion === undefined) return empty;
  const t = dayNo(today);
  const marks = src.marks ?? new Map<string, Mark>();
  const blocked = (n: string) => !marks.get(n)?.pinned && (marks.get(n)?.removed === true || src.never?.has(n) === true);
  const contacts = contactsOf(src, today).filter((c) => !blocked(c.name) && c.date !== src.excludeDate);

  const by = new Map<string, Contact[]>();
  for (const c of contacts) by.set(c.name, [...(by.get(c.name) ?? []), c]);
  // 釘選但沒有紀錄的人也要在圈內（照顧率＝0，提醒去聯絡）
  for (const [n, m] of marks) if (m.pinned && !isSelfPerson(n) && !by.has(n)) by.set(n, []);

  const firstDate = relationSinceOf(src.companion) ?? contacts[0]?.date ?? today;
  const availMonths = clamp(Math.ceil((t - dayNo(firstDate) + 1) / 30), 1, 12);

  const people = [...by.entries()].map(([name, list]) => {
    const months = new Set(list.map((c) => Math.floor((t - dayNo(c.date)) / 30)).filter((x) => x < availMonths)).size;
    const decayed = list.reduce((s, c) => s + c.weight * 0.5 ** ((t - dayNo(c.date)) / PERSON_HALF_LIFE), 0);
    const seen = Date.parse(src.firstSeen?.[name] ?? "");
    const tenure = list.length > 0 && Number.isFinite(seen) ? clamp((t * DAY_MS - seen) / (365 * DAY_MS), 0, TENURE_MAX) : 0;
    return { name, list, score: decayed * (0.5 + (0.5 * months) / availMonths) + tenure };
  }).sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1));

  const prevCore = src.previousCore ?? null;
  const prev = new Map((prevCore?.core ?? []).map((c) => [c.name, c.outDays]));
  const elapsed = prevCore ? Math.max(0, t - dayNo(prevCore.date)) : 0;
  const core = people.flatMap((p, i) => {
    const mark = marks.get(p.name);
    const good = p.score >= CORE_MIN_SCORE;
    const out = good && i < CORE_KEEP_RANK ? 0 : (prev.get(p.name) ?? 0) + elapsed;
    const inside = mark?.pinned === true || (good && i < CORE_SIZE) || (prev.has(p.name) && out < CORE_OUT_DAYS);
    return inside ? [{ ...p, out, mark }] : [];
  });

  const members: CoreMember[] = core.map((p) => {
    const days = p.list.map((c) => dayNo(c.date));
    const gapDays = gapOf(days);
    const last = p.list[p.list.length - 1]?.date ?? null;
    const daysSince = last === null ? null : t - dayNo(last);
    const daily = p.mark?.daily === true;
    const care = daily ? null : daysSince === null ? 0 : careOf(daysSince, gapDays);
    const state: CareState = care === null ? "daily" : care >= 1 ? "ok" : care > 0.5 ? "due" : "overdue";
    return { name: p.name, score: round1(p.score), lastDate: last, daysSince, gapDays, care: care === null ? null : Math.round(care * 100) / 100, state, pinned: p.mark?.pinned === true, daily, outDays: p.out };
  });

  const names = new Set(members.map((m) => m.name));
  const joined = prevCore ? members.map((m) => m.name).filter((n) => !prev.has(n)) : [];
  const left = [...prev.keys()].filter((n) => !names.has(n));
  const others = people.filter((p) => !names.has(p.name) && p.list.length > 0).slice(0, 30).map((p) => p.name);

  const recent = new Set(contacts.filter((c) => t - dayNo(c.date) < BREADTH_WINDOW).map((c) => c.name)).size;
  const breadthScore = roundHalfUp(100 * (1 - Math.exp(-recent / BREADTH_SCALE)));
  if (members.length === 0) return { ...empty, breadthScore, left, others };

  let pool = 0;
  const reconnected: string[] = [];
  for (const p of core) {
    for (const c of p.list) if (p.mark?.daily !== true || c.quality !== "none") pool += c.weight * 0.5 ** ((t - dayNo(c.date)) / GOOD_TIME_HALF_LIFE);
    for (const d of reconnectDays(p.list.map((c) => c.date))) {
      pool += RECONNECT_POINTS * 0.5 ** ((t - dayNo(d)) / GOOD_TIME_HALF_LIFE);
      if (d === today) reconnected.push(p.name);
    }
  }
  for (const d of nearDaysOf(src)) {
    const ago = t - dayNo(d);
    if (ago >= 0 && ago <= WINDOW_DAYS && d !== src.excludeDate) pool += NEAR_POINTS * 0.5 ** (ago / GOOD_TIME_HALF_LIFE);
  }
  const goodTimeScore = roundHalfUp(100 * (1 - 0.5 ** (pool / GOOD_TIME_HALF_POOL)));
  const cared = members.filter((m) => m.care !== null);
  const careScore = cared.length === 0 ? null : roundHalfUp((100 * cared.reduce((s, m) => s + m.care!, 0)) / cared.length);
  const w = retired ? RETIRED_WEIGHTS : WORK_WEIGHTS;
  const parts: Array<[number, number]> = [[goodTimeScore, w.good], [breadthScore, w.breadth]];
  if (careScore !== null) parts.push([careScore, w.care]);
  const score = roundHalfUp(parts.reduce((s, [v, x]) => s + v * x, 0) / parts.reduce((s, [, x]) => s + x, 0));
  return { score, careScore, goodTimeScore, breadthScore, retired, core: members, joined, left, reconnected, others };
}

/** 核心圈成員「好好相處」的日子（今日活動量用）：日常成員要有品質才算；reconnect＝那天是久違重聯 */
export function coreDaysOf(src: RelationSources, core: readonly CoreMember[], today: string): Array<{ date: string; name: string; reconnect: boolean }> {
  const daily = new Map(core.map((m) => [m.name, m.daily]));
  const by = new Map<string, Contact[]>();
  for (const c of contactsOf(src, today)) if (daily.has(c.name)) by.set(c.name, [...(by.get(c.name) ?? []), c]);
  return [...by.entries()].flatMap(([name, list]) => {
    const back = new Set(reconnectDays(list.map((c) => c.date)));
    return list.filter((c) => !daily.get(name) || c.quality !== "none").map((c) => ({ date: c.date, name, reconnect: back.has(c.date) }));
  });
}

/** happiness_index_history.relation_core（jsonb）→ 核心圈狀態；格式不對的略過 */
export function coreStatesOf(raw: unknown): CoreState[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const name = (x as { name?: unknown } | null)?.name;
    const out = (x as { outDays?: unknown } | null)?.outDays;
    return typeof name === "string" && name ? [{ name, outDays: typeof out === "number" && out >= 0 ? out : 0 }] : [];
  });
}

const NAME_MAX = 60;
const realDate = (s: unknown): s is string => typeof s === "string" && DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** POST /api/relation/contacts 的 body；回字串＝錯誤訊息 */
export function parseContactBody(body: unknown, today: string): ManualContact | string {
  if (!body || typeof body !== "object") return "body 必須是物件";
  const b = body as Record<string, unknown>;
  if (!realDate(b["date"])) return "date 必須是 YYYY-MM-DD";
  if (b["date"] > today) return "date 不能晚於今天";
  const name = typeof b["name"] === "string" ? b["name"].trim() : "";
  if (name.length < 1 || name.length > NAME_MAX || hasControlChar(name)) return `name 必須是 1–${NAME_MAX} 字，不能有控制字元`;
  if (!has(CONTACT_TYPES, b["type"])) return `type 必須是 ${CONTACT_TYPES.join("、")}`;
  const quality = b["quality"] ?? "none";
  if (!has(QUALITIES, quality)) return `quality 必須是 ${QUALITIES.join("、")}`;
  return { date: b["date"], name, type: b["type"], quality };
}

/** POST /api/relation/near 的 body：只收今天或昨天；回 { date } 或錯誤訊息 */
export function parseNearBody(body: unknown, today: string): { date: string } | string {
  const date = (body as { date?: unknown } | null | undefined)?.date;
  if (!realDate(date)) return "date 必須是 YYYY-MM-DD";
  const ago = dayNo(today) - dayNo(date);
  return ago === 0 || ago === 1 ? { date } : "只能登記今天或昨天";
}

/** PUT /api/relation/marks/:name 的 body：三個布林，沒帶的＝false；釘選與移出互斥 */
export function parseMarkBody(body: unknown): Mark | string {
  if (!body || typeof body !== "object") return "body 必須是物件";
  const b = body as Record<string, unknown>;
  for (const k of ["pinned", "daily", "removed"]) if (b[k] !== undefined && typeof b[k] !== "boolean") return `${k} 必須是布林`;
  const m = { pinned: b["pinned"] === true, daily: b["daily"] === true, removed: b["removed"] === true };
  return m.pinned && m.removed ? "釘選與移出不能同時開" : m;
}
