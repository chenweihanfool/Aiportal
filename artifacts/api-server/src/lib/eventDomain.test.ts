import { describe, expect, it } from "vitest";
import { sanitizeEventDomain } from "./eventDomain";

describe("sanitizeEventDomain", () => {
  it("三個合法值原樣輸出", () => {
    expect(sanitizeEventDomain("work")).toBe("work");
    expect(sanitizeEventDomain("life")).toBe("life");
    expect(sanitizeEventDomain("system")).toBe("system");
  });
  it("去引號、空白並轉小寫", () => {
    expect(sanitizeEventDomain('"Work"')).toBe("work");
    expect(sanitizeEventDomain("'LIFE'")).toBe("life");
    expect(sanitizeEventDomain("  System ")).toBe("system");
  });
  it("其他與缺值一律 null", () => {
    for (const v of ["other", "", "works", undefined, null, 1, {}, ["work"]]) {
      expect(sanitizeEventDomain(v)).toBeNull();
    }
  });
});
