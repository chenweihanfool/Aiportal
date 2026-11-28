// 日／週／月／季／年報的 🏁 里程碑卡：用「做了幾件事」取代 AI 打的每日分數走勢。純函式，不碰 DOM（網路只有 apiFetchTasksDone）。
// 使用者 2026-10-25：「日報的14天走勢用AI打的分數沒什麼意義 能否改成里程碑設計 內容幫我設計 例如當日完成任務數 + 新增想法數 + 想法完成數」
// 「把里程碑設計擴大到 周 月 季 年報 同時顧及視覺化呈現」。設計：docs/milestones.md。
//   成果＝完成任務（feed tasks-done）＋ 新想法（想法庫 bornAt）＋ 想法實行（想法庫 history 第一次 done），三項各算 1，不加權。
// 使用者 2026-10-30：「日報也想照同樣方式看到具體案件」→ 每天另記標題（items），卡片與柱子的提示窗逐條列出。
// 2026-10-30 起成果再加四項生活面向（見人、新店、旅行、運動），資料來自 GET /api/daily-life，與日分修正同一份。
import type { IdeaItem } from './boardApi'
import { tipText } from './reportsView'
import { eachDay, prevRange, type Range } from './periodStats'

const API_BASE = import.meta.env.BASE_URL ?? '/'

export type MsLevel = 'day' | 'week' | 'month' | 'quarter' | 'year'
export type PartKey = 'tasks' | 'ideasNew' | 'ideasDone' | 'social' | 'reconnect' | 'work4' | 'work5' | 'insight' | 'insightDeep' | 'newPlaces' | 'tripDay' | 'workout'
export const PARTS: ReadonlyArray<{ key: PartKey; icon: string; label: string; unit: string }> = [
  { key: 'tasks', icon: '✅', label: '完成任務', unit: '項' },
  { key: 'ideasNew', icon: '💡', label: '新想法', unit: '個' },
  { key: 'ideasDone', icon: '🚀', label: '想法實行', unit: '個' },
  { key: 'social', icon: '🫶', label: '核心圈相處', unit: '位' },
  { key: 'reconnect', icon: '🤗', label: '久違重聯', unit: '位' },
  { key: 'work4', icon: '🎬', label: '好作品（4★）', unit: '部' },
  { key: 'work5', icon: '🏆', label: '好作品（5★）', unit: '部' },
  { key: 'insight', icon: '📝', label: '心得', unit: '則' },
  { key: 'insightDeep', icon: '🔧', label: '心得（修正／推翻）', unit: '則' },
  { key: 'newPlaces', icon: '🍜', label: '去新店', unit: '間' },
  { key: 'tripDay', icon: '🧳', label: '旅行', unit: '天' },
  { key: 'workout', icon: '🏋️', label: '運動', unit: '項' },
]
/** 走勢要畫幾期（含本期） */
export const TREND_N: Record<MsLevel, number> = { day: 14, week: 12, month: 12, quarter: 8, year: 5 }
export const UNIT_WORD: Record<MsLevel, string> = { day: '天', week: '週', month: '個月', quarter: '季', year: '年' }
/** 年度累計的關卡（三項共用） */
export const LADDER = [1, 5, 10, 25, 50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000] as const

// ── 資料：每天完成幾項任務（feed tasks-done v1，推送端 kb-pipeline vikunja-gantt-pusher.py） ──
/** titlesByDate：推送端 2026-10-30 起才帶（只有近期的日子），沒有的日子提示窗只寫數量 */
export interface TasksDone { since: string | null; byDate: Record<string, number>; titlesByDate?: Record<string, string[]>; computedAt: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/
export function parseTasksDone(raw: unknown): TasksDone | null {
  const root = raw as { available?: boolean; payload?: unknown } | null
  if (!root || root.available !== true) return null
  const p = root.payload as { computedAt?: unknown; since?: unknown; days?: unknown } | null
  if (!p || typeof p.computedAt !== 'string' || !Array.isArray(p.days)) return null
  const byDate: Record<string, number> = {}
  const titlesByDate: Record<string, string[]> = {}
  for (const d of p.days as Array<{ date?: unknown; count?: unknown; titles?: unknown }>) {
    if (d && typeof d.date === 'string' && DATE.test(d.date) && typeof d.count === 'number' && d.count > 0) {
      byDate[d.date] = d.count
      if (Array.isArray(d.titles)) titlesByDate[d.date] = d.titles.filter((t): t is string => typeof t === 'string')
    }
  }
  const out: TasksDone = { since: typeof p.since === 'string' && DATE.test(p.since) ? p.since : null, byDate, computedAt: p.computedAt }
  if (Object.keys(titlesByDate).length > 0) out.titlesByDate = titlesByDate
  return out
}

/** 還沒部署（feed 不存在／沒資料）回 null；連不上丟錯 */
export async function apiFetchTasksDone(pw: string): Promise<TasksDone | null> {
  const r = await fetch(`${API_BASE}api/feed/tasks-done`, { headers: { 'x-admin-password': pw } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to fetch tasks-done')
  return parseTasksDone(await r.json())
}

// ── 資料：每天的生活項目（GET /api/daily-life，算法見 api-server lib/dailyLife.ts） ──
export interface LifeDay {
  date: string; socialPeople: number; socialNames: string[]; newPlaces: string[]; trip: string | null; workouts: string[]
  /** 4★ 以上作品、心得、好好相處的核心圈成員、久違重聯的人（2026-11-29 起；舊後端沒有＝空） */
  works: Array<{ title: string; stars: number }>
  insights: Array<{ text: string; relation: string }>
  coreNames: string[]
  reconnected: string[]
}
export type DailyLife = Record<string, LifeDay>

export function parseDailyLife(raw: unknown): DailyLife | null {
  const days = (raw as { days?: unknown } | null)?.days
  if (!Array.isArray(days)) return null
  const out: DailyLife = {}
  // 舊資料沒有 socialNames、works、insights、coreNames、reconnected：補空陣列，不可丟錯
  const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  for (const d of days as LifeDay[]) {
    if (!d || typeof d.date !== 'string' || !DATE.test(d.date)) continue
    const works = Array.isArray(d.works) ? d.works.filter((w) => w && typeof w.title === 'string' && typeof w.stars === 'number') : []
    const insights = Array.isArray(d.insights) ? d.insights.filter((x) => x && typeof x.text === 'string' && typeof x.relation === 'string') : []
    out[d.date] = { ...d, socialNames: strs(d.socialNames), works, insights, coreNames: strs(d.coreNames), reconnected: strs(d.reconnected) }
  }
  return out
}

/** 還沒部署回 null；連不上丟錯 */
export async function apiFetchDailyLife(pw: string): Promise<DailyLife | null> {
  const r = await fetch(`${API_BASE}api/daily-life`, { headers: { 'x-admin-password': pw } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to fetch daily-life')
  return parseDailyLife(await r.json())
}

// ── 每天的計數 ──
/** social＝好好相處的核心圈人數（一般見人 0 點）、reconnect＝久違重聯人數、work4／work5＝4★／5★ 作品數、insight／insightDeep＝新增強化／修正推翻的心得數、workout＝運動項目數（2026-11-14 起；先前一天都只算 1） */
export type Counts = Record<PartKey, number>
/** 每項的具體標題（任務、想法、店名；一天算一次的生活項目帶日期，合併區間時才分得出來）；任務標題推送端沒給的日子是空陣列，數量照 Counts */
export type Items = Record<PartKey, string[]>
export interface DailyIndex { at: (date: string) => Counts; items: (date: string) => Items; tasksSince: string | null }

/** 想法：bornAt 那天算一個新想法；history 裡第一次 done 那天算一個實行（重開又完成不重算） */
export function dailyIndex(ideas: readonly IdeaItem[], tasks: TasksDone | null, life: DailyLife | null = null): DailyIndex {
  const born: Record<string, string[]> = {}
  const done: Record<string, string[]> = {}
  for (const it of ideas) {
    if (typeof it.bornAt === 'string' && DATE.test(it.bornAt.slice(0, 10))) (born[it.bornAt.slice(0, 10)] ??= []).push(it.title)
    // 回補想法的 done 是補登日（10/09 一天 44 筆），不是真的那天實行
    const first = it.backfill ? undefined : (it.history ?? []).filter((h) => h.status === 'done' && typeof h.at === 'string' && DATE.test(h.at.slice(0, 10)))
      .map((h) => h.at.slice(0, 10)).sort()[0]
    if (first) (done[first] ??= []).push(it.title)
  }
  const byDate = tasks?.byDate ?? {}
  const titles = tasks?.titlesByDate ?? {}
  return {
    at: (d) => {
      const l = life?.[d]
      return {
        tasks: byDate[d] ?? 0, ideasNew: born[d]?.length ?? 0, ideasDone: done[d]?.length ?? 0,
        social: l?.coreNames.length ?? 0, reconnect: l?.reconnected.length ?? 0,
        work4: l?.works.filter((w) => w.stars === 4).length ?? 0, work5: l?.works.filter((w) => w.stars >= 5).length ?? 0,
        insight: l?.insights.filter((x) => x.relation === 'new' || x.relation === 'reinforce').length ?? 0,
        insightDeep: l?.insights.filter((x) => x.relation === 'refine' || x.relation === 'overturn').length ?? 0,
        newPlaces: l?.newPlaces.length ?? 0, tripDay: l?.trip ? 1 : 0, workout: l?.workouts.length ?? 0,
      }
    },
    items: (d) => {
      const l = life?.[d]
      const md = `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
      return {
        tasks: titles[d] ?? [], ideasNew: born[d] ?? [], ideasDone: done[d] ?? [],
        social: l && l.coreNames.length > 0 ? [`${md} ${l.coreNames.join('、')}`] : [],
        reconnect: l && l.reconnected.length > 0 ? [`${md} ${l.reconnected.join('、')}`] : [],
        work4: l?.works.filter((w) => w.stars === 4).map((w) => w.title) ?? [],
        work5: l?.works.filter((w) => w.stars >= 5).map((w) => w.title) ?? [],
        insight: l?.insights.filter((x) => x.relation === 'new' || x.relation === 'reinforce').map((x) => x.text) ?? [],
        insightDeep: l?.insights.filter((x) => x.relation === 'refine' || x.relation === 'overturn').map((x) => x.text) ?? [],
        newPlaces: l?.newPlaces ?? [],
        tripDay: l?.trip ? [`${md} ${l.trip}`] : [],
        workout: l && l.workouts.length > 0 ? [`${md} ${l.workouts.join('、')}`] : [],
      }
    },
    tasksSince: tasks?.since ?? null,
  }
}

const zero = (): Counts => ({ tasks: 0, ideasNew: 0, ideasDone: 0, social: 0, reconnect: 0, work4: 0, work5: 0, insight: 0, insightDeep: 0, newPlaces: 0, tripDay: 0, workout: 0 })
const add = (a: Counts, b: Counts): Counts => {
  const out = zero()
  for (const { key } of PARTS) out[key] = a[key] + b[key]
  return out
}
export const totalOf = (c: Counts) => PARTS.reduce((s, p) => s + c[p.key], 0)
const minDate = (a: string, b: string) => (a < b ? a : b)
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** 區間合計；只算到今天（未來的日子不算） */
export function sumRange(ix: DailyIndex, r: Range, today: string): Counts {
  const end = minDate(r[1], today)
  if (end < r[0]) return zero()
  return eachDay([r[0], end]).reduce((acc, d) => add(acc, ix.at(d)), zero())
}

/** 區間內每項的標題（由舊到新）；只算到今天 */
export function itemsRange(ix: DailyIndex, r: Range, today: string): Items {
  const out: Items = { tasks: [], ideasNew: [], ideasDone: [], social: [], reconnect: [], work4: [], work5: [], insight: [], insightDeep: [], newPlaces: [], tripDay: [], workout: [] }
  const end = minDate(r[1], today)
  if (end < r[0]) return out
  for (const d of eachDay([r[0], end])) {
    const it = ix.items(d)
    for (const { key } of PARTS) out[key].push(...it[key])
  }
  return out
}

/** 一項的提示窗：「✅ 完成任務 4」＋逐條標題（超過 8 項寫「另 N 項」）；只有任務在數量多於標題時補一句（舊資料沒有任務標題；核心圈是人數、運動是項數，一天只有一行標題，不能拿來比） */
export function partTip(key: PartKey, count: number, titles: readonly string[], unknown = false): string {
  const p = PARTS.find((x) => x.key === key)!
  const head = `${p.icon} ${p.label} ${unknown ? '—' : count}`
  if (unknown) return `${head}（還沒有資料）`
  if (count === 0) return head
  if (titles.length === 0) return `${head}（這段時間沒有標題紀錄）`
  const text = tipText(head, titles)
  return key === 'tasks' && titles.length < count ? `${text}\n（另 ${count - titles.length} 項沒有標題紀錄）` : text
}

/** 日級卡片用：取出那天的名字（核心圈的人名、運動的項目名）；items 一天一行「M/D 甲、乙」 */
export function dayNames(items: readonly string[]): string[] {
  const line = items[0]
  if (!line) return []
  const body = line.replace(/^\d+\/\d+ /, '')
  return body.split('、').filter((x) => x !== '')
}

// ── 走勢：本期往前 N 期 ──
export interface Bucket extends Counts {
  range: [string, string]
  label: string
  total: number
  current: boolean
  /** 這期還沒結束 */
  partial: boolean
  /** 這期整段都在任務資料開始之前（任務數不可信，畫成 0 但標出來） */
  noTasks: boolean
  /** 這期每項的標題（提示窗用） */
  items: Items
}

export function bucketLabel(level: MsLevel, r: Range): string {
  const y = r[0].slice(2, 4), m = Number(r[0].slice(5, 7)), d = Number(r[0].slice(8, 10))
  if (level === 'day') return String(d)
  if (level === 'week') return `${m}/${d}`
  if (level === 'month') return m === 1 ? `${y}/1` : `${m}月`
  if (level === 'quarter') return `${y}Q${Math.floor((m - 1) / 3) + 1}`
  return r[0].slice(0, 4)
}

export function buckets(ix: DailyIndex, level: MsLevel, range: Range, today: string, n = TREND_N[level]): Bucket[] {
  const ranges: Array<[string, string]> = [[range[0], range[1]]]
  while (ranges.length < n) ranges.unshift(prevRange(ranges[0]))
  return ranges.map((r, i) => {
    const c = sumRange(ix, r, today)
    return {
      ...c, range: r, label: bucketLabel(level, r), total: totalOf(c), current: i === ranges.length - 1, partial: r[1] > today,
      noTasks: ix.tasksSince === null || r[1] < ix.tasksSince, items: itemsRange(ix, r, today),
    }
  })
}

// ── 連續有成果的天數 ──
const MAX_STREAK_SCAN = 3660
/** 到 end（不晚於今天）為止，往回連續幾天至少有一項成果。end 當天還是 0 時從前一天起算（今天還沒做不算斷）。 */
export function streakEndingAt(ix: DailyIndex, end: string, today: string): number {
  let d = minDate(end, today)
  if (d === today && totalOf(ix.at(d)) === 0) d = shift(d, -1)
  let n = 0
  while (n < MAX_STREAK_SCAN && totalOf(ix.at(d)) > 0) { n += 1; d = shift(d, -1) }
  return n
}

/** 區間內最長的連續天數 */
export function longestStreak(ix: DailyIndex, r: Range, today: string): number {
  const end = minDate(r[1], today)
  if (end < r[0]) return 0
  let best = 0, cur = 0
  for (const d of eachDay([r[0], end])) { cur = totalOf(ix.at(d)) > 0 ? cur + 1 : 0; best = Math.max(best, cur) }
  return best
}

// ── 年度累計的關卡 ──
export interface Road { key: PartKey; ytd: number; prevTier: number; next: number | null; pct: number; crossed: number[] }

/** 期末那年從 1/1 累計到期末（不晚於今天）；crossed＝這一期之內跨過的關卡 */
export function roads(ix: DailyIndex, range: Range, today: string): { year: string; rows: Road[] } {
  const end = minDate(range[1], today)
  const year = end.slice(0, 4)
  const jan1 = `${year}-01-01`
  const ytd = end >= jan1 ? sumRange(ix, [jan1, end], today) : zero()
  const from = range[0] > jan1 ? range[0] : jan1
  const before = from > jan1 ? sumRange(ix, [jan1, shift(from, -1)], today) : zero()
  const rows = PARTS.map(({ key }): Road => {
    const v = ytd[key]
    const prevTier = [...LADDER].reverse().find((t) => t <= v) ?? 0
    const next = LADDER.find((t) => t > v) ?? null
    return {
      key, ytd: v, prevTier, next,
      pct: next === null ? 100 : Math.round(((v - prevTier) / (next - prevTier)) * 100),
      crossed: LADDER.filter((t) => t > before[key] && t <= v),
    }
  })
  return { year, rows }
}

// ── 徽章 ──
export interface Badge { icon: string; text: string; kind: 'streak' | 'record' | 'tier' | 'next' }

export function badges(level: MsLevel, bs: Bucket[], streak: number, longest: number, road: { year: string; rows: Road[] }): Badge[] {
  const out: Badge[] = []
  if (streak >= 2) out.push({ icon: '🔥', text: `連續 ${streak} 天有成果`, kind: 'streak' })
  if (level !== 'day' && longest >= 3 && longest !== streak) out.push({ icon: '📆', text: `本期最長連續 ${longest} 天`, kind: 'streak' })
  const cur = bs[bs.length - 1]
  const others = bs.slice(0, -1).filter((b) => b.total > 0)
  if (cur && cur.total > 0 && others.length >= 2 && cur.total > Math.max(...others.map((b) => b.total))) {
    out.push({ icon: '🏆', text: `近 ${bs.length} ${UNIT_WORD[level]}最多`, kind: 'record' })
  }
  for (const r of road.rows) {
    const top = r.crossed[r.crossed.length - 1]
    if (top !== undefined) out.push({ icon: '🎯', text: `${road.year} 年${PARTS.find((p) => p.key === r.key)!.label}達 ${top}`, kind: 'tier' })
  }
  if (!out.some((b) => b.kind === 'tier')) {
    const near = road.rows.filter((r) => r.next !== null && r.ytd > 0).sort((a, b) => (a.next! - a.ytd) - (b.next! - b.ytd))[0]
    if (near) out.push({ icon: '⛳', text: `${PARTS.find((p) => p.key === near.key)!.label}再 ${near.next! - near.ytd} 到 ${near.next}`, kind: 'next' })
  }
  return out
}

/** 走勢的平均（不含本期、不含整期都沒有任何成果的期，避免資料開始之前的空期把平均拉低） */
export function averageOthers(bs: Bucket[]): number | null {
  const others = bs.slice(0, -1).filter((b) => b.total > 0)
  if (others.length === 0) return null
  return Math.round((others.reduce((s, b) => s + b.total, 0) / others.length) * 10) / 10
}

/** 卡片一次需要的全部數字 */
export interface Milestones {
  level: MsLevel
  current: Bucket
  trend: Bucket[]
  avg: number | null
  streak: number
  longest: number
  road: { year: string; rows: Road[] }
  badges: Badge[]
  tasksSince: string | null
}

export function buildMilestones(ideas: readonly IdeaItem[], tasks: TasksDone | null, level: MsLevel, range: Range, today: string, life: DailyLife | null = null): Milestones | null {
  if (!(DATE.test(range[0]) && DATE.test(range[1])) || range[0] > range[1]) return null
  const ix = dailyIndex(ideas, tasks, life)
  const trend = buckets(ix, level, range, today)
  const streak = streakEndingAt(ix, range[1], today)
  const longest = longestStreak(ix, range, today)
  const road = roads(ix, range, today)
  return {
    level, current: trend[trend.length - 1], trend, avg: averageOthers(trend), streak, longest, road,
    badges: badges(level, trend, streak, longest, road), tasksSince: ix.tasksSince,
  }
}

// ── 成果評語（2026-11-14）：這期成果比近幾期平均高或低，主要差在哪幾項 ──
const ZERO_PHRASE: Record<PartKey, string> = {
  tasks: '沒有完成任務', ideasNew: '沒有新想法', ideasDone: '沒有想法實行', social: '沒和核心圈相處', reconnect: '沒有久違重聯', work4: '沒有好作品', work5: '沒有神作', insight: '沒有心得', insightDeep: '沒有修正心得', newPlaces: '沒去新店', tripDay: '沒旅行', workout: '沒運動',
}
const fmt = (n: number) => String(Math.round(n * 10) / 10)

export interface Verdict { tone: 'high' | 'normal' | 'low'; text: string }

/** 平均不足（avg 為 null）回 null。差值小於 max(1, 平均×0.2) 算正常；理由取與方向相同、差最多的前 2 項（正常取 1 項，差都不到 0.5 不寫）。 */
export function verdict(m: Milestones): Verdict | null {
  if (m.avg === null) return null
  const cur = m.current
  const diff = cur.total - m.avg
  const tone: Verdict['tone'] = Math.abs(diff) < Math.max(1, m.avg * 0.2) ? 'normal' : diff > 0 ? 'high' : 'low'
  const others = m.trend.slice(0, -1).filter((b) => b.total > 0)
  const deltas = PARTS
    .filter((p) => !(p.key === 'tasks' && cur.noTasks))
    .map((p) => ({ p, delta: cur[p.key] - others.reduce((s, b) => s + b[p.key], 0) / others.length }))
  const pick = (tone === 'normal' ? deltas : deltas.filter((d) => (tone === 'high' ? d.delta > 0 : d.delta < 0)))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, tone === 'normal' ? 1 : 2)
    .filter((d) => tone !== 'normal' || Math.abs(d.delta) >= 0.5)
  const phrase = (d: { p: (typeof PARTS)[number]; delta: number }, zeroOk: boolean) =>
    zeroOk && d.delta < 0 && cur[d.p.key] === 0 ? ZERO_PHRASE[d.p.key] : `${d.p.label}${d.delta > 0 ? '多' : '少'} ${fmt(Math.abs(d.delta))}`
  const span = `近 ${m.trend.length - 1} ${UNIT_WORD[m.level]}平均`
  const tail = cur.partial ? '（還沒結束）' : ''
  let text: string
  if (tone === 'normal') {
    text = `正常：和${span}差不多${pick.length > 0 ? `，${phrase(pick[0], false)}` : ''}`
  } else {
    text = `${tone === 'high' ? '偏高' : '偏低'}：比${span}${tone === 'high' ? '多' : '少'} ${fmt(Math.abs(diff))}${pick.length > 0 ? `，主要是${pick.map((d) => phrase(d, true)).join('、')}` : ''}`
  }
  return { tone, text: text + tail }
}
