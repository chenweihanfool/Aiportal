import { describe, expect, it } from "vitest"
import { DEFAULT_USD_PER_CALL, downsampleEntries, forecastOllama, observedUsdPerDay, sanitizeBalance, shouldSkipAutoBalance, sanitizeUsageDays } from "./usageForecast"

const days = (calls: number[], start = "2026-10-01") =>
  calls.map((c, i) => ({ date: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), calls: c }))
const at = (iso: string, balanceUsd: number) => ({ enteredAt: iso, balanceUsd })
const NOW = new Date("2026-10-08T12:00:00Z")

describe("observedUsdPerDay", () => {
  it("needs snapshots spanning at least 24h", () => {
    expect(observedUsdPerDay([at("2026-10-08T00:00:00Z", 30)], NOW)).toBeNull()
    expect(observedUsdPerDay([at("2026-10-08T00:00:00Z", 30), at("2026-10-08T06:00:00Z", 29)], NOW)).toBeNull()
    expect(observedUsdPerDay([at("2026-10-07T00:00:00Z", 30), at("2026-10-07T20:00:00Z", 29)], NOW)).toBeNull()
  })
  it("computes dollars per day from the balance drop", () => {
    const r = observedUsdPerDay([at("2026-10-06T00:00:00Z", 35), at("2026-10-08T00:00:00Z", 30)], NOW)
    expect(r).toBeCloseTo(2.5, 3)
  })
  it("restarts after a top-up instead of counting it as negative spend", () => {
    const r = observedUsdPerDay([at("2026-10-01T00:00:00Z", 10), at("2026-10-05T00:00:00Z", 55), at("2026-10-07T00:00:00Z", 50)], NOW)
    expect(r).toBeCloseTo(2.5, 3)
  })
  it("ignores snapshots older than 7 days", () => {
    // 10-01 那筆在 7 天窗外；只算 10-06→10-08 的 35→30
    const r = observedUsdPerDay([at("2026-10-01T00:00:00Z", 59), at("2026-10-06T00:00:00Z", 35), at("2026-10-08T00:00:00Z", 30)], NOW)
    expect(r).toBeCloseTo(2.5, 3)
  })
  it("keeps using the whole week across small auto top-ups", () => {
    // 10-02 12:00 起每天花 $2，中間 10-05 自動補點 +$5；補點不算花費、也不從頭起算
    const r = observedUsdPerDay([
      at("2026-10-02T12:00:00Z", 20), at("2026-10-03T12:00:00Z", 18), at("2026-10-04T12:00:00Z", 16),
      at("2026-10-05T00:00:00Z", 15), at("2026-10-05T00:10:00Z", 20),
      at("2026-10-05T12:00:00Z", 19), at("2026-10-06T12:00:00Z", 17), at("2026-10-07T12:00:00Z", 15), at("2026-10-08T12:00:00Z", 13),
    ], NOW)
    expect(r).toBeCloseTo(2, 3)
  })
  it("does not swing with busy or quiet hours once a full week of 10-minute snapshots is in", () => {
    // 白天（台北 08–24 時）每 10 分鐘花 $0.02、夜裡 $0.005，跑 7 天；不管 now 落在忙時或閒時，速度都接近整週平均
    const build = (endIso: string) => {
      const end = Date.parse(endIso)
      const out: Array<{ enteredAt: string; balanceUsd: number }> = []
      let bal = 60
      for (let t = end - 7 * 86_400_000 + 600_000; t <= end; t += 600_000) {
        const h = new Date(t + 8 * 3_600_000).getUTCHours()
        bal -= h >= 8 ? 0.02 : 0.005
        out.push({ enteredAt: new Date(t).toISOString(), balanceUsd: Math.round(bal * 10000) / 10000 })
      }
      return out
    }
    const daily = 16 * 6 * 0.02 + 8 * 6 * 0.005 // 2.16
    const busy = observedUsdPerDay(build("2026-10-08T06:00:00Z"), new Date("2026-10-08T06:00:00Z"))! // 台北 14 時
    const quiet = observedUsdPerDay(build("2026-10-08T20:00:00Z"), new Date("2026-10-08T20:00:00Z"))! // 台北 04 時
    expect(Math.abs(busy - daily) / daily).toBeLessThan(0.03)
    expect(Math.abs(quiet - daily) / daily).toBeLessThan(0.03)
    // 舊寫法只看最新 20 筆（約 3 小時），兩個時段會差好幾倍；這裡要求差不到 5%
    expect(Math.abs(busy - quiet) / daily).toBeLessThan(0.05)
  })
  it("returns null when the balance did not drop", () => {
    expect(observedUsdPerDay([at("2026-10-06T00:00:00Z", 30), at("2026-10-08T00:00:00Z", 30)], NOW)).toBeNull()
  })
})

describe("forecastOllama", () => {
  const base = { today: "2026-10-08", now: NOW, refillAt: "2026-10-29" }

  it("estimates from calls when only one balance snapshot exists", () => {
    const f = forecastOllama({ ...base, days: days([1000, 1000, 1000, 1000, 1000, 1000, 1000]), entries: [at("2026-10-08T04:00:00Z", 29.31)] })
    expect(f.source).toBe("estimated")
    expect(f.callsPerDay).toBe(1000)
    expect(f.usdPerDay).toBeCloseTo(1000 * DEFAULT_USD_PER_CALL, 2)
    expect(f.balanceUsd).toBe(29.31)
    expect(f.daysToRefill).toBe(21)
    expect(f.daysUntilEmpty).toBeGreaterThan(0)
  })

  it("prefers the observed burn rate and flags a shortfall before the refill", () => {
    const f = forecastOllama({ ...base, days: days([1, 1, 1, 1, 1, 1, 1]), entries: [at("2026-10-06T00:00:00Z", 35), at("2026-10-08T00:00:00Z", 30)] })
    expect(f.source).toBe("observed")
    expect(f.usdPerDay).toBeCloseTo(2.5, 3)
    expect(f.daysUntilEmpty).toBe(12)
    expect(f.emptyDate).toBe("2026-10-20")
    expect(f.shortfallUsd).toBeCloseTo(2.5 * 21 - 30, 2)
    expect(f.level).toBe("warn")
  })

  it("is ok when the balance outlasts the refill date", () => {
    const f = forecastOllama({ ...base, days: [], entries: [at("2026-10-06T00:00:00Z", 60), at("2026-10-08T00:00:00Z", 58)] })
    expect(f.shortfallUsd).toBeNull()
    expect(f.level).toBe("ok")
  })

  it("goes critical when under 3 days remain", () => {
    const f = forecastOllama({ ...base, days: [], entries: [at("2026-10-06T00:00:00Z", 10), at("2026-10-08T00:00:00Z", 4)] })
    expect(f.daysUntilEmpty).toBeCloseTo(1.3, 1)
    expect(f.level).toBe("crit")
  })

  it("does not use today's partial day and reports no data honestly", () => {
    const f = forecastOllama({ ...base, days: [{ date: "2026-10-08", calls: 600 }], entries: [] })
    expect(f.callsPerDay).toBeNull()
    expect(f.source).toBe("none")
    expect(f.daysUntilEmpty).toBeNull()
    expect(f.level).toBe("ok")
  })
})

describe("downsampleEntries", () => {
  it("keeps the last snapshot of each hour and always the latest", () => {
    const out = downsampleEntries([
      at("2026-10-08T01:00:00Z", 30), at("2026-10-08T01:10:00Z", 29.9), at("2026-10-08T01:50:00Z", 29.8),
      at("2026-10-08T02:00:00Z", 29.7), at("2026-10-08T02:20:00Z", 29.6),
    ])
    expect(out.map((e) => e.balanceUsd)).toEqual([29.8, 29.6])
  })
  it("sorts unsorted input and drops bad dates", () => {
    const out = downsampleEntries([at("2026-10-08T03:00:00Z", 1), at("bad", 9), at("2026-10-08T01:00:00Z", 2)])
    expect(out.map((e) => e.balanceUsd)).toEqual([2, 1])
  })
})

describe("sanitizeUsageDays", () => {
  it("keeps valid days and drops garbage", () => {
    const out = sanitizeUsageDays([
      { date: "2026-10-07", models: { "deepseek-v4.1-flash": { calls: 1300, inputTokens: 5, outputTokens: 6, cacheReadTokens: 7 }, "": { calls: 1 } } },
      { date: "bad", models: {} },
      { date: "2026-10-06", models: [] },
      null,
    ])
    expect(out).toHaveLength(1)
    expect(Object.keys(out[0]!.models)).toEqual(["deepseek-v4.1-flash"])
    expect(out[0]!.models["deepseek-v4.1-flash"]!.calls).toBe(1300)
  })
  it("clamps negatives and non-numbers to 0", () => {
    const out = sanitizeUsageDays([{ date: "2026-10-07", models: { m: { calls: -5, inputTokens: "x" } } }])
    expect(out[0]!.models["m"]).toEqual({ calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 })
  })
  it("returns [] for non-arrays", () => {
    expect(sanitizeUsageDays({})).toEqual([])
  })
})

describe("sanitizeBalance", () => {
  it("accepts a normal entry and defaults the cap to 60", () => {
    expect(sanitizeBalance({ balanceUsd: 29.31, refillAt: "2026-10-29", monthUsedUsd: 50.69 })).toEqual({ balanceUsd: 29.31, capUsd: 60, refillAt: "2026-10-29", monthUsedUsd: 50.69, note: null })
  })
  it("explains what is wrong in plain words", () => {
    expect(sanitizeBalance({})).toMatch(/餘額/)
    expect(sanitizeBalance({ balanceUsd: -1 })).toMatch(/餘額/)
    expect(sanitizeBalance({ balanceUsd: 5, refillAt: "10/29" })).toMatch(/YYYY-MM-DD/)
    expect(sanitizeBalance({ balanceUsd: 5, monthUsedUsd: "x" })).toMatch(/本月已用/)
    expect(sanitizeBalance(null)).toMatch(/餘額/)
  })
})

describe("shouldSkipAutoBalance", () => {
  const now = new Date("2026-10-17T10:00:00Z")
  const latest = { enteredAt: "2026-10-17T09:30:00Z", balanceUsd: 72.5, refillAt: "2026-10-15", monthUsedUsd: 27.5 }
  const auto = { balanceUsd: 72.5, capUsd: 100, refillAt: "2026-10-15", monthUsedUsd: 27.5, note: "auto" }
  it("skips an unchanged auto push within the hour", () => {
    expect(shouldSkipAutoBalance(auto, latest, now)).toBe(true)
  })
  it("writes when the balance changed, or as an hourly heartbeat", () => {
    expect(shouldSkipAutoBalance({ ...auto, balanceUsd: 72.4 }, latest, now)).toBe(false)
    expect(shouldSkipAutoBalance(auto, { ...latest, enteredAt: "2026-10-17T08:30:00Z" }, now)).toBe(false)
  })
  it("always writes manual entries and the first entry", () => {
    expect(shouldSkipAutoBalance({ ...auto, note: null }, latest, now)).toBe(false)
    expect(shouldSkipAutoBalance(auto, null, now)).toBe(false)
  })
})
