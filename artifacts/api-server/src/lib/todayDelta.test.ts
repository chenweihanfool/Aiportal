import { describe, expect, it } from "vitest";
import { compatibleConfigVersions, computeHappinessComponents, getHappinessConfigVersion } from "./happinessIndex";
import { retiredOf, toggleRetired } from "./portalSettings";
import { comparableOf, todayDeltaOf } from "./summarySources";
import { todayItemsOf } from "./todayItems";

const result = computeHappinessComponents({ lifeFreedomScore: 60, fitnessHabitScore: 60, busynessScore: 40, mindScore: 60, travelScore: 68, socialScore: null });
const dims = { lifeFreedom: 60, fitness: null, calm: 60, mind: 62, travel: 60, social: 50 };
const row = { date: "2026-11-30", displayedScore: 70, configVersion: "v", v4Score: null, v4Dims: null, lifeFreedomRaw: 60, fitnessHabitRaw: null, calmRaw: 60, mindRaw: 62, travelRaw: 60, socialRaw: 50 };
const sum = (xs: Array<{ value: number }>) => Math.round(xs.reduce((s, x) => s + x.value, 0) * 10) / 10;

describe("comparableOf", () => {
  it("同版公式用當天分數；舊公式有重算值就用重算的；沒有＝null", () => {
    expect(comparableOf(row, "v")).toEqual({ date: "2026-11-30", score: 70, dims });
    expect(comparableOf(row, "new")).toBeNull();
    expect(comparableOf({ ...row, v4Score: 66, v4Dims: { travel: 20.4, mind: null } }, "new")).toEqual({
      date: "2026-11-30", score: 66, dims: { lifeFreedom: null, fitness: null, calm: null, mind: null, travel: 20, social: null },
    });
    expect(comparableOf(null, "v")).toBeNull();
  });
  it("心智換算法之前的列：沒重算＝不比，重算過就用重算的", () => {
    expect(compatibleConfigVersions()).toEqual([]);
    const old = { ...row, configVersion: "6075d7056e33" };
    expect(comparableOf(old, getHappinessConfigVersion(), compatibleConfigVersions())).toBeNull();
    expect(comparableOf({ ...old, v4Score: 68, v4Dims: { ...dims, mind: 55 } }, getHappinessConfigVersion(), compatibleConfigVersions())).toMatchObject({ score: 68, dims: { mind: 55, travel: 60 } });
  });
});

describe("todayDeltaOf", () => {
  it("總分差、各面向差、明細加總等於總分差", () => {
    const t = todayDeltaOf(73, result, { date: "2026-11-30", score: 70, dims })!;
    expect(t).toMatchObject({ since: "2026-11-30", previous: 70, delta: 3, components: { lifeFreedom: 0, calm: 0, mind: -2, travel: 8 } });
    expect(sum(t.items)).toBe(3);
    expect(todayDeltaOf(73, result, null)).toBeNull();
  });
});

describe("todayItemsOf", () => {
  const w = { lifeFreedom: 0.172, fitness: 0.124, calm: 0.104, mind: 0.214, social: 0.172, travel: 0.214 };
  const all = (v: number) => ({ lifeFreedom: v, fitness: v, calm: v, mind: v, social: v, travel: v });
  it("把玩樂的上升拆成今天的事與餘韻消退，加總對得上", () => {
    const items = todayItemsOf({
      delta: 4, now: { ...all(60), travel: 80 }, previous: all(60), weights: w, weakestLinkWeight: 0.15,
      parts: { travel: { without: 55, events: [{ label: "神作", points: 4 }, { label: "新店", points: 1 }] } },
    });
    // 0.85×0.214×(80−55)＝4.55 → 4：1 分攤；餘韻 0.85×0.214×(55−60)＝−0.9
    expect(items.find((i) => i.label === "神作")!.value).toBe(3.6);
    expect(items.find((i) => i.label === "新店")!.value).toBe(0.9);
    expect(items.find((i) => i.label === "玩樂：餘韻消退")!.value).toBe(-0.9);
    expect(sum(items)).toBe(4);
  });
  it("最弱面向變化另列；缺資料的面向不列，差額收進其他", () => {
    const items = todayItemsOf({ delta: 5, now: { ...all(60), social: null, calm: 40 }, previous: { ...all(60), calm: 30 }, weights: w, weakestLinkWeight: 0.15 });
    expect(items.find((i) => i.label === "最弱面向修正")!.value).toBe(1.5);
    expect(items.some((i) => i.dim === "social")).toBe(false);
    expect(sum(items)).toBe(5);
  });
  it("完全沒有可比的面向：整個差額在其他", () => {
    expect(todayItemsOf({ delta: 2, now: { ...all(1), ...dims, travel: null } as never, previous: { lifeFreedom: null, fitness: null, calm: null, mind: null, social: null, travel: null }, weights: w, weakestLinkWeight: 0.15 })).toEqual([{ dim: null, label: "其他（四捨五入、資料增減）", value: 2 }]);
  });
});

describe("退休模式", () => {
  it("切換記日期；同一天來回只留最後一次；沒變就不記；壞資料當沒退休", () => {
    const off = retiredOf(null);
    expect(off).toEqual({ on: false, since: null, log: [] });
    const on = toggleRetired(off, true, "2040-01-01");
    expect(on).toEqual({ on: true, since: "2040-01-01", log: [{ date: "2040-01-01", on: true }] });
    expect(toggleRetired(on, true, "2040-02-01")).toBe(on);
    expect(toggleRetired(on, false, "2040-01-01").log).toEqual([{ date: "2040-01-01", on: false }]);
    expect(retiredOf({ on: "yes", log: "x" }).on).toBe(false);
  });
});
