import { describe, expect, it } from "vitest";
import { careOf, computeRelation, contactsOf, coreNamesOf } from "./relationScore";

const T = "2026-11-28";
const shift = (d: number) => new Date(Date.parse(`${T}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
type Day = { date: string; people: number; names: string[]; types?: { face_to_face: number; call: number; text: number } };
const face = { face_to_face: 1, call: 0, text: 0 };
/** 每 gap 天見一次面，從 from 天前到 until 天前 */
const every = (name: string, gap: number, from: number, until = 0): Day[] => {
  const out: Day[] = [];
  for (let d = from; d >= until; d -= gap) out.push({ date: shift(d), people: 1, names: [name], types: face });
  return out;
};
const merge = (...lists: Day[][]): Day[] => {
  const m = new Map<string, Day>();
  for (const d of lists.flat()) {
    const prev = m.get(d.date);
    if (prev) prev.names.push(...d.names);
    else m.set(d.date, { ...d, names: [...d.names] });
  }
  return [...m.values()];
};
const src = (days: Day[], over: Partial<Parameters<typeof computeRelation>[0]> = {}) =>
  ({ companion: { socialDays: days }, contacted: [], never: new Set<string>(), previousCore: [], ...over });

describe("contactsOf", () => {
  it("互動日權重：見面 3、通話 2、訊息 1、沒類型 2；同人同日取最大；未來不算", () => {
    const c = contactsOf({ socialDays: [
      { date: T, people: 2, names: ["甲", "乙"], types: { face_to_face: 0, call: 1, text: 0 } },
      { date: shift(1), people: 1, names: ["甲"], types: { face_to_face: 0, call: 0, text: 2 } },
      { date: shift(2), people: 1, names: ["丙"] },
      { date: "2026-12-01", people: 1, names: ["丁"], types: face },
    ] }, [{ name: "甲", date: T }], T);
    expect(c.map((x) => `${x.name}${x.date.slice(8)}:${x.weight}`).sort()).toEqual(["丙26:2", "乙28:2", "甲27:1", "甲28:2"]);
  });
});

describe("careOf", () => {
  it("≤1.5g 滿分、3.5g 歸零", () => {
    expect(careOf(10, 7)).toBe(1);
    expect(careOf(17.5, 7)).toBeCloseTo(0.5, 10);
    expect(careOf(30, 7)).toBe(0);
  });
});

describe("computeRelation", () => {
  it("companion 讀不到＝null", () => {
    expect(computeRelation({ ...src([]), companion: null }, T).score).toBeNull();
  });
  it("核心圈從資料長出來：常見面的人進圈，偶爾一次（分數 <3）不進", () => {
    const r = computeRelation(src(merge(every("媽", 7, 112), every("阿明", 14, 112), [{ date: shift(60), people: 1, names: ["路人"], types: { face_to_face: 0, call: 0, text: 1 } }])), T);
    expect(r.core.map((m) => m.name)).toEqual(["媽", "阿明"]);
    expect(r.core[0]).toMatchObject({ gapDays: 7, daysSince: 0, state: "ok" });
    expect(r.careScore).toBe(100);
  });
  it("很久沒聯絡的成員拉低照顧率", () => {
    // 阿明平常 14 天見一次，最後一次是 56 天前（4g）→ 照顧 0
    const r = computeRelation(src(merge(every("媽", 7, 112), every("阿明", 14, 112, 56))), T);
    const ming = r.core.find((m) => m.name === "阿明")!;
    expect(ming).toMatchObject({ daysSince: 56, care: 0, state: "overdue" });
    expect(r.careScore).toBe(50);
  });
  it("關係分＝0.6 照顧率＋0.4 好時光；好時光看核心圈最近的互動", () => {
    const r = computeRelation(src(every("媽", 7, 112)), T);
    expect(r.goodTimeScore).toBeGreaterThan(40);
    expect(r.score).toBe(Math.round(0.6 * r.careScore! + 0.4 * r.goodTimeScore!));
  });
  it("前 12 名進圈；昨天在圈內的人排名 ≤18 留著；不再提醒的人排除", () => {
    // 20 人一樣頻繁，同分依名字排：p14 是第 15 名、p19 是第 20 名
    const people = Array.from({ length: 20 }, (_, i) => every(`p${String(i).padStart(2, "0")}`, 7, 112));
    const r0 = computeRelation(src(merge(...people)), T);
    expect(r0.core).toHaveLength(12);
    expect(r0.core.map((m) => m.name)).not.toContain("p14");
    const r1 = computeRelation(src(merge(...people), { previousCore: ["p14", "p19"] }), T);
    expect(r1.core.map((m) => m.name)).toContain("p14");
    expect(r1.core.map((m) => m.name)).not.toContain("p19");
    expect(r1.left).toEqual(["p19"]);
    const r2 = computeRelation(src(merge(...people), { never: new Set(["p00"]) }), T);
    expect(r2.core.map((m) => m.name)).not.toContain("p00");
  });
  it("新進核心圈的人列在 joined（第一天沒有前一天名單時不列）", () => {
    const days = merge(every("媽", 7, 112), every("新朋友", 3, 30));
    expect(computeRelation(src(days), T).joined).toEqual([]);
    expect(computeRelation(src(days, { previousCore: ["媽"] }), T).joined).toEqual(["新朋友"]);
  });
  it("沒有人達到門檻＝null，但仍回廣度", () => {
    const r = computeRelation(src([{ date: T, people: 1, names: ["甲"], types: { face_to_face: 0, call: 0, text: 1 } }]), T);
    expect(r.score).toBeNull();
    expect(r.breadthScore).toBe(22);
  });
});

describe("coreNamesOf", () => {
  it("只收非空字串", () => {
    expect(coreNamesOf(["a", "", 3, null, "b"])).toEqual(["a", "b"]);
    expect(coreNamesOf(null)).toEqual([]);
  });
});
