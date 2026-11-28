import { describe, expect, it } from "vitest";
import { parsePersonName } from "./companionActions";
import { hasControlChar, isRowId } from "./inputGuards";

describe("inputGuards", () => {
  it("isRowId：1～2^31−1 的整數", () => {
    expect([1, 2_147_483_647].every(isRowId)).toBe(true);
    expect([0, -1, 1.5, 2_147_483_648, 1e20, Number.NaN].some(isRowId)).toBe(false);
  });
  it("控制字元（含 NUL）擋掉，中文、空白、斜線、百分比照收", () => {
    expect(hasControlChar(`a${String.fromCharCode(0)}b`)).toBe(true);
    expect(hasControlChar("阿明 / 50%")).toBe(false);
    expect(parsePersonName(`a${String.fromCharCode(0)}b`)).toBeNull();
    expect(parsePersonName(" 阿明 ")).toBe("阿明");
  });
});
