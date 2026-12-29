import { describe, expect, it } from "vitest";
import { MIND_HALF_LIFE, MIND_HALF_POOL, mindPool, mindScoreOf, type MindEvent } from "./mindCombined";
import { doneDaysOf, mindAt, mindEventsOf, type MindData } from "./mindCombinedSource";

const ev = (date: string, n = 1): MindEvent => ({ date, kind: "tasks", text: "", n });
const idea = (id: number, bornAt: string, done: string[] = [], backfill = false) =>
  ({ id: `IDEA-${id}`, title: `想法${id}`, bornAt, backfill, history: done.map((at) => ({ status: "done", at })) });
const data = (d: { ideas?: unknown[] | null; insights?: MindData["insights"]; tasks?: MindData["tasks"] }): MindData =>
  ({ ideas: (d.ideas === undefined ? [] : d.ideas) as never, insights: d.insights ?? null, tasks: d.tasks === undefined ? [] : d.tasks });

describe("mindPool／mindScoreOf", () => {
  it("當天全算、過一個半衰期剩一半；未來與壞日期不算", () => {
    expect(MIND_HALF_LIFE).toBe(3);
    expect(mindPool([ev("2026-12-30", 4)], "2026-12-30")).toBe(4);
    expect(mindPool([ev("2026-12-27", 4)], "2026-12-30")).toBe(2);
    expect(mindPool([ev("2026-12-31", 4), ev("壞", 4)], "2026-12-30")).toBe(0);
  });
  it("池到 MIND_HALF_POOL 件＝50 分；沒有＝0；再多也不到 100", () => {
    expect(mindScoreOf(MIND_HALF_POOL)).toBe(50);
    expect(mindScoreOf(0)).toBe(0);
    expect(mindScoreOf(60)).toBeLessThan(100);
  });
  it("隔天不歸零、只退一點；天天維持平常的量，分數停在中段", () => {
    const steady = Array.from({ length: 28 }, (_, i) => ev(`2026-12-${String(i + 1).padStart(2, "0")}`, 5));
    const s = mindScoreOf(mindPool(steady, "2026-12-28")), next = mindScoreOf(mindPool(steady, "2026-12-29"));
    expect(s).toBeGreaterThan(65); expect(s).toBeLessThan(85);
    expect(next).toBeLessThan(s); expect(s - next).toBeLessThan(12);
  });
});

describe("doneDaysOf", () => {
  it("格式不對＝null；沒標題的日子只有件數；壞列略過", () => {
    expect(doneDaysOf(null)).toBeNull();
    expect(doneDaysOf({ days: "x" })).toBeNull();
    expect(doneDaysOf({ days: [{ date: "2026-12-01", count: 2 }, { date: "x", count: 1 }, null, { date: "2026-12-02", count: 1, titles: ["甲", "多的"] }] }))
      .toEqual([{ date: "2026-12-01", count: 2, titles: [] }, { date: "2026-12-02", count: 1, titles: ["甲"] }]);
  });
});

describe("mindAt", () => {
  it("四種事每件都是 1：修正心得、實現想法都不加權", () => {
    const m = mindAt(data({
      ideas: [idea(1, "2026-12-01T10:00:00+08:00", ["2026-12-30T09:00:00+08:00"]), idea(2, "2026-12-30T10:00:00+08:00")],
      insights: [{ date: "2026-12-30", relation: "overturn", text: "改觀" }],
      tasks: [{ date: "2026-12-30", count: 3, titles: ["甲"] }],
    }), "2026-12-30");
    expect(m.counts).toEqual({ ideasNew: 1, ideasDone: 1, insights: 1, tasks: 3 });
    expect(m.items).toEqual([{ kind: "ideasDone", text: "想法1" }, { kind: "ideasNew", text: "想法2" }, { kind: "insights", text: "改觀" }, { kind: "tasks", text: "甲" }]);
    expect(m.today!.events).toContainEqual({ label: "完成任務 2 項", points: 2 });
    expect(m.today!.events.reduce((s, e) => s + e.points, 0)).toBe(6);
    expect(m.today!.without!).toBeLessThan(m.score!);
  });
  it("回補的想法不算；重開又完成只算第一次；UTC 時刻換成台北日期", () => {
    const e = mindEventsOf(data({ ideas: [idea(1, "2026-12-01T00:00:00Z", ["2026-12-02T00:00:00Z"], true), idea(2, "2026-12-01T17:00:00Z", ["2026-12-09T00:00:00Z", "2026-12-05T00:00:00Z"])] }));
    expect(e.map((x) => [x.kind, x.date])).toEqual([["ideasNew", "2026-12-02"], ["ideasDone", "2026-12-05"]]);
  });
  it("想法庫或完成任務讀不到＝null，不當成 0；沒有心得仍算得出來", () => {
    expect(mindAt(data({ ideas: null }), "2026-12-30").score).toBeNull();
    expect(mindAt(data({ tasks: null }), "2026-12-30").score).toBeNull();
    expect(mindAt(data({}), "2026-12-30")).toMatchObject({ score: 0, counts: { ideasNew: 0, ideasDone: 0, insights: 0, tasks: 0 } });
  });
});
