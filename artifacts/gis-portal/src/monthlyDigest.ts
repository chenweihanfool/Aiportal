// 月度精華（4.5.0）：取代每月 1～7 日的「你的幸福配方」卡。全部用前端已經有的資料組出來（幸福指數歷史、想法、地點、判準、陪伴的社交日），
// 只有「那天的事」要另外讀日記（抽屜打開時才讀）。純函式，不碰網路。規格：~/.claude/pm/runs/onthisday-monthly/spec.md B。
// 使用者 2026-12-03：「什麼事讓你變好」要「一個具體的事件 或 一連串的事件」→ 不再用分組平均；「生活加工作都算」。
import type { HhiHistoryPoint, IdeaItem } from './boardApi'
import type { SocialDay } from './companion'
import { SCALE_SINCE, prevMonth } from './companion'
import type { FoodPlace } from './foodMap'
import type { Principle } from './principleModel'
import { shiftDate } from './diaryDigest'
import { RANK, type NowCard } from './nowCards'

/** 一個月至少要有幾天分數才出精華（太少的話折線、精選都沒意義） */
export const MIN_DIGEST_DAYS = 10
/** 判準的這幾種動作才算「改了字」（印證不改字） */
const PRINCIPLE_CHANGES = new Set(['立', '改寫', '收窄', '併入', '推翻'])
const TPE_OFFSET_MS = 8 * 3_600_000

export interface DayScore { date: string; v: number }
export interface DigestPick { date: string; v: number; kind: 'high' | 'low' }
export interface DigestJump { date: string; v: number; delta: number }
export interface DigestStreak { from: string; to: string; gain: number; days: DayScore[] }
export interface PrincipleChange { name: string; act: string; date: string; before: string | null; after: string; why: string }

export interface MonthlyDigest {
  ym: string
  days: DayScore[]
  avg: number
  /** 上個月的月均；上個月不足 MIN_DIGEST_DAYS 天回 null */
  prevAvg: number | null
  /** 當月起伏最大的面向（components 的最大值－最小值） */
  swing: { key: string; range: number } | null
  ideasDone: Array<{ id: string; title: string; date: string }>
  newPlaces: Array<{ name: string; area: string | null; visited: boolean; date: string }>
  principles: PrincipleChange[]
  topPeople: Array<{ name: string; days: number }>
  socialDays: number
  /** 日記精選：最高 2 天＋最低 1 天 */
  picks: DigestPick[]
  /** 最長的連續上升（≥3 天）；沒有回 null */
  streak: DigestStreak | null
  /** 比前一天漲最多的 3 天 */
  jumps: DigestJump[]
}

export interface DigestInput {
  ym: string
  history: readonly HhiHistoryPoint[]
  ideas: readonly IdeaItem[]
  places: readonly FoodPlace[]
  principles: readonly Principle[]
  socialDays: readonly SocialDay[]
}

/** ISO 時間 → 台北日期 YYYY-MM-DD；壞掉回 null */
export function taipeiDay(at: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at
  const ms = Date.parse(at)
  if (!Number.isFinite(ms)) return null
  return new Date(ms + TPE_OFFSET_MS).toISOString().slice(0, 10)
}

/** 同一把尺（SCALE_SINCE 之後、不是 legacy）的分數表 */
export function scoreMap(history: readonly HhiHistoryPoint[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const h of history) {
    const d = h.date.slice(0, 10)
    if (d < SCALE_SINCE || h.formula === 'legacy' || !Number.isFinite(h.displayedScore)) continue
    m.set(d, h.displayedScore)
  }
  return m
}

const round1 = (x: number) => Math.round(x * 10) / 10
const avgOf = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length

function monthScores(scores: Map<string, number>, ym: string): DayScore[] {
  return [...scores].filter(([d]) => d.slice(0, 7) === ym).sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, v }))
}

/** 最長的連續上升：相鄰兩天都要有分數且後一天比較高；長度相同取比較早的；<3 天回 null */
export function longestRise(days: readonly DayScore[]): DigestStreak | null {
  let best: DayScore[] = []
  let cur: DayScore[] = []
  for (const d of days) {
    const last = cur[cur.length - 1]
    if (last && shiftDate(last.date, 1) === d.date && d.v > last.v) cur.push(d)
    else cur = [d]
    if (cur.length > best.length) best = [...cur]
  }
  if (best.length < 3) return null
  return { from: best[0]!.date, to: best[best.length - 1]!.date, gain: round1(best[best.length - 1]!.v - best[0]!.v), days: best }
}

/** 比前一天漲最多的 n 天（前一天要有分數、漲幅 >0）；同漲幅取比較早的 */
export function topJumps(days: readonly DayScore[], scores: Map<string, number>, n = 3): DigestJump[] {
  const out: DigestJump[] = []
  for (const d of days) {
    const prev = scores.get(shiftDate(d.date, -1))
    if (prev === undefined) continue
    const delta = round1(d.v - prev)
    if (delta > 0) out.push({ date: d.date, v: d.v, delta })
  }
  return out.sort((a, b) => b.delta - a.delta || (a.date < b.date ? -1 : 1)).slice(0, n)
}

/** 連續上升＋單日跳升；已列在連續上升裡的日子不再當跳升（同一天不列兩次） */
export function riseAndJumps(days: readonly DayScore[], scores: Map<string, number>): { streak: DigestStreak | null; jumps: DigestJump[] } {
  const streak = longestRise(days)
  const inStreak = new Set(streak?.days.map((d) => d.date) ?? [])
  return { streak, jumps: topJumps(days.filter((d) => !inStreak.has(d.date)), scores) }
}

/** 日記精選：最高 2 天＋最低 1 天（同分取比較早的）；天數不足 MIN_DIGEST_DAYS 回 [] */
export function pickDays(days: readonly DayScore[]): DigestPick[] {
  if (days.length < MIN_DIGEST_DAYS) return []
  const byHigh = [...days].sort((a, b) => b.v - a.v || (a.date < b.date ? -1 : 1))
  const byLow = [...days].sort((a, b) => a.v - b.v || (a.date < b.date ? -1 : 1))
  const highs = byHigh.slice(0, 2).map((d) => ({ ...d, kind: 'high' as const }))
  const low = byLow.find((d) => !highs.some((h) => h.date === d.date))
  return low ? [...highs, { ...low, kind: 'low' as const }] : highs
}

function swingOf(history: readonly HhiHistoryPoint[], ym: string): MonthlyDigest['swing'] {
  const lo: Record<string, number> = {}
  const hi: Record<string, number> = {}
  for (const h of history) {
    if (h.date.slice(0, 7) !== ym || h.date.slice(0, 10) < SCALE_SINCE || h.formula === 'legacy') continue
    for (const [k, v] of Object.entries(h.components ?? {})) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue
      lo[k] = Math.min(lo[k] ?? v, v)
      hi[k] = Math.max(hi[k] ?? v, v)
    }
  }
  let best: MonthlyDigest['swing'] = null
  for (const k of Object.keys(hi)) {
    const range = round1(hi[k]! - lo[k]!)
    if (range > 0 && (!best || range > best.range)) best = { key: k, range }
  }
  return best
}

/** 想法第一次變 done 的台北日期 */
function doneDay(idea: Pick<IdeaItem, 'history'>): string | null {
  let best: string | null = null
  for (const h of idea.history ?? []) {
    if (h.status !== 'done') continue
    const d = taipeiDay(h.at)
    if (d && (!best || d < best)) best = d
  }
  return best
}

export function principleChanges(principles: readonly Principle[], ym: string): PrincipleChange[] {
  const out: PrincipleChange[] = []
  for (const p of principles) {
    const rounds = p.rounds ?? []
    for (let i = rounds.length - 1; i >= 0; i--) {
      const r = rounds[i]!
      if (r.date.slice(0, 7) !== ym || !PRINCIPLE_CHANGES.has(r.act)) continue
      let before: string | null = null
      for (let j = i - 1; j >= 0; j--) {
        if (rounds[j]!.act !== '印證') { before = rounds[j]!.text; break }
      }
      out.push({ name: p.name, act: r.act, date: r.date, before, after: r.text, why: r.why })
      break // 一句判準只列當月最後一次改字
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1))
}

export function buildDigest({ ym, history, ideas, places, principles, socialDays }: DigestInput): MonthlyDigest | null {
  const scores = scoreMap(history)
  const days = monthScores(scores, ym)
  if (days.length < MIN_DIGEST_DAYS) return null
  const prev = monthScores(scores, prevMonth(`${ym}-01`))
  const people = new Map<string, number>()
  let social = 0
  for (const d of socialDays) {
    if (d.date.slice(0, 7) !== ym) continue
    if (d.people > 0) social++
    for (const n of new Set(d.names ?? [])) people.set(n, (people.get(n) ?? 0) + 1)
  }
  return {
    ym, days,
    avg: round1(avgOf(days.map((d) => d.v))),
    prevAvg: prev.length >= MIN_DIGEST_DAYS ? round1(avgOf(prev.map((d) => d.v))) : null,
    swing: swingOf(history, ym),
    ideasDone: ideas
      .map((i) => ({ id: i.id, title: i.title, date: i.status === 'done' ? doneDay(i) : null }))
      .filter((i): i is { id: string; title: string; date: string } => !!i.date && i.date.slice(0, 7) === ym)
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
    newPlaces: places
      .filter((p) => p.addedAt?.slice(0, 7) === ym || p.visitedAt?.slice(0, 7) === ym)
      .map((p) => ({ name: p.name, area: p.area, visited: p.visitedAt?.slice(0, 7) === ym, date: p.visitedAt?.slice(0, 7) === ym ? p.visitedAt! : p.addedAt })),
    principles: principleChanges(principles, ym),
    topPeople: [...people].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([name, n]) => ({ name, days: n })),
    socialDays: social,
    picks: pickDays(days),
    ...riseAndJumps(days, scores),
  }
}

/** 4.5.1 近 N 天（含今天）至少要幾天分數才整理「什麼事讓你變好」 */
export const MIN_RECENT_DAYS = 7

/** 幸福指數抽屜「近 30 天什麼事讓你變好」：同月度精華的連續上升＋單日跳升，範圍改成 today 往前 n 天；分數不足回 null */
export function recentBetter(history: readonly HhiHistoryPoint[], today: string, n = 30): { streak: DigestStreak | null; jumps: DigestJump[]; days: number } | null {
  const scores = scoreMap(history)
  const from = shiftDate(today, -(n - 1))
  const days = [...scores].filter(([d]) => d >= from && d <= today).sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, v }))
  if (days.length < MIN_RECENT_DAYS) return null
  return { ...riseAndJumps(days, scores), days: days.length }
}

/** 要讀日記的日子：連續上升每一天、跳升那天與前一天（去重、排序） */
export function betterDates(r: { streak: DigestStreak | null; jumps: DigestJump[] }): string[] {
  const s = new Set<string>()
  for (const x of r.streak?.days ?? []) s.add(x.date)
  for (const j of r.jumps) { s.add(j.date); s.add(shiftDate(j.date, -1)) }
  return [...s].sort()
}

/** 抽屜要讀日記的日子：連續上升每一天、跳升那天與前一天、精選那天（去重、排序） */
export function diaryDatesFor(d: MonthlyDigest): string[] {
  return [...new Set([...betterDates(d), ...d.picks.map((p) => p.date)])].sort()
}

/** 每月 1～7 日的首頁卡；上個月資料不足回 null */
export function digestCard(today: string, digest: MonthlyDigest | null): NowCard | null {
  const dd = Number(today.slice(8, 10))
  if (!(dd >= 1 && dd <= 7) || !digest || digest.ym !== prevMonth(today)) return null
  const m = Number(digest.ym.slice(5, 7))
  const lines: string[] = []
  if (digest.prevAvg !== null) {
    const diff = round1(digest.avg - digest.prevAvg)
    lines.push(`幸福指數月均 ${digest.avg}，比上月 ${diff >= 0 ? '+' : ''}${diff}`)
  } else lines.push(`幸福指數月均 ${digest.avg}`)
  lines.push(`做完 ${digest.ideasDone.length} 個想法`)
  lines.push(`新地方 ${digest.newPlaces.length} 個・判準改了 ${digest.principles.length} 句`)
  return {
    key: `recipe:digest:${digest.ym}`,
    kind: 'recipe', forDate: today, at: null,
    why: '每月 1～7 日・上個月回顧', title: `${m} 月精華`,
    lines, point: '', rank: RANK.recipe, digestYm: digest.ym,
  }
}
