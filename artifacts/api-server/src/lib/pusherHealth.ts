import type { PusherHealth } from "@workspace/db"
import { FEED_REGISTRY, type FeedPage } from "../feeds/registry"

// 入口網推送健康（kb-pipeline 的 kbcore/portal_push.health()，由 status pusher 帶上）：驗證、截斷後原樣存。
// 不是陣列就回 null（舊 pusher 不送這欄），讀端不顯示這區。
const LEVELS = new Set(["ok", "warn", "crit"])
const s = (v: unknown, max: number): string | null => (typeof v === "string" && v ? v.slice(0, max) : null)
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

/** 非 feed-* 推送來源的中文名與所屬頁面（唯一來源；feed-* 一律讀 FEED_REGISTRY）。 */
export const NON_FEED_META: Record<string, { label: string; page: FeedPage }> = {
  "hermes-graph": { label: "關係圖", page: "知識" },
  "hermes-doc": { label: "事件內文", page: "知識" },
  "hermes-trips": { label: "遊記", page: "一片海" },
  "hermes-places": { label: "地點", page: "一片海" },
  "hermes-ideas": { label: "想法庫", page: "想法" },
  "hermes-timeline": { label: "日週月報", page: "時間" },
  "hermes-status": { label: "主機狀態", page: "系統" },
  "hermes-activity": { label: "近期活動", page: "系統" },
  "hermes-pipeline": { label: "管線狀態", page: "系統" },
  "social-index": { label: "關係分數", page: "系統" },
  "life-score": { label: "知識庫健康", page: "系統" },
  "hermes-usage": { label: "模型用量", page: "系統" },
  "ollama-balance": { label: "餘額", page: "系統" },
  "mind-engagement": { label: "心智紀錄", page: "系統" },
}

export function pusherMeta(feed: string): { label: string; page: string } {
  if (feed.startsWith("feed-")) {
    const def = FEED_REGISTRY[feed.slice(5)]
    if (def) return { label: def.label, page: def.page }
  }
  const fixed = NON_FEED_META[feed]
  if (fixed) return fixed
  return { label: feed, page: "其他" }
}

/** GET /api/hermes-status 回傳前補上每列的中文名與所屬頁面（不寫進資料庫，新增登記即自動生效）。 */
export function enrichPushers(rows: PusherHealth[] | null | undefined): PusherHealth[] | null {
  if (!rows) return null
  return rows.map((r) => ({ ...r, ...pusherMeta(r.feed) }))
}

export function parsePushers(raw: unknown): PusherHealth[] | null {
  if (!Array.isArray(raw)) return null
  return raw.slice(0, 100).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>
    const feed = s(o["feed"], 40)
    if (!feed) return []
    const level = LEVELS.has(o["level"] as string) ? (o["level"] as PusherHealth["level"]) : "warn"
    return [{
      feed, level, path: s(o["path"], 80), lastOk: s(o["lastOk"], 40), lastFail: s(o["lastFail"], 40),
      lastError: s(o["lastError"], 200), ageMin: n(o["ageMin"]), expectedEveryMin: n(o["expectedEveryMin"]),
      ...("dataEveryMin" in o ? { dataEveryMin: n(o["dataEveryMin"]) } : {}), // 沒帶（舊 pusher）≠ 帶 null（有變動才送）
      ...("lastChange" in o ? { lastChange: s(o["lastChange"], 40), lastSent: s(o["lastSent"], 40), items: n(o["items"]), reason: s(o["reason"], 200) } : {}),
      bytes: n(o["bytes"]), okCount: n(o["okCount"]) ?? 0, failCount: n(o["failCount"]) ?? 0,
    }]
  })
}
