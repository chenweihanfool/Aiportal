import { describe, expect, it } from "vitest"
import { FEED_PAGES } from "../feeds/registry"
import { enrichPushers, NON_FEED_META, parsePushers } from "./pusherHealth"

describe("parsePushers", () => {
  it("returns null when the pusher does not send the field", () => {
    expect(parsePushers(undefined)).toBeNull()
    expect(parsePushers({})).toBeNull()
  })
  it("keeps valid rows, drops rows without feed, clamps unknown level to warn", () => {
    const r = parsePushers([
      { feed: "hermes-graph", level: "ok", lastOk: "2026-10-09T15:05:00+08:00", ageMin: 3.2, expectedEveryMin: 10, okCount: 5 },
      { level: "ok" },
      { feed: "hermes-usage", level: "weird", lastError: "x".repeat(500) },
    ])!
    expect(r.map((x) => x.feed)).toEqual(["hermes-graph", "hermes-usage"])
    expect(r[0]).toMatchObject({ level: "ok", ageMin: 3.2, okCount: 5, failCount: 0, path: null })
    expect(r[0]).not.toHaveProperty("label")
    expect(r[0]).not.toHaveProperty("page")
    expect(r[1]!.level).toBe("warn")
    expect(r[1]!.lastError).toHaveLength(200)
  })
  it("dataEveryMin：有帶就保留（含 null＝有變動才送）；沒帶（舊 pusher）就不出現這個鍵", () => {
    const r = parsePushers([
      { feed: "hermes-graph", dataEveryMin: 120 },
      { feed: "hermes-trips", dataEveryMin: null },
      { feed: "hermes-usage" },
      { feed: "hermes-doc", dataEveryMin: "bad" },
    ])!
    expect(r[0]!.dataEveryMin).toBe(120)
    expect(r[1]).toHaveProperty("dataEveryMin", null)
    expect(r[2]).not.toHaveProperty("dataEveryMin")
    expect(r[3]!.dataEveryMin).toBeNull()
  })
})

describe("enrichPushers", () => {
  it("null／undefined 原樣回 null", () => {
    expect(enrichPushers(null)).toBeNull()
    expect(enrichPushers(undefined)).toBeNull()
  })
  it("feed-* 讀 FEED_REGISTRY、非 feed 讀小表、不認得的保留原代號並歸其他", () => {
    const rows = parsePushers([
      { feed: "feed-topics", level: "ok" },
      { feed: "feed-sea-world", level: "warn" },
      { feed: "hermes-graph", level: "ok" },
      { feed: "ollama-balance", level: "ok" },
      { feed: "future-new-source", level: "crit" },
    ])!
    const out = enrichPushers(rows)!
    expect(out.map((r) => [r.feed, r.label, r.page])).toEqual([
      ["feed-topics", "主題頁", "知識"],
      ["feed-sea-world", "海圖", "一片海"],
      ["hermes-graph", "關係圖", "知識"],
      ["ollama-balance", "餘額", "系統"],
      ["future-new-source", "future-new-source", "其他"],
    ])
  })
  it("非 feed 小表每筆都有純中文名稱與合法頁面", () => {
    for (const [k, v] of Object.entries(NON_FEED_META)) {
      expect(v.label.trim().length, k).toBeGreaterThan(0)
      expect(/[A-Za-z]/.test(v.label.replace(/AI/g, "")), `${k}: ${v.label}`).toBe(false)
      expect(FEED_PAGES.includes(v.page), `${k}: ${v.page}`).toBe(true)
    }
  })
})
