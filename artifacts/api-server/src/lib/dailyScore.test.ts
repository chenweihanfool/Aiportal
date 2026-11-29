import { describe, expect, it } from "vitest";
import type { HermesIdea } from "@workspace/db";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { baselineOf, dayCounter, dayScoreOf, tasksByDateOf, INSIGHT_CAP, INSIGHT_DEEP_POINTS, RECONNECT_POINTS, SOCIAL_POINTS, WORK4_POINTS, WORK5_POINTS, WORKOUT_CAP, WORKOUT_POINTS, type DayCounts } from "./dailyScore";

const flat = (v: number, n = 28) => Array<number>(n).fill(v);
const counts = (over: Partial<DayCounts> = {}): DayCounts => ({ tasks: 0, ideasNew: 0, ideasDone: 0, social: 0, newPlaces: 0, tripDay: 0, workout: 0, reconnect: 0, work4: 0, work5: 0, insight: 0, insightDeep: 0, ...over });

describe("dayScoreOf", () => {
  it("80% 成果＋20% AI，與前端同一組例子", () => {
    expect(dayScoreOf(counts({ tasks: 4, ideasNew: 1 }), 60)).toMatchObject({ total: 67, achievement: 69, points: 5 });
  });
  it("實行算兩點；沒有 AI 自評只用成果分", () => {
    expect(dayScoreOf(counts({ ideasDone: 1 }), null)).toMatchObject({ points: 2, total: 37 });
  });
  it("生活面向：見人 2、新店每間 1、旅行 2、運動每項 1 上限 4，與前端同一組例子", () => {
    expect(dayScoreOf(counts({ social: 1, tripDay: 1, newPlaces: 1 }), null)).toMatchObject({ points: 5, total: 69 });
    expect([1, 2, 5].map((n) => dayScoreOf(counts({ workout: n }), null).points)).toEqual([1, 2, 4]);
    expect(dayScoreOf(counts({ social: 3 }), null).points).toBe(2);
  });
  it("作品 4★ 2／5★ 3、心得一天最多 4、久違重聯一天最多 2", () => {
    const p = (o: Partial<DayCounts>) => dayScoreOf(counts(o), null).points;
    expect(p({ work4: 1, work5: 1 })).toBe(5);
    expect([p({ insight: 1 }), p({ insightDeep: 1 }), p({ insight: 3, insightDeep: 2 })]).toEqual([1, 2, 4]);
    expect(p({ reconnect: 3 })).toBe(2);
  });
  it("常數與前端 dailyScore.ts 相同", () => {
    const src = readFileSync(resolve(__dirname, "../../../gis-portal/src/dailyScore.ts"), "utf8");
    for (const [name, v] of Object.entries({ SOCIAL_POINTS, WORKOUT_POINTS, WORKOUT_CAP, WORK4_POINTS, WORK5_POINTS, INSIGHT_DEEP_POINTS, INSIGHT_CAP, RECONNECT_POINTS })) expect(src, name).toContain(`export const ${name} = ${v}`);
  });
});

describe("dayCounter", () => {
  const idea = (bornAt: string, history: Array<{ status: string; at: string }>) => ({ bornAt, history }) as unknown as HermesIdea;
  it("bornAt 算新想法；只算第一次 done", () => {
    const at = dayCounter(
      [idea("2026-10-01T09:00:00+08:00", [{ status: "done", at: "2026-10-03T10:00:00+08:00" }, { status: "done", at: "2026-10-05T10:00:00+08:00" }])],
      new Map([["2026-10-03", 2]]),
    );
    expect(at("2026-10-01")).toEqual(counts({ ideasNew: 1 }));
    expect(at("2026-10-03")).toEqual(counts({ tasks: 2, ideasDone: 1 }));
    expect(at("2026-10-05").ideasDone).toBe(0);
  });
  it("生活項目：見人只算好好相處的核心圈（一般見人 0 點）、運動算項數、旅行一天算一次，新店每間算一次", () => {
    const at = dayCounter([], new Map(), new Map([["2026-10-03", { date: "2026-10-03", socialPeople: 3, socialNames: ["甲", "乙", "丙"], newPlaces: ["甲", "乙"], trip: "花蓮", workouts: ["深蹲", "臥推"], works: [{ title: "片", stars: 4 }, { title: "神作", stars: 5 }], insights: [{ text: "a", relation: "new" }, { text: "b", relation: "overturn" }], coreNames: ["甲"], reconnected: ["甲"] }]]));
    expect(at("2026-10-03")).toEqual(counts({ social: 1, newPlaces: 2, tripDay: 1, workout: 2, reconnect: 1, work4: 1, work5: 1, insight: 1, insightDeep: 1 }));
    expect(at("2026-10-04")).toEqual(counts());
  });
  it("回補想法的 done 是補登日，不算實行", () => {
    const at = dayCounter([{ ...idea("2026-01-01", [{ status: "done", at: "2026-10-09" }]), backfill: true }], new Map());
    expect(at("2026-10-09").ideasDone).toBe(0);
    expect(at("2026-01-01").ideasNew).toBe(1);
  });
  it("history 裡非 done 的狀態不算實行", () => {
    const at = dayCounter([idea("2026-10-01", [{ status: "doing", at: "2026-10-02" }])], new Map());
    expect(at("2026-10-02").ideasDone).toBe(0);
  });
});

describe("tasksByDateOf", () => {
  it("格式不對回 null，不是空的", () => {
    expect(tasksByDateOf(null)).toBeNull();
    expect(tasksByDateOf({ days: "x" })).toBeNull();
    expect(tasksByDateOf({ days: [{ date: "2026-10-01", count: 3 }] })?.get("2026-10-01")).toBe(3);
  });
});

describe("baselineOf（v4 起只給前端顯示，不再修正幸福指數）", () => {
  it("近 28 天平均", () => {
    expect(baselineOf(flat(50))).toBe(50);
    expect(baselineOf([40, 50, 60, 70, 80, 90, 100])).toBe(70);
  });
  it("不足 7 天＝null", () => {
    expect(baselineOf(flat(50, 6))).toBeNull();
  });
});
