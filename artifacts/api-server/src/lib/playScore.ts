// 🎮 玩樂面向（幸福指數 v4，2026-11-29 起取代「旅遊生活」，面向 key 仍是 travel）。純函式，資料讀取在 playSource.ts。
// 使用者 2026-11-28：「沒有考慮娛樂 比如玩了一款好玩的遊戲 看了場好看的電影 可以大幅提高幸福度」
// →「旅遊能否擴充成娛樂 我不希望再增加面向」→「照你的權重調 開始做」。
//
// 體驗池：旅行、新店、作品（遊戲／電影／影集／書／展演）每一筆都是一個體驗，給點數後隨時間衰減（餘韻）：
//   旅行一天 4 點，半衰期 10 天；美食新店 1 點（收藏 2 點），5 天；作品 3★ 0.5／4★ 2／5★ 4，5 天（5★ 10 天）；1–2★ 0 點。
//   玩樂分＝100×(1−0.5^(池÷4))：池 1＝16、4＝50、6＝65、12＝88；有排定的未來行程、或想玩清單裡 30 天內上市的作品 +5（合計最多 5）。
// 放假（2026-12-30，使用者：「只要放假啥都不做娛樂值就會上升一些」）：週六、週日、國定假日（daysOff.ts）
//   一天加 0.5 點，那天池子只退上班日的三分之一（REST_FADE）：加的多半蓋過退的，放假日會升或持平。
//   原本放假完全不退，假一多分數就頂在 95 上下看不出起伏；使用者同日：「放假也慢慢退」「退三分之一」。
//   個人請假也算（使用者同日：「個人請假也算」）：整天等同放假一天，請幾小時就照比例加、照比例少退。日期來自 pf-cwh 摘要的 leaveDays。
// 好幸福來自少數很棒的體驗，所以看高峰不看次數：一款神作就能拉高好幾天，沒出門的日子也不會像舊公式那樣天天墊底。
import { clamp, roundHalfUp } from "./happinessIndex";
import { dayOffName } from "./daysOff";
import { hasControlChar } from "./inputGuards";
import type { DimensionToday } from "./todayItems";

export const PLAY_HALF_POOL = 4;
export const ANTICIPATION_POINTS = 5;
export const WISH_WINDOW_DAYS = 30;
export const TRIP_DAY = { points: 4, halfLife: 10 } as const;
export const FOOD_NEW = { points: 1, halfLife: 5 } as const;
export const FOOD_FAVORITE = { points: 2, halfLife: 5 } as const;
/** 作品星數 → 點數；1–2★＝0（不好玩不加分，也不扣） */
export const WORK_POINTS: Record<number, number> = { 1: 0, 2: 0, 3: 0.5, 4: 2, 5: 4 };
export const WORK_HALF_LIFE = 5;
export const WORK_TOP_HALF_LIFE = 10;
/** 列給前端看的近期體驗：衰減後還剩這麼多點才列 */
const LIST_MIN_REMAIN = 0.05;
const LIST_MAX = 30;

/** 放假一天；和其他體驗一樣上班日退一天份、放假日退 REST_FADE 天份 */
export const REST_DAY = { points: 0.5, halfLife: 5 } as const;
/** 放假那天退多少：上班日的三分之一 */
export const REST_FADE = 1 / 3;
/** 太久以前的日子衰減到可忽略，只看近這麼多天 */
const LOOKBACK_DAYS = 120;

export const WORK_KINDS = ["game", "movie", "series", "book", "show", "other"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

export interface PlayWork {
  date: string;
  title: string;
  kind: WorkKind;
  stars: number;
  /** manual＝入口網自己登記；diary＝HERMES 從日記萃取（feed works） */
  source: "manual" | "diary";
  /** manual 才有：play_works.id，前端刪除用 */
  id?: number;
}

export interface PlayTrip { start: string; end: string; title: string }
export interface PlayPlace { name: string; date: string; favorite: boolean }

export interface PlaySources {
  trips: readonly PlayTrip[] | null;
  places: readonly PlayPlace[] | null;
  works: readonly PlayWork[] | null;
  /** 想玩／想看清單（還沒玩的） */
  wishes?: ReadonlyArray<{ title: string; releaseDate: string | null }>;
  /** 個人請假，days 是那天請了幾天（0–1）；null＝pf-cwh 沒提供，只算週末與國定假日 */
  leave?: readonly LeaveDay[] | null;
}

export interface LeaveDay { date: string; days: number }

export type PlayEventKind = "trip" | "food" | "work";
export interface PlayEvent {
  date: string;
  kind: PlayEventKind;
  title: string;
  /** 作品才有 */
  workKind?: WorkKind;
  stars?: number;
  points: number;
  halfLife: number;
  /** 今天還剩幾點（一位小數） */
  remain: number;
}

export interface PlayRest {
  /** 今天放假就是名稱（週六、元旦、請假…），上班日 null */
  today: string | null;
  /** 今天放假加的點數；請半天就是一半 */
  todayPoints: number;
  /** 近期放假留下來的點數（一位小數），已含在體驗池裡 */
  remain: number;
}

export interface PlayResult {
  score: number | null;
  pool: number;
  anticipation: number;
  hasUpcomingTrip: boolean;
  /** 30 天內要上市的想玩作品 */
  upcomingWishes: string[];
  /** 今天 ▲ 的明細用 */
  today: DimensionToday;
  rest: PlayRest;
  /** 近期還有餘韻的體驗，新的在前（放假不列） */
  events: PlayEvent[];
}

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNo = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
const dateOf = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** 同日同名的鍵：去空白、不分大小寫 */
export const workKey = (w: { date: string; title: string }): string => `${w.date}|${w.title.replace(/\s+/g, "").toLowerCase()}`;

/** 同日同名視為同一筆；manual 優先 */
export function mergeWorks(manual: readonly PlayWork[], diary: readonly PlayWork[]): PlayWork[] {
  const key = workKey;
  const seen = new Set(manual.map(key));
  return [...manual, ...diary.filter((w) => !seen.has(key(w)))];
}

export function workPoints(stars: number): { points: number; halfLife: number } {
  const s = Math.round(clamp(stars, 1, 5));
  return { points: WORK_POINTS[s] ?? 0, halfLife: s >= 5 ? WORK_TOP_HALF_LIFE : WORK_HALF_LIFE };
}

/** closed＝日記說已經玩了或不想玩了；留著是為了讓同名的舊清單項目也一起離開 */
export interface WishItem { title: string; kind: WorkKind; releaseDate: string | null; since: string; closed?: boolean }

const titleKey = (t: string) => t.replace(/\s+/g, "").toLowerCase();

/** 想玩清單＝頁面時代的舊清單＋日記萃取的；同名以日記為準（上市日改了就跟著改），那天之後玩過的自動離開 */
export function mergeWishes<T extends WishItem>(manual: readonly T[], diary: readonly WishItem[], works: readonly PlayWork[]): Array<T | WishItem> {
  const fromDiary = new Set(diary.map((w) => titleKey(w.title)));
  const played = (w: WishItem) => works.some((k) => titleKey(k.title) === titleKey(w.title) && k.date >= w.since);
  return [...diary, ...manual.filter((w) => !fromDiary.has(titleKey(w.title)))].filter((w) => !w.closed && !played(w));
}

/** 從 today 往回，第 n 天前到今天之間退了幾天份（不含那天、含今天）：上班日 1、放假日 restFade，請半天各算一半 */
function fadeDaysSince(t: number, offOf: (day: number) => number, restFade: number): (day: number) => number {
  const counts = [0];
  return (day) => {
    for (let n = counts.length; n <= t - day; n++) counts.push(counts[n - 1]! + 1 - offOf(t - n + 1) * (1 - restFade));
    return counts[t - day]!;
  };
}

/** 全部來源都是 null（讀不到）＝分數 null；有來源但沒事件＝只剩放假與期待加分。
 *  rest=false＝2026-12-30 之前的算法（放假不加分、每天都退），只給歷史重算比差額用；要不算請假就不要給 leave。
 *  restFade=0＝7.7.2、7.7.3 的算法（放假完全不退），也只給歷史重算用 */
export function computePlay(src: PlaySources, today: string, opts: { rest?: boolean; restFade?: number } = {}): PlayResult {
  const t = dayNo(today);
  const raw: Array<Omit<PlayEvent, "remain">> = [];
  let hasUpcomingTrip = false;

  for (const trip of src.trips ?? []) {
    if (!DATE.test(trip.start) || !DATE.test(trip.end)) continue;
    if (trip.start > today) { hasUpcomingTrip = true; continue; }
    const from = dayNo(trip.start);
    const to = Math.min(dayNo(trip.end), t);
    // 太久以前的旅行天數衰減到可忽略，只看近 120 天，免得長途行程逐日展開太多
    for (let d = Math.max(from, t - LOOKBACK_DAYS); d <= to; d++) raw.push({ date: dateOf(d), kind: "trip", title: trip.title, ...TRIP_DAY });
  }
  for (const p of src.places ?? []) {
    if (!DATE.test(p.date) || p.date > today) continue;
    raw.push({ date: p.date, kind: "food", title: p.name, ...(p.favorite ? FOOD_FAVORITE : FOOD_NEW) });
  }
  for (const w of src.works ?? []) {
    if (!DATE.test(w.date) || w.date > today) continue;
    raw.push({ date: w.date, kind: "work", title: w.title, workKind: w.kind, stars: w.stars, ...workPoints(w.stars) });
  }

  const withRest = opts.rest !== false;
  const leave = new Map((src.leave ?? []).map((l) => [l.date, clamp(l.days, 0, 1)]));
  /** 那天有多少比例在放假：1＝整天，0＝上班 */
  const offOf = (day: number) => { const d = dateOf(day); return dayOffName(d) ? 1 : leave.get(d) ?? 0; };
  const fadeDays = fadeDaysSince(t, offOf, opts.restFade ?? REST_FADE);
  const remainOf = (day: number, e: { points: number; halfLife: number }) => e.points * 0.5 ** ((withRest ? fadeDays(day) : t - day) / e.halfLife);
  const events: PlayEvent[] = raw.map((e) => ({ ...e, remain: remainOf(dayNo(e.date), e) }));
  let restRemain = 0;
  if (withRest) for (let d = t - LOOKBACK_DAYS; d <= t; d++) restRemain += offOf(d) * remainOf(d, REST_DAY);
  const todayPoints = withRest ? REST_DAY.points * offOf(t) : 0;
  const restToday = todayPoints > 0 ? dayOffName(today) ?? "請假" : null;
  const pool = events.reduce((s, e) => s + e.remain, restRemain);
  const upcomingWishes = (src.wishes ?? [])
    .filter((w) => w.releaseDate !== null && DATE.test(w.releaseDate) && w.releaseDate > today && dayNo(w.releaseDate) - t <= WISH_WINDOW_DAYS)
    .map((w) => w.title);
  const anticipation = hasUpcomingTrip || upcomingWishes.length > 0 ? ANTICIPATION_POINTS : 0;
  // 沒推過遊記與美食、也沒有任何作品＝還沒有資料（不是 0 分）
  const allMissing = src.trips === null && src.places === null && (src.works === null || src.works.length === 0);
  const scoreOf = (p: number) => clamp(roundHalfUp(100 * (1 - 0.5 ** (p / PLAY_HALF_POOL))) + anticipation, 0, 100);
  const score = allMissing ? null : scoreOf(pool);
  const todays = events.filter((e) => e.date === today && e.remain > 0);
  const todayItems = [...todays.map((e) => ({ label: e.title, points: e.remain })), ...(restToday ? [{ label: restToday === "請假" ? restToday : `放假（${restToday}）`, points: todayPoints }] : [])];
  const todayPart: DimensionToday = {
    without: allMissing ? null : scoreOf(pool - todayItems.reduce((s, e) => s + e.points, 0)),
    events: todayItems,
  };

  const listed = events
    .filter((e) => e.remain >= LIST_MIN_REMAIN)
    .sort((a, b) => (a.date === b.date ? b.remain - a.remain : a.date < b.date ? 1 : -1))
    .slice(0, LIST_MAX)
    .map((e) => ({ ...e, remain: round1(e.remain) }));
  return { score, pool: round1(pool), anticipation, hasUpcomingTrip, upcomingWishes, today: todayPart, rest: { today: restToday, todayPoints: Math.round(todayPoints * 100) / 100, remain: round1(restRemain) }, events: listed };
}

const WORK_TITLE_MAX = 80;
const WORK_NOTE_MAX = 200;
export interface ParsedWorkBody { date: string; title: string; kind: WorkKind; stars: number; note: string | null }

function realDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
}

/** POST /api/play/works 的 body 驗證；回字串＝錯誤訊息（400）。date 不能晚於今天（台北） */
export function parseWorkBody(body: unknown, today: string): ParsedWorkBody | string {
  if (!body || typeof body !== "object") return "body 必須是物件";
  const b = body as Record<string, unknown>;
  const date = b["date"];
  if (typeof date !== "string" || !realDate(date)) return "date 必須是 YYYY-MM-DD";
  if (date > today) return "date 不能晚於今天";
  const title = typeof b["title"] === "string" ? b["title"].trim() : "";
  if (title.length < 1 || title.length > WORK_TITLE_MAX || hasControlChar(title)) return `title 必須是 1–${WORK_TITLE_MAX} 字，不能有控制字元`;
  const kind = b["kind"];
  if (typeof kind !== "string" || !(WORK_KINDS as readonly string[]).includes(kind)) return `kind 必須是 ${WORK_KINDS.join("、")}`;
  const stars = b["stars"];
  if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 1 || stars > 5) return "stars 必須是 1–5 的整數";
  const noteRaw = b["note"];
  let note: string | null = null;
  if (noteRaw !== undefined && noteRaw !== null) {
    if (typeof noteRaw !== "string" || noteRaw.length > WORK_NOTE_MAX || noteRaw.includes(String.fromCharCode(0))) return `note 最多 ${WORK_NOTE_MAX} 字`;
    note = noteRaw.trim() || null;
  }
  return { date, title, kind: kind as WorkKind, stars, note };
}

export interface ParsedWish { title: string; kind: WorkKind; releaseDate: string | null }

/** POST /api/play/wishes 的 body；回字串＝錯誤訊息 */
export function parseWishBody(body: unknown): ParsedWish | string {
  if (!body || typeof body !== "object") return "body 必須是物件";
  const b = body as Record<string, unknown>;
  const title = typeof b["title"] === "string" ? b["title"].trim() : "";
  if (title.length < 1 || title.length > WORK_TITLE_MAX || hasControlChar(title)) return `title 必須是 1–${WORK_TITLE_MAX} 字，不能有控制字元`;
  const kind = b["kind"];
  if (typeof kind !== "string" || !(WORK_KINDS as readonly string[]).includes(kind)) return `kind 必須是 ${WORK_KINDS.join("、")}`;
  const r = b["releaseDate"];
  if (r === undefined || r === null || r === "") return { title, kind: kind as WorkKind, releaseDate: null };
  if (typeof r !== "string" || !realDate(r)) return "releaseDate 必須是 YYYY-MM-DD";
  return { title, kind: kind as WorkKind, releaseDate: r };
}

/** pf-cwh 摘要的 leaveDays → 逐日請假；沒有這個欄位（舊版 pf-cwh 或沒設金鑰）回 null */
export function leaveOfSummary(data: unknown): LeaveDay[] | null {
  const items = (data as { leaveDays?: unknown } | null)?.leaveDays;
  if (!Array.isArray(items)) return null;
  return (items as Array<Record<string, unknown> | null>).flatMap((l) => {
    const date = l?.["date"], days = l?.["days"];
    return typeof date === "string" && DATE.test(date) && typeof days === "number" && days > 0 ? [{ date, days }] : [];
  });
}

/** feed works 的 payload → 作品清單；格式不對回 null（當成讀不到） */
export function worksOfFeed(payload: unknown): PlayWork[] | null {
  const items = (payload as { works?: unknown } | null)?.works;
  if (!Array.isArray(items)) return null;
  const out: PlayWork[] = [];
  for (const w of items as Array<Record<string, unknown>>) {
    if (typeof w?.["date"] !== "string" || !DATE.test(w["date"])) continue;
    if (typeof w["title"] !== "string" || !w["title"].trim()) continue;
    const kind = (WORK_KINDS as readonly string[]).includes(w["kind"] as string) ? (w["kind"] as WorkKind) : "other";
    if (typeof w["stars"] !== "number" || !Number.isInteger(w["stars"]) || w["stars"] < 1 || w["stars"] > 5) continue;
    out.push({ date: w["date"], title: w["title"].trim(), kind, stars: w["stars"], source: "diary" });
  }
  return out;
}

/** feed works 的 payload.wishes（選填，2026-12-23 起）；沒有＝空 */
export function wishesOfFeed(payload: unknown): WishItem[] {
  const items = (payload as { wishes?: unknown } | null)?.wishes;
  if (!Array.isArray(items)) return [];
  return (items as Array<Record<string, unknown>>).flatMap((w) => {
    if (typeof w?.["date"] !== "string" || !DATE.test(w["date"]) || typeof w["title"] !== "string" || !w["title"].trim()) return [];
    const kind = (WORK_KINDS as readonly string[]).includes(w["kind"] as string) ? (w["kind"] as WorkKind) : "other";
    const r = w["releaseDate"];
    return [{ title: w["title"].trim(), kind, releaseDate: typeof r === "string" && DATE.test(r) ? r : null, since: w["date"], ...(w["closed"] === true ? { closed: true } : {}) }];
  });
}
