import { describe, expect, it } from "vitest";
import { DIMENSION_KEYS, computeDimensionSeries, scoresOfRaws, type RawHistoryRow } from "./happinessDimensionHistory";

const row = (date: string, v: number | null): RawHistoryRow => ({
  date, lifeFreedomRaw: v, fitnessHabitRaw: v, calmRaw: v, mindRaw: v, travelRaw: v, socialRaw: v,
});

describe("scoresOfRaws", () => {
  it("面向分數就是公式分：clamp 0-100、四捨五入；null 仍是 null", () => {
    expect(scoresOfRaws({ lifeFreedom: 67.5, fitness: 120, calm: -3, mind: 74.4, social: null, travel: 72 }))
      .toEqual({ lifeFreedom: 68, fitness: 100, calm: 0, mind: 74, social: null, travel: 72 });
  });
});

describe("computeDimensionSeries", () => {
  it("長期維持同樣的水準，分數不會掉回中間（滾動排名的問題）", () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(`2026-11-${String(i + 1).padStart(2, "0")}`, 80));
    for (const s of computeDimensionSeries(rows, 30)) expect(s.components.fitness).toBe(80);
  });

  it("只回最後 returnCount 列；比資料多就全回；0 回空", () => {
    const rows = ["2026-11-01", "2026-11-02", "2026-11-03"].map((d, i) => row(d, i));
    expect(computeDimensionSeries(rows, 2).map((s) => s.date)).toEqual(["2026-11-02", "2026-11-03"]);
    expect(computeDimensionSeries(rows, 9)).toHaveLength(3);
    expect(computeDimensionSeries(rows, 0)).toEqual([]);
    expect(computeDimensionSeries([], 5)).toEqual([]);
  });

  it("v4 的列照用；舊公式的列：玩樂、關係、心智有重算值用重算的，沒有＝null", () => {
    const [v4, re, old] = computeDimensionSeries([
      { ...row("2026-11-30", 90), formula: "v4" },
      { ...row("2026-11-20", 90), v4Dims: { mind: 40.4, travel: 20, social: null } },
      row("2026-10-01", 90),
    ], 3);
    expect(v4!.components).toMatchObject({ mind: 90, social: 90, travel: 90 });
    expect(re!.components).toMatchObject({ mind: 40, social: null, travel: 20, fitness: 90 });
    expect(old!.components).toMatchObject({ mind: null, social: null, travel: null, calm: 90 });
  });

  it("v4 但心智已重算的列：用重算的心智", () => {
    const [s] = computeDimensionSeries([{ ...row("2026-12-20", 90), formula: "v4", v4Dims: { mind: 60.6, travel: 90, social: 90 } }], 1);
    expect(s!.components).toMatchObject({ mind: 61, travel: 90, social: 90, fitness: 90 });
  });

  it("每天六個 key 都在", () => {
    const [s] = computeDimensionSeries([row("2026-11-01", null)], 1);
    expect(Object.keys(s!.components).sort()).toEqual([...DIMENSION_KEYS].sort());
  });
});
