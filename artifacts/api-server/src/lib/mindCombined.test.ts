import { describe, expect, it } from "vitest";
import { combineMind, computeInsightsMind, pickLatestReport } from "./mindCombined";

describe("combineMind", () => {
  it("v4：想法 50%＋心得 30%＋日報 20%", () => {
    expect(combineMind(100, 50, 50)).toBe(75);
    expect(combineMind(62.4, 40, 30)).toBe(48.2);
  });
  it("缺心得或日報就把其餘權重重新正規化", () => {
    expect(combineMind(100, 65)).toBe(90); // (50+13)/0.7
    expect(combineMind(100, null, 30)).toBe(73.8); // (50+9)/0.8
  });
  it("falls back to the ideas score when there is no report score", () => {
    expect(combineMind(88.25, null)).toBe(88.3);
  });
  it("is null without an ideas score (ideas is the main component)", () => {
    expect(combineMind(null, 70)).toBeNull();
    expect(combineMind(Number.NaN, 70)).toBeNull();
  });
});

describe("pickLatestReport", () => {
  const s = (total: number) => ({ total, parts: [] });
  it("prefers today's report, then yesterday's", () => {
    expect(pickLatestReport(new Map([["2026-10-10", s(70)], ["2026-10-09", s(50)]]), "2026-10-10", "2026-10-09")).toMatchObject({ date: "2026-10-10", total: 70 });
    expect(pickLatestReport(new Map([["2026-10-09", s(50)]]), "2026-10-10", "2026-10-09")).toMatchObject({ date: "2026-10-09", total: 50 });
    expect(pickLatestReport(new Map([["2026-10-08", s(50)]]), "2026-10-10", "2026-10-09")).toBeNull();
  });
});

describe("computeInsightsMind", () => {
  const it2 = (date: string, relation: string) => ({ date, relation });
  it("近 14 天：新增／強化 1 點、修正／推翻 2 點；6 點＝50 分", () => {
    const r = computeInsightsMind([it2("2026-11-28", "new"), it2("2026-11-20", "reinforce"), it2("2026-11-15", "refine"), it2("2026-11-27", "overturn")], "2026-11-28");
    expect(r).toEqual({ score: 50, count: 4, points: 6 });
  });
  it("窗口外、未來、不認得的 relation 不算；沒有心得＝0 分", () => {
    const r = computeInsightsMind([it2("2026-11-14", "new"), it2("2026-11-29", "new"), it2("2026-11-28", "x")], "2026-11-28");
    expect(r).toEqual({ score: 0, count: 0, points: 0 });
  });
});
