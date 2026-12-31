import { describe, expect, it } from "vitest";
import { assetsOf, locksOf, nextLocks, spendFeedOf, spendRuleOf } from "./spendRule";

const none = { years: [], redo: [] };

describe("大宗花費的門檻與上限", () => {
  it("0.4% 捨去到千元、4% 取到五千元", () => {
    expect(spendRuleOf(2_000_000)).toEqual({ min: 8000, cap: 80000 });
    expect(spendRuleOf(2_600_000)).toEqual({ min: 10000, cap: 105000 });
    expect(spendRuleOf(1)).toEqual({ min: 1000, cap: 5000 });
  });
  it("一年只鎖一次：總資產後來變了也不動，隔年才重抓", () => {
    const a = nextLocks({}, 2_000_000, none, "2027-01-01");
    expect(a).toEqual({ "2027": { min: 8000, cap: 80000, at: "2027-01-01" } });
    expect(nextLocks(a, 9_000_000, none, "2027-06-01")).toBe(a);
    const b = nextLocks(a, 3_000_000, none, "2028-01-01");
    expect(b["2027"]).toEqual(a["2027"]);
    expect(b["2028"]).toEqual({ min: 12000, cap: 120000, at: "2028-01-01" });
  });
  it("有花費但沒鎖過的舊年份補鎖；未來的年份不鎖", () => {
    expect(Object.keys(nextLocks({}, 2_000_000, { years: ["2026", "2028"], redo: [] }, "2027-01-03"))).toEqual(["2026", "2027"]);
  });
  it("說了重算才重算，同一次只算一遍，留下年初原本的上限", () => {
    const a = nextLocks({}, 2_000_000, none, "2027-01-01"), one = { years: [], redo: ["2027-08-01 14:05"] };
    const b = nextLocks(a, 3_000_000, one, "2027-08-01");
    expect(b["2027"]).toEqual({ min: 12000, cap: 120000, at: "2027-08-01", redo: "2027-08-01 14:05", was: 80000 });
    expect(nextLocks(b, 5_000_000, one, "2027-08-02")).toBe(b);
    const c = nextLocks(b, 4_000_000, { years: [], redo: [...one.redo, "2027-08-01 20:00"] }, "2027-08-01");
    expect(c["2027"]).toMatchObject({ cap: 160000, was: 80000, redo: "2027-08-01 20:00" });
  });
  it("去年說的重算、鎖定之前說的重算都不影響今年", () => {
    const a = nextLocks({}, 2_000_000, none, "2027-01-02");
    expect(nextLocks(a, 5_000_000, { years: [], redo: ["2026-12-31 22:00", "2027-01-01 09:00"] }, "2027-01-05")).toBe(a);
  });
  it("總資產不是正數就當沒抓到；存壞的紀錄略過", () => {
    expect([assetsOf({ totalAssetsTWD: 5 }), assetsOf({ totalAssetsTWD: 0 }), assetsOf({ totalAssetsTWD: "5" }), assetsOf(null), assetsOf({})]).toEqual([5, null, null, null, null]);
    expect(locksOf({ "2027": { min: 1, cap: 2, at: "x" }, bad: {}, "2028": { min: 1 } })).toEqual({ "2027": { min: 1, cap: 2, at: "x" } });
    expect(locksOf(null)).toEqual({});
  });
  it("feed 還沒推過或形狀不對都當空的", () => {
    expect(spendFeedOf(null)).toEqual(none);
    expect(spendFeedOf({ items: [{ d: "2026-03-01" }, { d: 1 }], redo: ["2026-08-01 10:00", "8/1"] })).toEqual({ years: ["2026"], redo: ["2026-08-01 10:00"] });
  });
});
