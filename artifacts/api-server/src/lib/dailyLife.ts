// 每日評分的生活面向：見家人朋友、去新店、旅行、運動。純函式，資料庫讀取在 dailyScoreSource.ts。
// 使用者 2026-10-30 選點數「見人 2、新店 1、旅行 2、運動 2」；旅行或陪家人的日子沒有任務與想法，只算工作成果會偏低。
// 逐日資料只在這裡算一次：日分修正直接用，前端（時間軸、日報）讀 GET /api/daily-life，點數才各自換算。
import { isSelfPerson, selfCount } from "./selfPerson";
import type { HermesPlace, HermesTrip } from "@workspace/db";

/** 往回算幾天；社交紀錄只有近 120 天（feed companion），更早的日子見人算 0 */
export const LIFE_WINDOW_DAYS = 400;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface LifeDay {
  date: string;
  /** 當天互動的家人朋友人數（同事不算，推送端已排除） */
  socialPeople: number;
  /** 當天互動的人名（推送端 2026-11 起提供；舊資料沒有＝[]）；去空白、去重、最多 20 個 */
  socialNames: string[];
  newPlaces: string[];
  trip: string | null;
  workouts: string[];
  /** 當天玩過／看過的 4★ 以上作品 */
  works: Array<{ title: string; stars: number }>;
  /** 當天的心得 */
  insights: Array<{ text: string; relation: string }>;
  /** 當天好好相處的核心圈成員（日常成員要有品質才算） */
  coreNames: string[];
  /** 當天久違重聯的人 */
  reconnected: string[];
}

export interface LifeSources {
  /** feed companion 的 payload */
  companion: unknown;
  places: readonly HermesPlace[];
  trips: readonly HermesTrip[];
  /** FitnessForge /api/public/summary 的 workoutDays */
  workoutDays: unknown;
  works?: ReadonlyArray<{ date: string; title: string; stars: number }>;
  insights?: ReadonlyArray<{ date: string; relation: string; text: string }>;
  coreDays?: ReadonlyArray<{ date: string; name: string; reconnect: boolean }>;
}

const shiftDate = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** 人名只收字串，去空白後非空、去重保序，最多 20 個；缺漏或格式不對＝[] */
const SOCIAL_NAMES_MAX = 20;
const namesOf = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== "string") continue;
    const name = x.trim();
    if (!name || out.includes(name)) continue;
    out.push(name);
    if (out.length === SOCIAL_NAMES_MAX) break;
  }
  return out;
};

/** 日期對當天的生活項目；只列視窗內、不晚於今天、有東西的日子。來源缺或格式不對就略過那一項（前後天一樣缺，修正不會偏） */
export function lifeDaysOf(src: LifeSources, today: string): Map<string, LifeDay> {
  const from = shiftDate(today, -LIFE_WINDOW_DAYS);
  const out = new Map<string, LifeDay>();
  const dayOf = (date: string): LifeDay | null => {
    if (!DATE.test(date) || date < from || date > today) return null;
    let d = out.get(date);
    if (!d) out.set(date, (d = { date, socialPeople: 0, socialNames: [], newPlaces: [], trip: null, workouts: [], works: [], insights: [], coreNames: [], reconnected: [] }));
    return d;
  };

  const social = (src.companion as { socialDays?: unknown } | null)?.socialDays;
  if (Array.isArray(social)) {
    for (const s of social as Array<{ date?: unknown; people?: unknown; names?: unknown }>) {
      if (typeof s?.date !== "string" || typeof s.people !== "number" || s.people <= 0) continue;
      const names = namesOf(s.names);
      const others = names.filter((n) => !isSelfPerson(n));
      const people = Math.max(others.length, s.people - selfCount(names));
      if (people <= 0) continue;
      const d = dayOf(s.date);
      if (d) {
        d.socialPeople = people;
        d.socialNames = others;
      }
    }
  }

  for (const p of src.places) {
    if (p.kind !== "food" || (p.status !== "visited" && p.status !== "favorite") || !p.visitedAt) continue;
    dayOf(p.visitedAt)?.newPlaces.push(p.name);
  }

  for (const t of src.trips) {
    if (t.status === "planned") continue;
    const end = t.end < today ? t.end : today;
    for (let date = t.start < from ? from : t.start; date <= end; date = shiftDate(date, 1)) {
      const d = dayOf(date);
      if (d) d.trip ??= t.name;
    }
  }

  if (Array.isArray(src.workoutDays)) {
    for (const w of src.workoutDays as Array<{ date?: unknown; exercises?: unknown }>) {
      if (typeof w?.date !== "string" || !Array.isArray(w.exercises) || w.exercises.length === 0) continue;
      const d = dayOf(w.date);
      // 同一動作記兩筆只算 1 項：去空白後非空、去重保序
      if (d) d.workouts = [...new Set(w.exercises.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))];
    }
  }
  for (const w of src.works ?? []) if (w.stars >= 4) dayOf(w.date)?.works.push({ title: w.title, stars: w.stars });
  for (const x of src.insights ?? []) dayOf(x.date)?.insights.push({ text: x.text, relation: x.relation });
  for (const c of src.coreDays ?? []) {
    const d = dayOf(c.date);
    if (!d) continue;
    if (!d.coreNames.includes(c.name)) d.coreNames.push(c.name);
    if (c.reconnect && !d.reconnected.includes(c.name)) d.reconnected.push(c.name);
  }
  return out;
}
