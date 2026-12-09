import type { IdeaItem } from './boardApi'
import { addDays } from './homeView'

// 心智面向頁（#dim/mind）的兩張主圖的純函式：想法漏斗、思考版圖（近 12 週想法與心得落在哪些領域）。元件在 MindCharts.tsx。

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

// ── 思考版圖 ──
// 2026-12-09 4.11.0 取代「心智節奏」（4.10.0，每週計數）與更早的「五力」（日報 AI 評分）。
// 使用者：「有日報沒意義 每天都有」「感覺還是不夠好」→ 選「思考版圖」：近 12 週想法與心得落在哪些領域，看最近在想什麼、忽略了什麼。
// 想法沒有生活面向欄位，只有自由填寫的 category；心得有心得群名稱。兩者都用關鍵字歸到下面的領域（先比對到的優先），歸不到的放「其他」。
// 一個想法被日記提起的每一天各算一次（born 那天＋days），反映「一直在想」；一則心得算一次。每週＝今天往回滾動 7 天。

export const MAP_WEEKS = 12
/** 最後一次出現在幾週以前（含）以上算冷掉；12 週都沒有就不列冷掉，只是沒在想 */
export const MAP_COLD_WEEKS = 4

export interface MapArea { key: string; label: string; words: string[] }
export const MAP_AREAS: MapArea[] = [
  { key: 'money', label: '財務', words: ['財務', '理財', '投資', '股票', '退休'] },
  { key: 'body', label: '身體', words: ['健身', '健康', '運動', '身體', '就醫', '飲食', '睡眠'] },
  { key: 'play', label: '玩樂', words: ['旅遊', '旅行', '娛樂', '遊戲', '玩樂'] },
  { key: 'people', label: '關係', words: ['家庭', '家人', '關係', '社交', '識人', '朋友', '溝通'] },
  { key: 'calm', label: '從容', words: ['生活', '居家', '收納', '總量', '時間'] },
  { key: 'mind', label: '心智', words: ['人生', '價值', '自我', '思維', '學習', '優先'] },
  { key: 'work', label: '本業', words: ['本業', '工作', '地政', '測量', '職涯', '現場', '公務'] },
  { key: 'system', label: '系統與工具', words: ['系統', '入口網', '知識', '工具', '自動化', '技術', 'UI', 'app', 'portal'] },
]
export const MAP_OTHER: Pick<MapArea, 'key' | 'label'> = { key: 'other', label: '其他' }

/** 類別或心得群名稱 → 領域 key；歸不到＝'other' */
export function mapAreaOf(text: string | null | undefined): string {
  const t = (text ?? '').toLowerCase()
  if (!t.trim()) return MAP_OTHER.key
  for (const a of MAP_AREAS) if (a.words.some((w) => t.includes(w.toLowerCase()))) return a.key
  return MAP_OTHER.key
}

export interface MapItem { date: string; kind: 'idea' | 'insight'; text: string }
export interface MapRow {
  key: string
  label: string
  /** 舊→新，長度 MAP_WEEKS；最後一格是本週 */
  weeks: number[]
  total: number
  /** 近 4 週（含本週）合計 */
  recent: number
  /** 最後一次出現在第幾週以前（0＝本週）；12 週都沒有＝null */
  lastWeek: number | null
  cold: boolean
  /** 每週明細，舊→新，對齊 weeks */
  items: MapItem[][]
}
export interface MapView {
  rows: MapRow[]
  max: number
  /** 近 4 週最常想的領域（最多 2 個，合計 > 0） */
  hot: string[]
  cold: string[]
  /** 想法、心得來源讀不到 */
  missing: Array<'ideas' | 'insights'>
  hasAny: boolean
}
export interface MapInput {
  ideas: IdeaItem[] | null
  insights: Array<{ date: string; cluster: string; text: string }> | null
  /** 心得群 id → 名稱 */
  clusterNames: Record<string, string>
}

const tpeDay = (iso: string): string => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t + 8 * 3_600_000).toISOString().slice(0, 10) : ''
}

/** 0＝本週（今天往回 7 天），1＝上週…；超出 MAP_WEEKS 或日期壞掉＝null */
export function mapWeekIndex(date: string, today: string): number | null {
  const a = Date.parse(`${date}T00:00:00Z`)
  const b = Date.parse(`${today}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b) || a > b) return null
  const k = Math.floor((b - a) / DAY_MS / 7)
  return k < MAP_WEEKS ? k : null
}

export function buildThinkingMap(input: MapInput, today: string): MapView {
  const defs = [...MAP_AREAS, MAP_OTHER]
  const rows = new Map<string, MapRow>(defs.map((d) => [d.key, {
    key: d.key, label: d.label, weeks: new Array<number>(MAP_WEEKS).fill(0), total: 0, recent: 0, lastWeek: null, cold: false,
    items: Array.from({ length: MAP_WEEKS }, () => [] as MapItem[]),
  }]))
  const add = (area: string, date: string, item: MapItem) => {
    const k = mapWeekIndex(date, today)
    if (k === null) return
    const r = rows.get(area)!
    const col = MAP_WEEKS - 1 - k
    r.weeks[col]! += 1
    r.items[col]!.push(item)
  }
  for (const i of input.ideas ?? []) {
    if (i.backfill || i.status === 'absorbed') continue
    const area = mapAreaOf(i.category)
    const ds = new Set<string>([tpeDay(i.bornAt), ...i.days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))])
    for (const d of ds) if (d) add(area, d, { date: d, kind: 'idea', text: i.title })
  }
  for (const s of input.insights ?? []) add(mapAreaOf(input.clusterNames[s.cluster] ?? s.cluster), s.date, { date: s.date, kind: 'insight', text: s.text })

  const missing: MapView['missing'] = []
  if (input.ideas === null) missing.push('ideas')
  if (input.insights === null) missing.push('insights')
  let max = 0
  for (const r of rows.values()) {
    r.total = r.weeks.reduce((a, b) => a + b, 0)
    r.recent = r.weeks.slice(MAP_WEEKS - MAP_COLD_WEEKS).reduce((a, b) => a + b, 0)
    const lastCol = r.weeks.reduce((acc, v, i) => (v > 0 ? i : acc), -1)
    r.lastWeek = lastCol < 0 ? null : MAP_WEEKS - 1 - lastCol
    // 有來源讀不到時不判冷掉：少了那一半資料，「沒想」可能只是沒讀到
    r.cold = missing.length === 0 && r.lastWeek !== null && r.lastWeek >= MAP_COLD_WEEKS
    for (const col of r.items) col.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    max = Math.max(max, ...r.weeks)
  }
  // 「其他」沒資料就不列
  const list = defs.map((d) => rows.get(d.key)!).filter((r) => r.key !== MAP_OTHER.key || r.total > 0)
  const hot = [...list].filter((r) => r.recent > 0).sort((a, b) => b.recent - a.recent).slice(0, 2).map((r) => r.label)
  return { rows: list, max, hot, cold: list.filter((r) => r.cold).map((r) => r.label), missing, hasAny: list.some((r) => r.total > 0) }
}
