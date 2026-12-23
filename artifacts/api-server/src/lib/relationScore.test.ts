import { describe, expect, it } from "vitest";
import { careOf, computeRelation, contactsOf, coreDaysOf, coreStatesOf, nearDaysOf, parseContactBody, parseMarkBody, parseNearBody, reconnectDays, type RelationSources } from "./relationScore";

const T = "2026-11-28";
const shift = (d: number) => new Date(Date.parse(`${T}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
interface Row { date: string; name: string; type: string; nature: string; quality: string; category: string }
const row = (name: string, ago: number, over: Partial<Row> = {}): Row => ({ date: shift(ago), name, type: "face_to_face", nature: "social", quality: "none", category: "other", ...over });
/** 每 gap 天見一次面，從 from 天前到 until 天前 */
const every = (name: string, gap: number, from = 112, until = 0): Row[] => {
  const out: Row[] = [];
  for (let d = from; d >= until; d -= gap) out.push(row(name, d));
  return out;
};
const src = (days: Row[], over: Partial<RelationSources> = {}): RelationSources => ({ companion: { relationSince: shift(112), relationDays: days }, ...over });
const names = (s: RelationSources, today = T) => computeRelation(s, today).core.map((m) => m.name);

describe("contactsOf", () => {
  const w = (rows: Row[]) => contactsOf({ companion: { relationDays: rows } }, T).map((c) => c.weight);
  it("類型 3／2／1 × 性質 1／0.5／0 × 有品質加倍", () => {
    expect(w([row("甲", 0)])).toEqual([3]);
    expect(w([row("甲", 0, { type: "call" })])).toEqual([2]);
    expect(w([row("甲", 0, { type: "text" })])).toEqual([1]);
    expect(w([row("甲", 0, { nature: "mixed" })])).toEqual([1.5]);
    expect(w([row("甲", 0, { quality: "deep" })])).toEqual([6]);
    expect(w([row("甲", 0, { nature: "work" })])).toEqual([]);
  });
  it("同事的社交互動全額算（看性質不看身分）", () => {
    expect(w([row("同事", 0, { category: "colleague" })])).toEqual([3]);
  });
  it("逐人各自的類型：同一天別人見面，不會把訊息的人也算成見面", () => {
    expect(w([row("甲", 0), row("乙", 0, { type: "text" })]).sort()).toEqual([1, 3]);
  });
  it("同人同日取最大；未來、一年前、空名字不收；快速登記與已聯絡併入", () => {
    const c = contactsOf({
      companion: { relationDays: [row("甲", 0, { type: "text" }), row("甲", 0), row("乙", -1), row("丙", 400), row(" ", 0)] },
      manual: [{ name: "丁", date: T, type: "face_to_face", quality: "together" }],
      contacted: [{ name: "戊", date: T }],
    }, T);
    expect(c.map((x) => `${x.name}:${x.weight}`).sort()).toEqual(["丁:6", "戊:2", "甲:3"]);
  });
  it("推送端還沒更新：退回 socialDays", () => {
    const c = contactsOf({ companion: { socialDays: [{ date: T, people: 1, names: ["甲"], types: { face_to_face: 0, call: 1, text: 0 } }] } }, T);
    expect(c).toEqual([{ name: "甲", date: T, weight: 2, quality: "none" }]);
  });
});

describe("careOf／reconnectDays", () => {
  it("≤1.5g 滿分、3.5g 歸零", () => {
    expect(careOf(10, 7)).toBe(1);
    expect(careOf(17.5, 7)).toBeCloseTo(0.5, 10);
    expect(careOf(30, 7)).toBe(0);
  });
  it("久違重聯：距上次 ≥ max(30, 3×節奏)", () => {
    expect(reconnectDays([shift(60), shift(53), shift(46), shift(10)])).toEqual([shift(10)]); // 節奏 7，隔 36 天
    expect(reconnectDays([shift(60), shift(53), shift(46), shift(20)])).toEqual([]); // 隔 26 天不到 30
    expect(reconnectDays([shift(120), shift(100), shift(80), shift(45)])).toEqual([]); // 節奏 20，隔 35 < 60
  });
});

describe("computeRelation", () => {
  it("companion 讀不到＝null；有推但沒人達標也是 null、廣度照給", () => {
    expect(computeRelation({ companion: null }, T).score).toBeNull();
    const r = computeRelation(src([row("甲", 0, { type: "text" })]), T);
    expect(r.score).toBeNull();
    expect(r.breadthScore).toBe(22);
    expect(r.others).toEqual(["甲"]);
  });
  it("核心圈從資料長出來；門檻 2.5", () => {
    expect(names(src([...every("媽", 7), ...every("阿明", 14), row("路人", 60, { type: "text" })]))).toEqual(["媽", "阿明"]);
    // 今天與 30 天前各見一次：(3＋3×0.5^(1/3))×(0.5＋0.5×2/4)＝4.0 → 進；只有 60 天前一次 → 不進
    expect(names(src([row("甲", 0), row("甲", 30), row("乙", 60)]))).toEqual(["甲"]);
  });
  it("規律性用有資料的月數當分母", () => {
    const days = [row("甲", 0), row("甲", 20)];
    const s = (since: string) => computeRelation({ companion: { relationSince: since, relationDays: days } }, T).core[0]!.score;
    expect(s(shift(20))).toBeGreaterThan(s(shift(112)));
  });
  it("認識多久最多加 1", () => {
    const a = computeRelation(src(every("甲", 14)), T).core[0]!.score;
    const b = computeRelation(src(every("甲", 14), { firstSeen: { 甲: "2015-01-01T00:00:00Z" } }), T).core[0]!.score;
    expect(b - a).toBeCloseTo(1, 1);
  });
  it("前 12 名進圈；已在圈內的人掉出前 18 滿 60 天才移出", () => {
    const people = Array.from({ length: 20 }, (_, i) => every(`p${String(i).padStart(2, "0")}`, 7)).flat();
    expect(names(src(people))).toHaveLength(12);
    const yesterday = (core: Array<{ name: string; outDays: number }>) => ({ previousCore: { date: shift(1), core } });
    expect(names(src(people, yesterday([{ name: "p14", outDays: 0 }])))).toContain("p14"); // 第 15 名
    const r59 = computeRelation(src(people, yesterday([{ name: "p19", outDays: 58 }])), T);
    expect(r59.core.find((m) => m.name === "p19")).toMatchObject({ outDays: 59 });
    const r60 = computeRelation(src(people, yesterday([{ name: "p19", outDays: 59 }])), T);
    expect(r60.core.map((m) => m.name)).not.toContain("p19");
    expect(r60.left).toEqual(["p19"]);
    // 回到前 18 就歸零
    expect(computeRelation(src(people, yesterday([{ name: "p14", outDays: 40 }])), T).core.find((m) => m.name === "p14")!.outDays).toBe(0);
  });
  it("釘選一定在圈內（沒紀錄也在、照顧率 0）；移出與不再提醒不進圈", () => {
    const days = [...every("媽", 7), ...every("阿明", 7)];
    const m = (over: object) => new Map([["阿明", { pinned: false, daily: false, removed: false, ...over }]]);
    expect(names(src(days, { marks: m({ removed: true }) }))).toEqual(["媽"]);
    expect(names(src(days, { never: new Set(["阿明"]) }))).toEqual(["媽"]);
    const r = computeRelation(src(every("媽", 7), { marks: new Map([["老友", { pinned: true, daily: false, removed: false }]]) }), T);
    expect(r.core.find((x) => x.name === "老友")).toMatchObject({ pinned: true, care: 0, daysSince: null, state: "overdue" });
    expect(r.careScore).toBe(50);
  });
  it("日常不算照顧率，免得固定滿分蓋過別人；全是日常時照顧率不計", () => {
    const days = [...every("媽", 7), ...every("阿明", 14, 112, 56)];
    const daily = new Map([["媽", { pinned: false, daily: true, removed: false }]]);
    expect(computeRelation(src(days), T).careScore).toBe(50);
    expect(computeRelation(src(days, { marks: daily }), T).careScore).toBe(0);
    const only = computeRelation(src(every("媽", 7), { marks: daily }), T);
    expect(only.careScore).toBeNull();
    expect(only.score).toBe(only.goodTimeScore);
  });
  it("日常成員的好時光只算有品質的互動", () => {
    const daily = new Map([["媽", { pinned: false, daily: true, removed: false }]]);
    const good = (rows: Row[]) => computeRelation(src(rows, { marks: daily }), T).goodTimeScore!;
    expect(good(every("媽", 7))).toBe(0);
    expect(good([...every("媽", 7, 112, 7), row("媽", 0, { quality: "together" })])).toBe(50);
  });
  it("關係分＝0.6 照顧＋0.4 好時光；退休模式 0.45／0.25／0.3", () => {
    const r = computeRelation(src(every("媽", 7)), T);
    expect(r.score).toBe(Math.round(0.6 * r.careScore! + 0.4 * r.goodTimeScore!));
    const q = computeRelation(src(every("媽", 7), { retired: true }), T);
    expect(q.score).toBe(Math.round(0.45 * q.careScore! + 0.25 * q.goodTimeScore! + 0.3 * q.breadthScore!));
    expect(q.retired).toBe(true);
  });
  it("有品質與久違重聯讓好時光更高；排除今天就看得到差別", () => {
    const base = every("阿明", 7, 112, 42);
    const plain = computeRelation(src([...base, row("阿明", 0)]), T);
    expect(plain.reconnected).toEqual(["阿明"]);
    const rich = computeRelation(src([...base, row("阿明", 0, { quality: "together" })]), T);
    expect(rich.goodTimeScore!).toBeGreaterThan(plain.goodTimeScore!);
    const without = computeRelation(src([...base, row("阿明", 0)], { excludeDate: T }), T);
    expect(without.goodTimeScore!).toBeLessThan(plain.goodTimeScore!);
  });
  it("新進列 joined；沒有前一筆名單時不列", () => {
    const days = [...every("媽", 7), ...every("新朋友", 3, 30)];
    expect(computeRelation(src(days), T).joined).toEqual([]);
    expect(computeRelation(src(days, { previousCore: { date: shift(1), core: [{ name: "媽", outDays: 0 }] } }), T).joined).toEqual(["新朋友"]);
  });
});

describe("coreDaysOf", () => {
  it("核心圈互動日；日常成員要有品質才算", () => {
    const days = [row("媽", 0), row("媽", 1, { quality: "deep" }), row("阿明", 0), row("路人", 0)];
    const core = [{ name: "媽", daily: true }, { name: "阿明", daily: false }] as never;
    expect(coreDaysOf(src(days), core, T).map((x) => `${x.name}${x.date}`).sort()).toEqual([`媽${shift(1)}`, `阿明${T}`].sort());
  });
});

describe("驗證", () => {
  it("coreStatesOf", () => {
    expect(coreStatesOf([{ name: "a", outDays: 3 }, { name: "" }, "x", null, { name: "b" }])).toEqual([{ name: "a", outDays: 3 }, { name: "b", outDays: 0 }]);
    expect(coreStatesOf(null)).toEqual([]);
  });
  it("parseContactBody", () => {
    expect(parseContactBody({ date: T, name: " 阿明 ", type: "call" }, T)).toEqual({ date: T, name: "阿明", type: "call", quality: "none" });
    for (const bad of [null, {}, { date: "2026-11-29", name: "a", type: "call" }, { date: "2026-02-30", name: "a", type: "call" }, { date: T, name: "", type: "call" }, { date: T, name: "a", type: "x" }, { date: T, name: "a", type: "call", quality: "x" }, { date: T, name: `a${String.fromCharCode(0)}`, type: "call" }])
      expect(typeof parseContactBody(bad, T)).toBe("string");
  });
  it("parseMarkBody：釘選與移出互斥", () => {
    expect(parseMarkBody({ pinned: true })).toEqual({ pinned: true, daily: false, removed: false });
    expect(typeof parseMarkBody({ pinned: true, removed: true })).toBe("string");
    expect(typeof parseMarkBody({ daily: 1 })).toBe("string");
  });
});

describe("親近登記", () => {
  const base = [row("媽", 0, { quality: "together" })];
  const good = (near: string[], over: Partial<RelationSources> = {}) => computeRelation(src(base, { near, ...over }), T).goodTimeScore!;
  it("9 點另外加進池子，不跟同日互動取最大；7 天剩一半", () => {
    expect(good([])).toBe(50);
    expect(good([T])).toBe(Math.floor(100 * (1 - 0.5 ** (15 / 6)) + 0.5));
    expect(good([shift(7)])).toBe(Math.floor(100 * (1 - 0.5 ** (10.5 / 6)) + 0.5));
  });
  it("同一天重複只算一次；未來與 excludeDate 那天不算", () => {
    expect(good([T, T])).toBe(good([T]));
    expect(good([shift(-1)])).toBe(50);
    expect(computeRelation(src([row("媽", 1)], { near: [T], excludeDate: T }), T).goodTimeScore).toBe(computeRelation(src([row("媽", 1)]), T).goodTimeScore);
  });
  it("不影響核心圈與照顧率，也不進活動量", () => {
    const a = computeRelation(src(base), T);
    const b = computeRelation(src(base, { near: [T] }), T);
    expect(b.core).toEqual(a.core);
    expect(b.careScore).toBe(a.careScore);
    expect(coreDaysOf(src(base, { near: [T, shift(1)] }), b.core, T)).toEqual(coreDaysOf(src(base), a.core, T));
  });
  it("只收今天或昨天", () => {
    expect(parseNearBody({ date: T }, T)).toEqual({ date: T });
    expect(parseNearBody({ date: shift(1) }, T)).toEqual({ date: shift(1) });
    for (const d of [shift(2), shift(-1), "2026-02-30", "", null, 5]) expect(typeof parseNearBody({ date: d }, T)).toBe("string");
    expect(typeof parseNearBody(undefined, T)).toBe("string");
  });
});

describe("親密由日記萃取（relationDays quality=intimate）", () => {
  const meal = row("太太", 0, { quality: "together", category: "family" });
  const intimate = (ago = 0) => row("太太", ago, { quality: "intimate", category: "family" });
  it("跟舊登記同分：一天 9 點另外加，兩邊都有也只算一次", () => {
    const viaTable = computeRelation(src([meal], { near: [T] }), T);
    expect(computeRelation(src([meal, intimate()]), T)).toEqual(viaTable);
    expect(computeRelation(src([meal, intimate(), intimate()], { near: [T] }), T)).toEqual(viaTable);
  });
  it("不當成一般互動：核心圈、照顧率、活動量不變；excludeDate 與未來不算", () => {
    expect(contactsOf(src([intimate()]), T)).toEqual([]);
    expect(computeRelation(src([meal, intimate()], { excludeDate: T }), T)).toEqual(computeRelation(src([meal], { excludeDate: T }), T));
    expect(computeRelation(src([meal, intimate(-1)]), T)).toEqual(computeRelation(src([meal]), T));
    expect([...nearDaysOf(src([meal, intimate(3)], { near: [T, "壞"] }))].sort()).toEqual([shift(3), T]);
  });
});
