import type { IdeaItem } from './boardApi'
import { addDays } from './homeView'

// 心智面向頁（#dim/mind）的兩張主圖的純函式：想法漏斗、心智節奏（新想法／實行／心得／日報天數）。元件在 MindCharts.tsx。

const DAY_MS = 86_400_000
const dateOf = (iso: string): string => iso.slice(0, 10)
const msOf = (iso: string): number => Date.parse(iso)
const round1 = (n: number): number => Math.round(n * 10) / 10

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return round1(s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2)
}

/** 漏斗母體：bornAt 在近 N 天內、不是回填、不是被併入的 */
export function funnelPopulation(ideas: IdeaItem[], today: string, days = 90): IdeaItem[] {
  const from = addDays(today, -days)
  return ideas.filter((i) => !i.backfill && i.status !== 'absorbed' && dateOf(i.bornAt) >= from && dateOf(i.bornAt) <= today)
}

const firstAt = (i: IdeaItem, status: string): string | null => {
  const hits = (i.history ?? []).filter((h) => h.status === status && Number.isFinite(msOf(h.at))).map((h) => h.at)
  if (hits.length === 0) return null
  return hits.reduce((a, b) => (msOf(a) <= msOf(b) ? a : b))
}

export const wasFocused = (i: IdeaItem): boolean => i.status === 'doing' || i.status === 'done' || (i.history ?? []).some((h) => h.status === 'doing')

export interface FunnelStage { key: 'born' | 'focused' | 'done'; label: string; count: number; ideas: IdeaItem[] }
export interface FunnelStep { rate: number | null; medianDays: number | null }
export interface FunnelView { stages: FunnelStage[]; steps: FunnelStep[]; archived: number }

export function buildFunnel(ideas: IdeaItem[], today: string, days = 90): FunnelView {
  const pop = funnelPopulation(ideas, today, days)
  const focused = pop.filter(wasFocused)
  const done = pop.filter((i) => i.status === 'done')
  const archived = pop.filter((i) => i.status === 'shelved' || i.status === 'dropped').length
  const rate = (a: number, b: number): number | null => (b === 0 ? null : Math.round((a / b) * 100))
  const gap = (from: string | null, to: string | null): number | null => {
    if (!from || !to) return null
    const d = (msOf(to) - msOf(from)) / DAY_MS
    return Number.isFinite(d) && d >= 0 ? d : null
  }
  const toFocus = focused.flatMap((i) => { const g = gap(i.bornAt, firstAt(i, 'doing')); return g === null ? [] : [g] })
  const toDone = done.flatMap((i) => { const g = gap(firstAt(i, 'doing'), firstAt(i, 'done')); return g === null ? [] : [g] })
  return {
    stages: [
      { key: 'born', label: '產生', count: pop.length, ideas: pop },
      { key: 'focused', label: '曾聚焦', count: focused.length, ideas: focused },
      { key: 'done', label: '完成', count: done.length, ideas: done },
    ],
    steps: [
      { rate: rate(focused.length, pop.length), medianDays: median(toFocus) },
      { rate: rate(done.length, focused.length), medianDays: median(toDone) },
    ],
    archived,
  }
}

// ── 心智節奏 ──
// 2026-12-09 取代「五力」（日報 AI 評分）。使用者：「我不要AI評價的 比重不高且對我來說意義不大」。
// 改看自己實際做了什麼：新想法、實行、心得點數、有日報的天數；每週＝以今天為止往回滾動的 7 天，不是週一起算。

export const RHYTHM_WEEKS = 12
export const RHYTHM_BASE_WEEKS = 4
/** 跟幸福指數心智分數的心得點數一致（api-server mindCombined.ts INSIGHT_POINTS） */
export const RHYTHM_INSIGHT_POINTS: Record<string, number> = { new: 1, reinforce: 1, refine: 2, overturn: 2 }
/** 本週和前 4 週週均差超過這個才算升降 */
export const RHYTHM_DELTA = 0.5

export type RhythmKey = 'ideas' | 'done' | 'insights' | 'diary'
export interface RhythmSeries {
  key: RhythmKey
  label: string
  /** 舊→新，長度 RHYTHM_WEEKS；最後一格是本週。來源讀不到＝null */
  weeks: number[] | null
  thisWeek: number | null
  /** 前 4 週（不含本週）週均 */
  baseAvg: number | null
  delta: 'up' | 'down' | 'flat' | null
  /** 本週明細（點開看） */
  items: string[]
  /** 補充說明，例如心得裡修正／推翻幾則 */
  note: string | null
}
export interface RhythmView { series: RhythmSeries[]; hasAny: boolean }
export interface RhythmInput {
  ideas: IdeaItem[] | null
  insights: Array<{ date: string; relation: string; text: string }> | null
  /** 有日報的日期（YYYY-MM-DD） */
  diaryDates: string[] | null
}

const tpeDay = (iso: string): string => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t + 8 * 3_600_000).toISOString().slice(0, 10) : ''
}

/** 0＝本週（今天往回 7 天），1＝上週…；超出 12 週或日期壞掉＝null */
export function rhythmWeekIndex(date: string, today: string): number | null {
  const a = Date.parse(`${date}T00:00:00Z`)
  const b = Date.parse(`${today}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b) || a > b) return null
  const k = Math.floor((b - a) / DAY_MS / 7)
  return k < RHYTHM_WEEKS ? k : null
}

interface RhythmEvent { date: string; weight: number; item: string }

function series<E extends RhythmEvent>(key: RhythmKey, label: string, events: E[] | null, today: string, note?: (thisWeek: E[]) => string | null): RhythmSeries {
  if (events === null) return { key, label, weeks: null, thisWeek: null, baseAvg: null, delta: null, items: [], note: null }
  const weeks = new Array<number>(RHYTHM_WEEKS).fill(0)
  const mine: E[] = []
  for (const e of events) {
    const k = rhythmWeekIndex(e.date, today)
    if (k === null) continue
    weeks[RHYTHM_WEEKS - 1 - k]! += e.weight
    if (k === 0) mine.push(e)
  }
  const thisWeek = weeks[RHYTHM_WEEKS - 1]!
  const base = weeks.slice(RHYTHM_WEEKS - 1 - RHYTHM_BASE_WEEKS, RHYTHM_WEEKS - 1)
  const baseAvg = round1(base.reduce((a, b) => a + b, 0) / base.length)
  const delta = thisWeek > baseAvg + RHYTHM_DELTA ? 'up' : thisWeek < baseAvg - RHYTHM_DELTA ? 'down' : 'flat'
  mine.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return { key, label, weeks, thisWeek, baseAvg, delta, items: mine.map((e) => e.item), note: note ? note(mine) : null }
}

export function buildRhythm(input: RhythmInput, today: string): RhythmView {
  const live = input.ideas ? input.ideas.filter((i) => !i.backfill && i.status !== 'absorbed') : null
  const born = live ? live.map((i) => ({ date: tpeDay(i.bornAt), weight: 1, item: i.title })) : null
  const done = live
    ? live.flatMap((i) => { const at = firstAt(i, 'done'); return at ? [{ date: tpeDay(at), weight: 1, item: i.title }] : [] })
    : null
  const ins = input.insights
    ? input.insights.flatMap((i) => { const w = RHYTHM_INSIGHT_POINTS[i.relation]; return w === undefined ? [] : [{ date: i.date, weight: w, item: i.text, relation: i.relation }] })
    : null
  const diary = input.diaryDates ? [...new Set(input.diaryDates)].map((d) => ({ date: d, weight: 1, item: d })) : null
  const out: RhythmSeries[] = [
    series('ideas', '新想法', born, today),
    series('done', '實行', done, today),
    series('insights', '心得點數', ins, today, (wk) => {
      const grown = wk.filter((e) => e.relation === 'refine' || e.relation === 'overturn').length
      return `${wk.length} 則，修正／推翻 ${grown}`
    }),
    series('diary', '有日報', diary, today),
  ]
  return { series: out, hasAny: out.some((s) => s.weeks !== null && s.weeks.some((v) => v > 0)) }
}
