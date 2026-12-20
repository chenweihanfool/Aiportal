import { describe, expect, it } from "vitest";
import { latestPerCase, parseAfter, parseCaseStatusBody } from "./caseStatus";

describe("latestPerCase", () => {
  it("空陣列回空陣列", () => {
    expect(latestPerCase([])).toEqual([]);
  });
  it("同案多筆取 id 最大（與輸入順序無關）", () => {
    const rows = [
      { id: 5, caseName: "甲案", status: "active" },
      { id: 2, caseName: "甲案", status: "closed" },
      { id: 9, caseName: "甲案", status: "closed" },
    ];
    expect(latestPerCase(rows)).toEqual([{ id: 9, caseName: "甲案", status: "closed" }]);
  });
  it("多案依 caseName 排序", () => {
    const rows = [
      { id: 1, caseName: "乙案" },
      { id: 2, caseName: "丙案" },
      { id: 3, caseName: "甲案" },
      { id: 4, caseName: "乙案" },
    ];
    const out = latestPerCase(rows);
    expect(out.map((r) => r.caseName)).toEqual(["丙案", "乙案", "甲案"].sort());
    expect(out.find((r) => r.caseName === "乙案")?.id).toBe(4);
  });
});

describe("parseCaseStatusBody", () => {
  it("合法並去頭尾空白", () => {
    expect(parseCaseStatusBody({ caseName: "  案A ", status: "closed" })).toEqual({ caseName: "案A", status: "closed" });
  });
  it("不合法回繁中訊息", () => {
    expect(parseCaseStatusBody(null)).toBe("body 必須是物件");
    expect(parseCaseStatusBody([])).toBe("body 必須是物件");
    expect(parseCaseStatusBody({ caseName: "a", status: "closed", x: 1 })).toBe("不接受的欄位：x");
    expect(parseCaseStatusBody({ status: "closed" })).toBe("caseName 必須是字串");
    expect(parseCaseStatusBody({ caseName: "   ", status: "closed" })).toBe("caseName 必須是 1–200 字");
    expect(parseCaseStatusBody({ caseName: "a".repeat(201), status: "closed" })).toBe("caseName 必須是 1–200 字");
    expect(parseCaseStatusBody({ caseName: "a\nb", status: "closed" })).toBe("caseName 不可含換行");
    expect(parseCaseStatusBody({ caseName: "a", status: "open" })).toBe("status 必須是 closed 或 active");
  });
  it("200 字剛好可過", () => {
    expect(typeof parseCaseStatusBody({ caseName: "a".repeat(200), status: "active" })).toBe("object");
  });
});

describe("parseAfter", () => {
  it("缺省 0、合法整數", () => {
    expect(parseAfter(undefined)).toBe(0);
    expect(parseAfter("12")).toBe(12);
  });
  it("不合法回字串", () => {
    for (const v of ["-1", "1.5", "", " 1", "abc", ["1", "2"], "2147483648"]) {
      expect(typeof parseAfter(v)).toBe("string");
    }
  });
});
