// 幸福指數抽屜（5.3.0 改版）的純邏輯：最近好不好、為什麼（六面向這週 vs 上週）、什麼事讓你變好（合併表）、規律。
// 使用者 2026-12-18：「入口網幸福指數點進去這一頁能否重新設計 不管是內容或視覺都是」→ 選「我最近好不好、為什麼」當主軸、
// 「合併重疊、次要的收合」、延續深色 Meridian；看過樣品後「照這版實作」。
// 只用既有資料：/api/happiness/history 的 displayedScore 與每天各面向分數（components）、/api/daily-life 的生活項目。
import type { HhiHistoryPoint } from './boardApi'
import { INSIGHT_KEYS, MIN_INSIGHT_DAYS, MIN_RECIPE_DAYS, SCALE_SINCE } from './companion'
import { DIMENSIONS } from './dimensions'
import { shiftDate } from './diaryDigest'
import type { DailyLife } from './milestones'

export interface DayPoint { date: string; v: number; components?: Record<string, number | null> }

const avg = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length
const round1 = (x: number): number => Math.round(x * 10) / 10
/** 平均至少要幾天才算（7 天窗） */
export const MIN_WINDOW_DAYS = 3

/** 近 n 天（含 today）的有效分數，日期遞增；舊公式（legacy）與非有限數字不算 */
export function hhiSeries(history: readonly HhiHistoryPoint[], today: string, n: number): DayPoint[] {
  const start = shiftDate(today, -(n - 1))
  const byDate = new Map<string, DayPoint>()
  for (const h of history) {
    const date = typeof h?.date === 'string' ? h.date.slice(0, 10) : ''
    if (!date || date < start || date > today || h.formula === 'legacy' || !Number.isFinite(h.displayedScore)) continue
    byDate.set(date, { date, v: h.displayedScore, components: h.components })
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

const inRange = (pts: readonly DayPoint[], from: string, to: string) => pts.filter((p) => p.date >= from && p.date <= to)

export interface NowSummary {
  latest: DayPoint | null
  /** 近 7 天（含今天）平均；不到 MIN_WINDOW_DAYS 天＝null */
  avg7: number | null
  /** 再往前 7 天的平均 */
  prev7: number | null
  /** avg7 − prev7（一位小數） */
  diff: number | null
  best7: DayPoint | null
  worst7: DayPoint | null
  /** 近 7 天裡出現了近 30 天最高分（那一天），沒有＝null */
  peak30: DayPoint | null
}

export function nowSummary(series30: readonly DayPoint[], today: string): NowSummary {
  const last = inRange(series30, shiftDate(today, -6), today)
  const prev = inRange(series30, shiftDate(today, -13), shiftDate(today, -7))
  const avg7 = last.length >= MIN_WINDOW_DAYS ? round1(avg(last.map((p) => p.v))) : null
  const prev7 = prev.length >= MIN_WINDOW_DAYS ? round1(avg(prev.map((p) => p.v))) : null
  const pick = (xs: readonly DayPoint[], better: (a: number, b: number) => boolean) =>
    xs.reduce<DayPoint | null>((m, p) => (m === null || better(p.v, m.v) ? p : m), null)
  const best7 = pick(last, (a, b) => a > b)
  const worst7 = pick(last, (a, b) => a < b)
  const max30 = pick(series30, (a, b) => a > b)
  return {
    latest: series30.length > 0 ? series30[series30.length - 1]! : null,
    avg7, prev7,
    diff: avg7 !== null && prev7 !== null ? round1(avg7 - prev7) : null,
    best7, worst7,
    peak30: max30 && series30.length >= 14 && last.some((p) => p.date === max30.date) ? max30 : null,
  }
}

export interface DimWeek {
  key: string; label: string; icon: string
  /** 近 7 天最後一筆有值的分數 */
  current: number | null
  /** 近 7 天平均 − 前 7 天平均；任一邊不到 MIN_WINDOW_DAYS 天＝null */
  delta: number | null
}

const compOf = (p: DayPoint, key: string): number | null => {
  const v = p.components?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** 六面向這週 vs 上週，依變化由高到低（算不出來的排最後，保持註冊表順序） */
export function dimWeek(series30: readonly DayPoint[], today: string): DimWeek[] {
  const last = inRange(series30, shiftDate(today, -6), today)
  const prev = inRange(series30, shiftDate(today, -13), shiftDate(today, -7))
  const rows = DIMENSIONS.map((d): DimWeek => {
    const a = last.map((p) => compOf(p, d.key)).filter((v): v is number => v !== null)
    const b = prev.map((p) => compOf(p, d.key)).filter((v): v is number => v !== null)
    return {
      key: d.key, label: d.label, icon: d.icon,
      current: a.length > 0 ? Math.round(a[a.length - 1]!) : null,
      delta: a.length >= MIN_WINDOW_DAYS && b.length >= MIN_WINDOW_DAYS ? round1(avg(a) - avg(b)) : null,
    }
  })
  return rows.map((r, i) => ({ r, i })).sort((x, y) => {
    if (x.r.delta === null || y.r.delta === null) return x.r.delta === null ? (y.r.delta === null ? x.i - y.i : 1) : -1
    return y.r.delta - x.r.delta || x.i - y.i
  }).map((x) => x.r)
}

/** 近 30 天最常是最低分的面向（當天至少 4 個面向有分數才算） */
export function weakestOften(series30: readonly DayPoint[]): { label: string; icon: string; count: number; total: number } | null {
  const counts = new Map<string, number>()
  let total = 0
  for (const p of series30) {
    const vals = DIMENSIONS.map((d) => ({ d, v: compOf(p, d.key) })).filter((x): x is { d: typeof x.d; v: number } => x.v !== null)
    if (vals.length < 4) continue
    total += 1
    const min = vals.reduce((m, x) => (x.v < m.v ? x : m))
    counts.set(min.d.key, (counts.get(min.d.key) ?? 0) + 1)
  }
  if (total === 0) return null
  const [key, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!
  const d = DIMENSIONS.find((x) => x.key === key)!
  return { label: d.label, icon: d.icon, count, total }
}

export interface DayDetail {
  date: string
  v: number
  /** 跟前一天比（前一天沒分數＝null） */
  delta: number | null
  /** 面向變化 |Δ|≥1，依 |Δ| 由大到小 */
  dims: Array<{ label: string; icon: string; d: number }>
  /** 生活面的事（見人、新店、旅行、運動、作品、心得） */
  life: Array<{ tag: string; text: string }>
}

export function lifeItems(life: DailyLife | null, date: string): DayDetail['life'] {
  const l = life?.[date]
  if (!l) return []
  const out: DayDetail['life'] = []
  if (l.socialPeople > 0) out.push({ tag: '見人', text: l.socialNames.length > 0 ? l.socialNames.join('、') : `${l.socialPeople} 人` })
  if (l.reconnected.length > 0) out.push({ tag: '久違重聯', text: l.reconnected.join('、') })
  for (const p of l.newPlaces) out.push({ tag: '新店', text: p })
  if (l.trip) out.push({ tag: '旅行', text: l.trip })
  if (l.workouts.length > 0) out.push({ tag: '運動', text: l.workouts.join('、') })
  for (const w of l.works) out.push({ tag: '作品', text: `${w.title}（${'★'.repeat(Math.max(0, Math.min(5, Math.round(w.stars))))}）` })
  for (const x of l.insights) out.push({ tag: '心得', text: x.text })
  return out
}

export function dayDetail(series: readonly DayPoint[], life: DailyLife | null, date: string): DayDetail | null {
  const i = series.findIndex((p) => p.date === date)
  if (i < 0) return null
  const p = series[i]!
  const prev = i > 0 && series[i - 1]!.date === shiftDate(date, -1) ? series[i - 1]! : null
  const dims = prev
    ? DIMENSIONS.map((d) => {
      const a = compOf(p, d.key), b = compOf(prev, d.key)
      return { label: d.label, icon: d.icon, d: a !== null && b !== null ? Math.round(a - b) : 0 }
    }).filter((x) => Math.abs(x.d) >= 1).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    : []
  return { date, v: p.v, delta: prev ? Math.round(p.v - prev.v) : null, dims, life: lifeItems(life, date) }
}

export interface RecipeRow {
  label: string
  /** 有做的天數（隔天也有分數的才算） */
  yes: number
  no: number
  /** 有做 vs 沒做的日子，隔天分數變化的平均差；兩邊不到 MIN_INSIGHT_DAYS 天＝null */
  diff: number | null
  /** 1～3：兩邊較少那邊的天數 <10／10～19／≥20 */
  confidence: 1 | 2 | 3
  /** 上個月單月的同一算法（每邊至少 MIN_RECIPE_DAYS 天，四項都算，不像 monthlyRecipe 只留前 3）；沒有＝null */
  lastMonth: number | null
}

/**
 * 「什麼事讓你變好」合併表：原本的分組平均（activityInsight）與上月配方（monthlyRecipe）併成一張，
 * 算法相同（做了那件事的日子 vs 沒做的日子，隔天分數的變化差），只是期間不同。
 */
export function recipeTable(history: readonly HhiHistoryPoint[], life: DailyLife | null, prevYm: string): RecipeRow[] {
  if (!life) return []
  const score = new Map(history.filter((h) => h.date >= SCALE_SINCE && h.formula !== 'legacy' && Number.isFinite(h.displayedScore))
    .map((h) => [h.date.slice(0, 10), h.displayedScore]))
  return INSIGHT_KEYS.map((k): RecipeRow => {
    const yes: number[] = []
    const no: number[] = []
    const mYes: number[] = []
    const mNo: number[] = []
    for (const [d, v] of score) {
      const next = score.get(shiftDate(d, 1))
      if (next === undefined) continue
      const l = life[d]
      const did = !!l && k.has(l)
      ;(did ? yes : no).push(next - v)
      if (d.slice(0, 7) === prevYm) (did ? mYes : mNo).push(next - v)
    }
    const n = Math.min(yes.length, no.length)
    const mn = Math.min(mYes.length, mNo.length)
    return {
      label: k.label, yes: yes.length, no: no.length,
      diff: n >= MIN_INSIGHT_DAYS ? round1(avg(yes) - avg(no)) : null,
      confidence: n >= 20 ? 3 : n >= 10 ? 2 : 1,
      lastMonth: mn >= MIN_RECIPE_DAYS ? round1(avg(mYes) - avg(mNo)) : null,
    }
  })
}

export interface Pattern {
  bestWeekday: { name: string; avg: number } | null
  worstWeekday: { name: string; avg: number } | null
  stdDev: number | null
  stability: string | null
  /** 近 7 天比前一天高的天數、再往前 7 天的同一數字 */
  upDays7: number
  upDaysPrev7: number
}

const WEEKDAY = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']

export function pattern(series: readonly DayPoint[], today: string): Pattern {
  const groups = new Map<number, number[]>()
  for (const p of series) {
    const w = new Date(`${p.date}T00:00:00Z`).getUTCDay()
    groups.set(w, [...(groups.get(w) ?? []), p.v])
  }
  const wk = [...groups.entries()].filter(([, xs]) => xs.length >= 2).map(([w, xs]) => ({ name: WEEKDAY[w]!, avg: round1(avg(xs)) }))
  const enough = series.length >= 14 && wk.length >= 2
  const best = enough ? wk.reduce((m, x) => (x.avg > m.avg ? x : m)) : null
  const worst = enough ? wk.reduce((m, x) => (x.avg < m.avg ? x : m)) : null
  let stdDev: number | null = null
  if (series.length >= 7) {
    const m = avg(series.map((p) => p.v))
    stdDev = round1(Math.sqrt(avg(series.map((p) => (p.v - m) ** 2))))
  }
  const byDate = new Map(series.map((p) => [p.date, p.v]))
  const ups = (from: number, to: number) => {
    let c = 0
    for (let i = from; i <= to; i++) {
      const d = shiftDate(today, -i)
      const v = byDate.get(d), pv = byDate.get(shiftDate(d, -1))
      if (v !== undefined && pv !== undefined && v > pv) c += 1
    }
    return c
  }
  return {
    bestWeekday: best, worstWeekday: best && worst && best.name !== worst.name ? worst : null,
    stdDev, stability: stdDev === null ? null : stdDev < 3 ? '很穩' : stdDev < 6 ? '正常起伏' : '起伏大',
    upDays7: ups(0, 6), upDaysPrev7: ups(7, 13),
  }
}
