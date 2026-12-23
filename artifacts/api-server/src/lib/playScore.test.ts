import { describe, expect, it } from "vitest";
import { computePlay, mergeWishes, mergeWorks, wishesOfFeed, parseWishBody, parseWorkBody, workKey, workPoints, worksOfFeed, type PlayWork } from "./playScore";

const T = "2026-11-28";
const work = (date: string, stars: number, title = "作品", source: PlayWork["source"] = "manual"): PlayWork => ({ date, title, kind: "game", stars, source });

describe("computePlay", () => {
  it("全部來源讀不到＝null；有來源沒事件＝0", () => {
    expect(computePlay({ trips: null, places: null, works: null }, T).score).toBeNull();
    expect(computePlay({ trips: [], places: [], works: [] }, T).score).toBe(0);
    expect(computePlay({ trips: null, places: null, works: [] }, T).score).toBeNull(); // 空庫：還沒有資料，不是 0 分
  });
  it("今天一款 5★ 神作：池 4 → 50 分；10 天後剩一半", () => {
    expect(computePlay({ trips: null, places: null, works: [work(T, 5)] }, T)).toMatchObject({ score: 50, pool: 4 });
    const later = computePlay({ trips: null, places: null, works: [work("2026-11-18", 5)] }, T);
    expect(later.pool).toBe(2);
    expect(later.score).toBe(29);
  });
  it("作品星數：1–2★ 0 點、3★ 0.5、4★ 2、5★ 4（5★ 半衰期 10 天）", () => {
    expect([1, 2, 3, 4, 5].map((s) => workPoints(s).points)).toEqual([0, 0, 0.5, 2, 4]);
    expect(workPoints(4).halfLife).toBe(5);
    expect(workPoints(5).halfLife).toBe(10);
  });
  it("旅行逐日 4 點、進行中的行程算到今天；未來行程只給期待加分 +5", () => {
    const r = computePlay({ trips: [{ start: "2026-11-27", end: "2026-11-30", title: "花蓮" }, { start: "2026-12-20", end: "2026-12-22", title: "日本" }], places: [], works: [] }, T);
    // 11/27 剩 4×0.5^(1/10)=3.73、11/28 4 → 7.73 → 100×(1−0.5^(7.73/4))=74，+5
    expect(r.pool).toBeCloseTo(7.7, 1);
    expect(r.score).toBe(79);
    expect(r.hasUpcomingTrip).toBe(true);
    expect(r.events.filter((e) => e.kind === "trip").map((e) => e.date)).toEqual(["2026-11-28", "2026-11-27"]);
  });
  it("新店 1 點、收藏 2 點；未來日期不算", () => {
    const r = computePlay({ trips: [], places: [{ name: "A", date: T, favorite: false }, { name: "B", date: T, favorite: true }, { name: "C", date: "2026-12-01", favorite: true }], works: [] }, T);
    expect(r.pool).toBe(3);
    expect(r.events.map((e) => e.title)).toEqual(["B", "A"]);
  });
});

describe("期待加分與今天 ▲", () => {
  const base = { trips: [], places: [], works: [] };
  it("想玩清單：30 天內上市 +5，與旅行合計最多 5；已上市、太遠、沒日期不算", () => {
    const at = (releaseDate: string | null) => computePlay({ ...base, wishes: [{ title: "新作", releaseDate }] }, T).anticipation;
    expect([at("2026-12-28"), at("2026-12-29"), at(T), at(null)]).toEqual([5, 0, 0, 0]);
    expect(computePlay({ ...base, trips: [{ start: "2026-12-20", end: "2026-12-22", title: "日本" }], wishes: [{ title: "新作", releaseDate: "2026-12-01" }] }, T)).toMatchObject({ anticipation: 5, upcomingWishes: ["新作"] });
  });
  it("拿掉今天的事會是幾分、今天有哪些事（0 點的不列）", () => {
    const r = computePlay({ ...base, works: [work(T, 5, "神作"), work(T, 2, "難看"), work("2026-11-18", 5, "舊作")] }, T);
    expect(r.today).toEqual({ without: 29, events: [{ label: "神作", points: 4 }] });
  });
  it("parseWishBody", () => {
    expect(parseWishBody({ title: " 新作 ", kind: "game" })).toEqual({ title: "新作", kind: "game", releaseDate: null });
    expect(parseWishBody({ title: "新作", kind: "game", releaseDate: "2027-01-01" })).toMatchObject({ releaseDate: "2027-01-01" });
    for (const bad of [null, { title: "", kind: "game" }, { title: "a", kind: "x" }, { title: "a", kind: "game", releaseDate: "2027-13-45" }]) expect(typeof parseWishBody(bad)).toBe("string");
    expect(typeof parseWorkBody({ date: "2026-13-45", title: "a", kind: "game", stars: 3 }, T)).toBe("string");
  });
});

describe("mergeWorks／worksOfFeed", () => {
  it("同日同名（去空白、不分大小寫）只算一次，手動優先", () => {
    const merged = mergeWorks([work(T, 4, "Elden Ring")], [work(T, 5, "elden ring ", "diary"), work(T, 3, "別的", "diary")]);
    expect(merged.map((w) => [w.title, w.stars, w.source])).toEqual([["Elden Ring", 4, "manual"], ["別的", 3, "diary"]]);
  });
  it("feed 壞資料略過；不認得的類型＝other；格式不對整份＝null", () => {
    expect(worksOfFeed({ works: [{ date: T, title: "片", kind: "anime", stars: 4 }, { date: "x", title: "y", kind: "game", stars: 4 }, { date: T, title: "z", kind: "game", stars: 9 }] }))
      .toEqual([{ date: T, title: "片", kind: "other", stars: 4, source: "diary" }]);
    expect(worksOfFeed({})).toBeNull();
  });
});

describe("parseWorkBody", () => {
  it("合法 body", () => {
    expect(parseWorkBody({ date: T, title: " 沙丘 2 ", kind: "movie", stars: 5, note: "" }, T)).toEqual({ date: T, title: "沙丘 2", kind: "movie", stars: 5, note: null });
  });
  it("擋掉錯誤", () => {
    expect(typeof parseWorkBody({ date: "2026-11-29", title: "a", kind: "game", stars: 3 }, T)).toBe("string");
    expect(typeof parseWorkBody({ date: "2026-02-30", title: "a", kind: "game", stars: 3 }, T)).toBe("string");
    expect(typeof parseWorkBody({ date: T, title: "", kind: "game", stars: 3 }, T)).toBe("string");
    expect(typeof parseWorkBody({ date: T, title: "a", kind: "anime", stars: 3 }, T)).toBe("string");
    expect(typeof parseWorkBody({ date: T, title: "a", kind: "game", stars: 3.5 }, T)).toBe("string");
    expect(typeof parseWorkBody(null, T)).toBe("string");
    const nul = String.fromCharCode(0);
    expect(typeof parseWorkBody({ date: T, title: `a${nul}b`, kind: "game", stars: 3 }, T)).toBe("string");
    expect(typeof parseWorkBody({ date: T, title: "a", kind: "game", stars: 3, note: nul }, T)).toBe("string");
    expect(typeof parseWishBody({ title: `a${nul}`, kind: "game" })).toBe("string");
    expect(workKey({ date: T, title: " Elden  Ring " })).toBe(workKey({ date: T, title: "eldenring" }));
  });
});

describe("想玩清單由日記萃取", () => {
  const wish = (title: string, since: string, over = {}) => ({ title, kind: "game" as const, releaseDate: null, since, ...over });
  it("同名以日記為準；那天之後玩過的、日記說不玩了的都離開清單", () => {
    const old = [{ ...wish("Elden Ring", "2026-10-01"), id: 1 }, { ...wish("只在舊清單", "2026-10-01"), id: 2 }, { ...wish("不想玩了", "2026-10-01"), id: 3 }];
    const diary = [wish("elden ring", "2026-11-01", { releaseDate: "2027-01-01" }), wish("玩過了", "2026-11-01"), wish("以前玩過又想玩", "2026-11-20"), wish("不想玩了", "2026-11-10", { closed: true })];
    const played = [work("2026-11-05", 4, "玩過了"), work("2026-11-01", 4, "以前玩過又想玩")];
    expect(mergeWishes(old, diary, played).map((w) => [w.title, w.releaseDate])).toEqual([["elden ring", "2027-01-01"], ["以前玩過又想玩", null], ["只在舊清單", null]]);
  });
  it("wishesOfFeed：沒有欄位＝空；壞列略過", () => {
    expect(wishesOfFeed({ works: [] })).toEqual([]);
    expect(wishesOfFeed(null)).toEqual([]);
    expect(wishesOfFeed({ wishes: [{ date: "x", title: "a", kind: "game" }, { date: T, title: " 新作 ", kind: "game", releaseDate: "2027-01-01" }] })).toEqual([wish("新作", T, { releaseDate: "2027-01-01" })]);
  });
});
