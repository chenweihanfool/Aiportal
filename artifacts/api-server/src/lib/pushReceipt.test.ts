import { describe, expect, it } from "vitest";
import { confirmedAt, FULL_RESEND_MS, needReason, parsePushKey, withConfirmedAt } from "./pushReceipt";

const D = "a".repeat(40);
const NOW = Date.parse("2026-12-25T12:00:00Z");
const row = (over = {}) => ({ digest: D, build: "b1", sentAt: new Date(NOW - 3_600_000), ...over });

describe("needReason", () => {
  it("只有指紋、入口網版本都一樣，而且一天內送過，才不必送", () => {
    expect(needReason(row(), D, NOW, "b1")).toBeNull();
    expect(needReason(undefined, D, NOW, "b1")).toBe("new");
    expect(needReason(row({ digest: "b".repeat(40) }), D, NOW, "b1")).toBe("changed");
    expect(needReason(row(), D, NOW, "b2")).toBe("portal-updated");
    expect(needReason(row({ sentAt: new Date(NOW - FULL_RESEND_MS) }), D, NOW, "b1")).toBe("daily");
  });
});

it("parsePushKey 擋掉格式不對的", () => {
  expect(parsePushKey("feed-topics", D)).toEqual({ feed: "feed-topics", digest: D });
  for (const [f, d] of [["", D], ["A b", D], ["feed-topics", "x"], [undefined, D], ["feed-topics", undefined]]) expect(parsePushKey(f, d)).toBeNull();
});

it("確認時間只會往後，payload 的 computedAt 跟著走、其他欄位不動", () => {
  const stored = new Date("2026-12-25T01:00:00Z"), later = new Date("2026-12-25T03:00:00Z");
  expect(confirmedAt(stored, null)).toBe(stored);
  expect(confirmedAt(later, { checkedAt: stored })).toBe(later);
  const at = confirmedAt(stored, { checkedAt: later });
  expect(withConfirmedAt({ computedAt: "2026-12-25T09:00:00+08:00", a: 1 }, at)).toEqual({ computedAt: "2026-12-25T11:00:00+08:00", a: 1 });
  expect(withConfirmedAt({ computedAt: "2026-12-25T12:00:00+08:00" }, at)).toEqual({ computedAt: "2026-12-25T12:00:00+08:00" });
  expect(withConfirmedAt({ a: 1 }, at)).toEqual({ a: 1 });
  expect(withConfirmedAt([1], at)).toEqual([1]);
});
