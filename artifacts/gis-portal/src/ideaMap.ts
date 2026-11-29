// 想法地圖（4.1.0）的純函式：網址、feed idea-map 寬容解析、建圖、週檢視、想法檢視、時間軸版面。
// 不碰 DOM、不發請求、不用 Math.random；畫面在 IdeaMap.tsx／IdeasPage.tsx。
import type { IdeaItem } from './boardApi'
import { isOpen } from './ideasView'
import { taipeiDateOf } from './companion'

// ── 網址 ──
export type IdeasRoute = { kind: 'latest' } | { kind: 'maybe'; card: string | null } | { kind: 'week'; week: string } | { kind: 'idea'; id: string }

/** 某天所在週的週一（YYYY-MM-DD） */
export function mondayOf(day: string): string {
  const t = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
  return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10)
}
export const addDays = (day: string, n: number): string =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + n * 86_400_000).toISOString().slice(0, 10)
const dayMs = (d: string): number => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))
export const mdText = (d: string): string => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`

/** #ideas／#ideas/maybe[/X-…]／#ideas/w/<日期>／#ideas/IDEA-xxxx；不是想法頁回 null，認不得的尾巴當最近一週 */
export function parseIdeasHash(hash: string): IdeasRoute | null {
  let h = hash.startsWith('#') ? hash.slice(1) : hash
  const qi = h.indexOf('?')
  if (qi >= 0) h = h.slice(0, qi)
  if (h === 'ideas' || h === 'ideas/') return { kind: 'latest' }
  if (!h.startsWith('ideas/')) return null
  const rest = h.slice('ideas/'.length)
  const mb = /^maybe(?:\/(X-[0-9a-f]{8}))?\/?$/.exec(rest)
  if (mb) return { kind: 'maybe', card: mb[1] ?? null }
  const w = /^w\/(\d{4}-\d{2}-\d{2})$/.exec(rest)
  if (w) return Number.isNaN(dayMs(w[1]!)) ? { kind: 'latest' } : { kind: 'week', week: mondayOf(w[1]!) }
  let id = rest
  try { id = decodeURIComponent(rest) } catch { /* 壞編碼就照原樣比對 */ }
  return /^IDEA-\d{4,}$/.test(id) ? { kind: 'idea', id } : { kind: 'latest' }
}
export const weekHash = (week: string): string => `#ideas/w/${week}`
export const ideaHash = (id: string): string => `#ideas/${id}`

// ── feed ──
export type LinkKind = 'grow' | 'fork' | 'replace' | 'merge' | 'echo'
export type LinkStatus = 'proposed' | 'confirmed' | 'rejected'
export interface MapLink { id: string; a: string; b: string; kind: LinkKind; text: string; src: 'rec' | 'ai'; status: LinkStatus }
export interface MapThread { id: string; name: string; color: string }
export interface IdeaMapData { threads: Array<{ id: string; name: string }>; places: Map<string, string>; links: MapLink[] }

export const KIND_LABEL: Record<LinkKind, string> = { grow: '接續', fork: '分岔', replace: '改走這條', merge: '併入', echo: '呼應' }
export const SRC_LABEL = { rec: '日記寫明', ai: 'AI 推測' } as const
const KINDS = new Set<string>(Object.keys(KIND_LABEL))
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** 寬容解析：壞掉的單筆略過；整份不是物件回 null */
export function parseIdeaMap(raw: unknown): IdeaMapData | null {
  const o = obj(raw)
  if (!o) return null
  const threads: IdeaMapData['threads'] = []
  for (const x of arr(o.threads)) {
    const t = obj(x)
    if (t && typeof t.id === 'string' && typeof t.name === 'string' && !threads.some((k) => k.id === t.id)) threads.push({ id: t.id, name: t.name })
  }
  const places = new Map<string, string>()
  for (const x of arr(o.places)) {
    const p = obj(x)
    if (p && typeof p.idea === 'string' && typeof p.thread === 'string') places.set(p.idea, p.thread)
  }
  const links: MapLink[] = []
  for (const x of arr(o.links)) {
    const l = obj(x)
    if (!l || typeof l.id !== 'string' || typeof l.a !== 'string' || typeof l.b !== 'string' || typeof l.kind !== 'string' || !KINDS.has(l.kind)) continue
    links.push({
      id: l.id, a: l.a, b: l.b, kind: l.kind as LinkKind, text: typeof l.text === 'string' ? l.text : '',
      src: l.src === 'rec' ? 'rec' : 'ai', status: l.status === 'confirmed' ? 'confirmed' : l.status === 'rejected' ? 'rejected' : 'proposed',
    })
  }
  return { threads, places, links }
}

/** 判斷紀錄折疊：每個項目留最後一筆，undo 也留（要能蓋過 feed 的 rejected） */
export type LinkVerdict = 'ok' | 'no' | 'undo'
export function foldLinkVerdicts(rows: ReadonlyArray<{ itemId: string; verdict: LinkVerdict }>): Map<string, LinkVerdict> {
  const m = new Map<string, LinkVerdict>()
  for (const r of rows) if (r.itemId.startsWith('R-')) m.set(r.itemId, r.verdict)
  return m
}
export function linkState(verdicts: ReadonlyMap<string, LinkVerdict>, l: { id: string; status: LinkStatus }): 'ok' | 'no' | null {
  const v = verdicts.get(l.id)
  if (v === 'undo') return null
  if (v) return v
  return l.status === 'confirmed' ? 'ok' : l.status === 'rejected' ? 'no' : null
}
/** 按 ✓／✕ 要送什麼：再按一次同一顆＝撤回 */
export const nextVerdict = (cur: 'ok' | 'no' | null, clicked: 'ok' | 'no'): LinkVerdict => (cur === clicked ? 'undo' : clicked)

// ── 建圖 ──
export interface Node {
  id: string; n: number; idea: IdeaItem; day: string; week: string; thread: string
  in: MapLink[]; out: MapLink[]; echo: MapLink[]
}
export interface Graph {
  nodes: Node[]; byId: Map<string, Node>; weeks: string[]; threads: Array<MapThread & { count: number }>
  linkCount: number; rejected: MapLink[]
}
/** 還沒歸脈絡的想法放這裡 */
export const NO_THREAD = '_none'
const THREAD_COLOR: Record<string, string> = {
  map: '#5f9bf0', field: '#9b8cf0', fit: '#ef7d57', money: '#e8b23d', kb: '#4fc1c9', portal: '#7cc47f', hhi: '#e07bb5', ai: '#8fb0e8', life: '#d4c45a',
  misc: '#a6b4c8', [NO_THREAD]: '#8a97a3',
}
const EXTRA = ['#6fd0a0', '#f08f8f', '#c9a0f0', '#f29e4c', '#3fb6a8', '#b0c46a']
export function threadColor(id: string): string {
  const hit = THREAD_COLOR[id]
  if (hit) return hit
  let h = 0
  for (const ch of id) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return EXTRA[h % EXTRA.length]!
}

/**
 * 想法＋feed → 圖。方向一律由早到晚（同時刻比編號），所以主線一定沒有環；同一對只留一條；否決的不進圖、另列 rejected。
 * map 為 null（沒有 feed）時照樣有節點與週，只是沒有關聯。
 */
export function buildGraph(ideas: readonly IdeaItem[], map: IdeaMapData | null, verdicts: ReadonlyMap<string, LinkVerdict> = new Map()): Graph {
  const known = new Set((map?.threads ?? []).map((t) => t.id))
  const sorted = [...ideas].sort((a, b) => (Date.parse(a.bornAt) || 0) - (Date.parse(b.bornAt) || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const byId = new Map<string, Node>()
  for (const idea of sorted) {
    if (byId.has(idea.id)) continue
    const day = taipeiDateOf(idea.bornAt)
    const place = map?.places.get(idea.id)
    byId.set(idea.id, { id: idea.id, n: byId.size, idea, day, week: mondayOf(day), thread: place && known.has(place) ? place : NO_THREAD, in: [], out: [], echo: [] })
  }
  const nodes = [...byId.values()]
  const pairs = new Set<string>()
  const rejected: MapLink[] = []
  let linkCount = 0
  for (const raw of map?.links ?? []) {
    const x = byId.get(raw.a), y = byId.get(raw.b)
    if (!x || !y || x === y) continue
    const [a, b] = x.n < y.n ? [x, y] : [y, x]
    const key = `${a.id}|${b.id}`
    if (pairs.has(key)) continue
    pairs.add(key)
    const link: MapLink = { ...raw, a: a.id, b: b.id }
    if (linkState(verdicts, link) === 'no') { rejected.push(link); continue }
    linkCount++
    if (link.kind === 'echo') { a.echo.push(link); b.echo.push(link) } else { a.out.push(link); b.in.push(link) }
  }
  const num = (id: string) => byId.get(id)!.n
  for (const nd of nodes) {
    nd.in.sort((p, q) => num(p.a) - num(q.a))
    nd.out.sort((p, q) => num(p.b) - num(q.b))
  }
  const counts = new Map<string, number>()
  for (const nd of nodes) counts.set(nd.thread, (counts.get(nd.thread) ?? 0) + 1)
  const threads = [...(map?.threads ?? []), { id: NO_THREAD, name: '還沒歸脈絡' }]
    .map((t) => ({ id: t.id, name: t.name, color: threadColor(t.id), count: counts.get(t.id) ?? 0 })).filter((t) => t.count > 0)
  return { nodes, byId, weeks: [...new Set(nodes.map((x) => x.week))].sort(), threads, linkCount, rejected }
}

/** 從一則往前（in）或往後（out）的所有節點 → 最長步數。節點序就是拓撲序，依序鬆弛，不遞迴。 */
export function reach(g: Graph, id: string, dir: 'in' | 'out'): Map<string, number> {
  const start = g.byId.get(id)
  const dist = new Map<string, number>()
  if (!start) return dist
  const step = dir === 'in' ? -1 : 1
  for (let i = start.n; i >= 0 && i < g.nodes.length; i += step) {
    const nd = g.nodes[i]!
    const d = nd === start ? 0 : dist.get(nd.id)
    if (d === undefined) continue
    for (const l of nd[dir]) {
      const o = dir === 'in' ? l.a : l.b
      if ((dist.get(o) ?? 0) < d + 1) dist.set(o, d + 1)
    }
  }
  return dist
}

// ── 週檢視 ──
export interface Comp { left: string[]; mid: string[][]; right: string[]; links: MapLink[] }
export interface WeekStage {
  week: string; born: number; connected: number; midCols: number; hasLeft: boolean; hasRight: boolean
  comps: Comp[]; lone: string[]; prev: string | null; next: string | null
}
const inThread = (nd: Node, th: string | null) => !th || nd.thread === th

/** 某週（可限一條脈絡）：這週的想法、它們直接承接的與直接長出的；依相連的一群一群排。前後週跳過沒內容的。 */
export function weekStage(g: Graph, week: string, th: string | null): WeekStage {
  const its = g.nodes.filter((x) => x.week === week && inThread(x, th))
  const inW = new Set(its.map((x) => x.id))
  const show = new Set(inW)
  for (const x of its) { x.in.forEach((l) => show.add(l.a)); x.out.forEach((l) => show.add(l.b)) }
  const links: MapLink[] = []
  for (const id of show) for (const l of g.byId.get(id)!.out) if (show.has(l.b) && (inW.has(l.a) || inW.has(l.b))) links.push(l)
  const adj = new Map<string, string[]>([...show].map((id) => [id, []]))
  for (const l of links) { adj.get(l.a)!.push(l.b); adj.get(l.b)!.push(l.a) }
  const dep = new Map<string, number>()
  for (const x of its) dep.set(x.id, Math.max(0, ...x.in.filter((l) => inW.has(l.a)).map((l) => dep.get(l.a)! + 1)))
  const num = (id: string) => g.byId.get(id)!.n
  const asc = (a: string, b: string) => num(a) - num(b)
  const seen = new Set<string>(), comps: Comp[] = [], lone: string[] = []
  for (const x of its) {
    if (seen.has(x.id)) continue
    const c: string[] = [], q = [x.id]
    seen.add(x.id)
    while (q.length) { const id = q.shift()!; c.push(id); for (const y of adj.get(id)!) if (!seen.has(y)) { seen.add(y); q.push(y) } }
    if (c.length === 1) { lone.push(x.id); continue }
    const mid: string[][] = []
    for (const id of c.filter((y) => inW.has(y)).sort(asc)) (mid[dep.get(id)!] ??= []).push(id)
    const out = c.filter((y) => !inW.has(y)).sort(asc)
    const set = new Set(c)
    // 同週但被脈絡篩掉的節點也在 out：依它與這一群的連線方向放左或右
    const isLeft = (id: string) => g.byId.get(id)!.out.some((l) => inW.has(l.b) && set.has(l.b))
    comps.push({ left: out.filter(isLeft), mid: [...mid].map((m) => m ?? []), right: out.filter((y) => !isLeft(y)), links: links.filter((l) => set.has(l.a)) })
  }
  const has = (w: string) => g.nodes.some((x) => x.week === w && inThread(x, th))
  const prev = [...g.weeks].reverse().find((w) => w < week && has(w)) ?? null
  const next = g.weeks.find((w) => w > week && has(w)) ?? null
  return {
    week, born: its.length, connected: its.filter((x) => x.in.some((l) => !inW.has(l.a))).length,
    midCols: Math.max(1, ...comps.map((c) => c.mid.length)), hasLeft: comps.some((c) => c.left.length > 0), hasRight: comps.some((c) => c.right.length > 0),
    comps, lone, prev, next,
  }
}

/** 預設停在哪一週：最近有內容的一週（可限脈絡）；指定的週沒有內容就挑不晚於它的最近一週 */
export function pickWeek(g: Graph, want: string | null, th: string | null): string | null {
  const ok = g.weeks.filter((w) => g.nodes.some((x) => x.week === w && inThread(x, th)))
  if (ok.length === 0) return null
  if (want === null) return ok[ok.length - 1]!
  if (ok.includes(want)) return want
  return [...ok].reverse().find((w) => w < want) ?? ok[0]!
}

// ── 想法檢視 ──
export interface IdeaStage {
  id: string; cols: Array<{ k: number; ids: string[] }>; links: MapLink[]; hiddenUp: number; hiddenDown: number
  total: number; done: number; prev: string | null; next: string | null
}
export const STEP_LIMIT = 2

export function ideaStage(g: Graph, id: string, full: boolean): IdeaStage | null {
  const me = g.byId.get(id)
  if (!me) return null
  const up = reach(g, id, 'in'), down = reach(g, id, 'out')
  const lim = full ? Infinity : STEP_LIMIT
  const cols = new Map<number, string[]>([[0, [id]]])
  const put = (k: number, x: string) => { const c = cols.get(k); if (c) c.push(x); else cols.set(k, [x]) }
  let hiddenUp = 0, hiddenDown = 0
  for (const [x, d] of up) { if (d <= lim) put(-d, x); else hiddenUp++ }
  for (const [x, d] of down) { if (d <= lim) put(d, x); else hiddenDown++ }
  const vis = new Set([...cols.values()].flat())
  const links: MapLink[] = []
  for (const x of vis) for (const l of g.byId.get(x)!.out) if (vis.has(l.b)) links.push(l)
  // 排序：右邊依父卡順序、左邊依子卡順序，線比較不交叉
  const ord = new Map<string, number>([[id, 0]])
  const keys = [...cols.keys()].sort((a, b) => a - b)
  const arrange = (k: number, near: (x: string) => string[]) => {
    const score = (x: string) => Math.min(...near(x).map((y) => ord.get(y) ?? 99), 99)
    const c = cols.get(k)!.sort((p, q) => score(p) - score(q) || g.byId.get(p)!.n - g.byId.get(q)!.n)
    c.forEach((x, i) => ord.set(x, i))
  }
  for (const k of keys.filter((x) => x > 0)) arrange(k, (x) => g.byId.get(x)!.in.filter((l) => vis.has(l.a)).map((l) => l.a))
  for (const k of keys.filter((x) => x < 0).reverse()) arrange(k, (x) => g.byId.get(x)!.out.filter((l) => vis.has(l.b)).map((l) => l.b))
  const all = [id, ...up.keys(), ...down.keys()]
  return {
    id, cols: keys.map((k) => ({ k, ids: cols.get(k)! })), links, hiddenUp, hiddenDown, total: all.length,
    done: all.filter((x) => g.byId.get(x)!.idea.status === 'done').length,
    prev: me.in.length ? me.in[me.in.length - 1]!.a : null, next: me.out.length ? me.out[0]!.b : null,
  }
}

/** 兩欄以上跨過去的線：要在中間欄留一格讓線走（否則藏在卡片後面） */
export function skipLinks(links: readonly MapLink[], colOf: (id: string) => number, col: number): MapLink[] {
  return links.filter((l) => colOf(l.a) < col && colOf(l.b) > col)
}

// ── 時間軸版面 ──
export const AXIS = { r: 11, step: 13.5, gapW: 34, pad: 15, minCol: 46, arc: 52, foot: 38, breakDays: 21 } as const
export interface AxisCol { week: string; x: number; w: number; count: number; month: string | null }
export interface AxisLayout { cols: AxisCol[]; breaks: number[]; pos: Map<string, { x: number; y: number }>; width: number; height: number; base: number }

export function axisLayout(g: Graph, boxW: number): AxisLayout {
  const groups = new Map<string, Node[]>(g.weeks.map((w) => [w, []]))
  for (const x of g.nodes) groups.get(x.week)!.push(x)
  const brk = g.weeks.map((w, i) => i > 0 && (dayMs(w) - dayMs(g.weeks[i - 1]!)) / 86_400_000 > AXIS.breakDays)
  const gaps = brk.filter(Boolean).length * AXIS.gapW
  // 一欄最寬 110：資料很少時不要撐成一大片
  const cw = Math.min(110, Math.max(AXIS.minCol, (boxW - AXIS.pad * 2 - gaps) / Math.max(1, g.weeks.length)))
  const per = Math.max(1, Math.floor((cw - 8) / AXIS.step))
  const rows = Math.max(1, ...[...groups.values()].map((l) => Math.ceil(l.length / per)))
  const base = AXIS.arc + rows * AXIS.step + 8
  const cols: AxisCol[] = [], breaks: number[] = [], pos = new Map<string, { x: number; y: number }>()
  let x = AXIS.pad, month = ''
  g.weeks.forEach((week, i) => {
    if (brk[i]) { breaks.push(x + AXIS.gapW / 2); x += AXIS.gapW }
    const list = groups.get(week)!
    // 月份用該週第一則想法的日期：12/29 那週第一則在 1/4 就標 1 月
    const m = list[0]!.day.slice(0, 7)
    cols.push({ week, x, w: cw, count: list.length, month: m !== month ? `${+m.slice(5)} 月` : null })
    month = m
    const left = x + (cw - (Math.min(per, list.length) * AXIS.step - (AXIS.step - AXIS.r))) / 2
    list.forEach((nd, j) => pos.set(nd.id, { x: left + (j % per) * AXIS.step + AXIS.r / 2, y: base - 7 - Math.floor(j / per) * AXIS.step }))
    x += cw
  })
  return { cols, breaks, pos, width: Math.max(boxW, x + AXIS.pad), height: base + AXIS.foot, base }
}

/** 兩顆圓點之間的弧線（往上拱，不超出軸頂） */
export function arcPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const y = Math.max(6, Math.min(a.y, b.y) - 18 - Math.min(48, Math.abs(a.x - b.x) * 0.22))
  return `M${a.x},${a.y}C${a.x},${y} ${b.x},${y} ${b.x},${b.y}`
}

export const isEnded = (it: IdeaItem): boolean => it.status !== 'done' && !isOpen(it.status)
