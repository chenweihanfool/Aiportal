import { describe, expect, it } from "vitest";
import { dayOffName } from "./daysOff";
import { computePlay, leaveOfSummary, mergeWishes, mergeWorks, wishesOfFeed, parseWishBody, parseWorkBody, workKey, workPoints, worksOfFeed, type PlaySources, type PlayWork } from "./playScore";

const T = "2026-11-28";
const work = (date: string, stars: number, title = "作品", source: PlayWork["source"] = "manual"): PlayWork => ({ date, title, kind: "game", stars, source });

// T 是週六；這兩組只驗各種體驗自己的點數，先關掉放假
const plain = (src: PlaySources, today: string) => computePlay(src, today, { rest: false });

describe("computePlay", () => {
  it("全部來源讀不到＝null；有來源沒事件＝0", () => {
    expect(plain({ trips: null, places: null, works: null }, T).score).toBeNull();
    expect(plain({ trips: [], places: [], works: [] }, T).score).toBe(0);
    expect(plain({ trips: null, places: null, works: [] }, T).score).toBeNull(); // 空庫：還沒有資料，不是 0 分
  });
  it("今天一款 5★ 神作：池 4 → 50 分；10 天後剩一半", () => {
    expect(plain({ trips: null, places: null, works: [work(T, 5)] }, T)).toMatchObject({ score: 50, pool: 4 });
    const later = plain({ trips: null, places: null, works: [work("2026-11-18", 5)] }, T);
    expect(later.pool).toBe(2);
    expect(later.score).toBe(29);
  });
  it("作品星數：1–2★ 0 點、3★ 0.5、4★ 2、5★ 4（5★ 半衰期 10 天）", () => {
    expect([1, 2, 3, 4, 5].map((s) => workPoints(s).points)).toEqual([0, 0, 0.5, 2, 4]);
    expect(workPoints(4).halfLife).toBe(5);
    expect(workPoints(5).halfLife).toBe(10);
  });
  it("旅行逐日 4 點、進行中的行程算到今天；未來行程只給期待加分 +5", () => {
    const r = plain({ trips: [{ start: "2026-11-27", end: "2026-11-30", title: "花蓮" }, { start: "2026-12-20", end: "2026-12-22", title: "日本" }], places: [], works: [] }, T);
    // 11/27 剩 4×0.5^(1/10)=3.73、11/28 4 → 7.73 → 100×(1−0.5^(7.73/4))=74，+5
    expect(r.pool).toBeCloseTo(7.7, 1);
    expect(r.score).toBe(79);
    expect(r.hasUpcomingTrip).toBe(true);
    expect(r.events.filter((e) => e.kind === "trip").map((e) => e.date)).toEqual(["2026-11-28", "2026-11-27"]);
  });
  it("新店 1 點、收藏 2 點；未來日期不算", () => {
    const r = plain({ trips: [], places: [{ name: "A", date: T, favorite: false }, { name: "B", date: T, favorite: true }, { name: "C", date: "2026-12-01", favorite: true }], works: [] }, T);
    expect(r.pool).toBe(3);
    expect(r.events.map((e) => e.title)).toEqual(["B", "A"]);
  });
});

describe("期待加分與今天 ▲", () => {
  const base = { trips: [], places: [], works: [] };
  it("想玩清單：30 天內上市 +5，與旅行合計最多 5；已上市、太遠、沒日期不算", () => {
    const at = (releaseDate: string | null) => plain({ ...base, wishes: [{ title: "新作", releaseDate }] }, T).anticipation;
    expect([at("2026-12-28"), at("2026-12-29"), at(T), at(null)]).toEqual([5, 0, 0, 0]);
    expect(plain({ ...base, trips: [{ start: "2026-12-20", end: "2026-12-22", title: "日本" }], wishes: [{ title: "新作", releaseDate: "2026-12-01" }] }, T)).toMatchObject({ anticipation: 5, upcomingWishes: ["新作"] });
  });
  it("拿掉今天的事會是幾分、今天有哪些事（0 點的不列）", () => {
    const r = plain({ ...base, works: [work(T, 5, "神作"), work(T, 2, "難看"), work("2026-11-18", 5, "舊作")] }, T);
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

describe("放假也算玩樂", () => {
  const none: PlaySources = { trips: [], places: [], works: [] };
  const score = (src: PlaySources, d: string) => computePlay(src, d).score!;
  it("什麼都沒做：放假那天比前一天高，上班日慢慢退", () => {
    const fri = score(none, "2026-12-11"), sat = score(none, "2026-12-12"), sun = score(none, "2026-12-13"), mon = score(none, "2026-12-14");
    expect(sat).toBeGreaterThan(fri);
    expect(sun).toBeGreaterThan(sat);
    expect(mon).toBeLessThan(sun);
  });
  it("旅行剛結束、池子很高時放假也不會掉分；連假一路往上", () => {
    const trip = { ...none, trips: [{ start: "2026-12-08", end: "2026-12-11", title: "花蓮" }] };
    const pools = ["2026-12-11", "2026-12-12", "2026-12-13"].map((d) => computePlay(trip, d).pool);
    expect(pools[1]!).toBeGreaterThan(pools[0]!);
    expect(pools[2]!).toBeGreaterThan(pools[1]!);
    expect(pools[1]!).toBeLessThan(pools[0]! + 0.5); // 放假也慢慢退
    const cny = ["2027-02-03", "2027-02-04", "2027-02-05", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-02-10"].map((d) => computePlay(none, d).pool);
    expect(cny.every((v, i) => i === 0 || v > cny[i - 1]!)).toBe(true);
  });
  it("放假日只退三分之一：週五的 5★ 過完週末退 2/3 天份，週一再退一天份；restFade 0 是舊算法", () => {
    const at = (d: string, restFade?: number) => computePlay({ ...none, works: [work("2026-11-13", 5)] }, d, { restFade }).events[0]!.remain;
    // 11-13（五）→ 11-22（日）：5 個上班日、4 個放假日
    expect([at("2026-11-22"), at("2026-11-22", 1), at("2026-11-22", 0)]).toEqual([4 * 0.5 ** ((5 + 4 / 3) / 10), 4 * 0.5 ** 0.9, 4 * 0.5 ** 0.5].map((x) => Math.round(x * 10) / 10));
  });
  it("今天的明細有放假；上班日沒有。放假不混進體驗清單", () => {
    const r = computePlay(none, "2026-12-25");
    expect(r.rest.today).toBe("行憲紀念日");
    expect(r.today.events).toEqual([{ label: "放假（行憲紀念日）", points: 0.5 }]);
    expect(r.today.without!).toBeLessThan(r.score!);
    expect(r.events).toEqual([]);
    expect(computePlay(none, "2026-12-28")).toMatchObject({ rest: { today: null }, today: { events: [] } });
  });
  it("請假一天等同放假；請半天加一半、退得介於中間；請假遇到假日不重複算", () => {
    const at = (d: string, leave: PlaySources["leave"]) => computePlay({ ...none, works: [work("2026-12-08", 5)], leave }, d);
    const [before, full, half, none0] = [at("2026-12-08", null), at("2026-12-09", [{ date: "2026-12-09", days: 1 }]), at("2026-12-09", [{ date: "2026-12-09", days: 0.5 }]), at("2026-12-09", null)];
    expect(full.pool).toBeGreaterThan(before.pool);
    expect(full.pool).toBeLessThan(before.pool + 0.5);
    expect(full.score!).toBeGreaterThan(before.score!);
    expect(half.score!).toBeGreaterThan(none0.score!);
    expect(half.score!).toBeLessThan(full.score!);
    expect(full.today.events).toEqual([{ label: "請假", points: 0.5 }]);
    expect(half.rest).toMatchObject({ today: "請假", todayPoints: 0.25 });
    expect(at("2026-12-12", [{ date: "2026-12-12", days: 1 }])).toEqual(at("2026-12-12", null));
    // 還沒到的請假不影響今天
    expect(at("2026-12-09", [{ date: "2026-12-10", days: 1 }])).toEqual(none0);
  });
  it("leaveOfSummary：沒有欄位＝null；壞列略過", () => {
    expect([leaveOfSummary({}), leaveOfSummary(null), leaveOfSummary({ leaveDays: null }), leaveOfSummary({ leaveDays: [] })]).toEqual([null, null, null, []]);
    expect(leaveOfSummary({ leaveDays: [{ date: "2026-12-04", days: 1 }, { date: "x", days: 1 }, { date: "2026-12-05", days: 0 }, null] })).toEqual([{ date: "2026-12-04", days: 1 }]);
  });
  it("來源全部讀不到仍是 null，不會只憑放假給分", () => {
    expect(computePlay({ trips: null, places: null, works: null }, "2026-12-26").score).toBeNull();
  });
  it("dayOffName：週末、國定假日、補假；一般上班日 null", () => {
    expect(["2026-12-26", "2026-12-27", "2027-01-01", "2026-10-09", "2026-12-30", "2028-01-03"].map(dayOffName)).toEqual(["週六", "週日", "元旦", "國慶日補假", null, null]);
  });
});
