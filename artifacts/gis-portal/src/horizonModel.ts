// 立體首頁「山海日蝕」（5.6.0）的純邏輯：把真實資料換成場景要畫的東西。不碰 DOM、不發請求。
// 場景引擎在 horizonScene.ts，畫面在 HorizonHome.tsx。
//   山＝六面向近 90 天的分數；海＝從容（浪）與文字（今天的事、那幾天的事、搜尋結果）；日蝕＝目標離對準多近；整座海也是「記得什麼」。
// 鐵則：沒有紀錄的日子就是 null，畫成平的、寫「沒有紀錄」，不補值。
import type { HhiHistoryPoint } from './boardApi'
import { DIMENSIONS } from './dimensions'
import { compassTelemetry, evidenceId, type Goal, type GoalAiFeed, type GoalEvidence } from './goalsModel'
import type { HermesGraphData } from './hermesGraphApi'
import type { Insight } from './insightModel'
import type { DailyLife } from './milestones'
import { KIND_ORDER, kindLabel, type SearchHit, type SearchResponse } from './omniSearchModel'
import type { Trip } from './tripsApi'

export const DAYS = 90
export const TODAY = DAYS - 1
export const MAX_SEA = 6
/** 每座山最多幾個光點（只留最近的，免得糊成一片） */
export const MAX_CAMPS = 6

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ms = (iso: string): number => Date.parse(`${iso}T00:00:00Z`)

/** 日期 → 90 天軸上的第幾天（今天＝89；更早是負數）；格式不對回 null */
export function dayIndex(iso: string | null | undefined, todayIso: string): number | null {
  if (!iso) return null
  const d = iso.slice(0, 10)
  if (!DATE_RE.test(d) || Number.isNaN(ms(d))) return null
  return TODAY - Math.round((ms(todayIso) - ms(d)) / 86_400_000)
}
export function dateAt(i: number, todayIso: string): string {
  return new Date(ms(todayIso) - (TODAY - i) * 86_400_000).toISOString().slice(0, 10)
}
/** 12 月 9 日；跟今天不同年就加年份 */
export function sayDate(iso: string, todayIso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const base = `${m} 月 ${d} 日`
  return y === Number(todayIso.slice(0, 4)) ? base : `${y} 年 ${base}`
}
export const sayDay = (i: number, todayIso: string): string => (i === TODAY ? '今天' : sayDate(dateAt(i, todayIso), todayIso))

// ── 分數 ──
export interface Terrain {
  /** V[面向][第幾天]；沒有紀錄＝null */
  V: Array<Array<number | null>>
  /** 每天的幸福指數；沒有紀錄或舊公式＝null */
  total: Array<number | null>
  /** 有任何面向分數的天數 */
  recorded: number
}

const score = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null)

/** 歷史＋今天的即時分數 → 90 天地形。today 的即時值蓋過歷史（跟畫面上的數字同一個來源） */
export function buildTerrain(
  history: ReadonlyArray<HhiHistoryPoint>, todayIso: string,
  now: { displayed: number | null; dims: Record<string, number | null> } | null,
): Terrain {
  const V = DIMENSIONS.map(() => Array<number | null>(DAYS).fill(null))
  const total = Array<number | null>(DAYS).fill(null)
  for (const h of history) {
    const i = dayIndex(h.date, todayIso)
    if (i === null || i < 0 || i > TODAY) continue
    // 舊公式的總分是另一把尺，不混進來
    if (h.formula !== 'legacy') total[i] = score(h.displayedScore)
    DIMENSIONS.forEach((d, k) => { V[k][i] = score(h.components?.[d.key]) })
  }
  if (now) {
    total[TODAY] = score(now.displayed) ?? total[TODAY]
    DIMENSIONS.forEach((d, k) => { V[k][TODAY] = score(now.dims[d.key]) ?? V[k][TODAY] })
  }
  let recorded = 0
  for (let i = 0; i < DAYS; i++) if (V.some((a) => a[i] !== null)) recorded++
  return { V, total, recorded }
}

/** 山的高度（0～3）。六座山用同一把尺；尺的上下限跟著資料走，分數普遍偏低時山還是看得出起伏。前後兩天內有紀錄才有高度 */
export function buildHeights(V: Terrain['V']): number[][] {
  const all = V.flat().filter((v): v is number => v !== null).sort((a, b) => a - b)
  if (all.length === 0) return V.map((a) => a.map(() => 0))
  const lo = Math.min(51, all[Math.floor(all.length * 0.05)] - 6)
  const hi = Math.max(85, all[all.length - 1])
  return V.map((a) => a.map((_, i) => {
    let s = 0, w = 0
    for (let d = -2; d <= 2; d++) {
      const v = a[i + d]
      if (typeof v !== 'number') continue
      const g = [3, 2, 1][Math.abs(d)]
      s += v * g; w += g
    }
    return w === 0 ? 0 : Math.pow(Math.max(0, (s / w - lo) / (hi - lo)), 1.5) * 3
  }))
}

/** i 那天與 n 天前的差；任一天沒紀錄回 null */
export function change(a: ReadonlyArray<number | null>, i: number, n: number): number | null {
  const x = a[i], y = a[i - n]
  return typeof x === 'number' && typeof y === 'number' ? Math.round(x) - Math.round(y) : null
}

/** 大標題兩行：近兩週誰在長高、誰在往下掉 */
export function headline(V: Terrain['V'], day: number): [string, string] {
  const g = DIMENSIONS.map((d, k) => ({ n: d.label, c: change(V[k], day, 14) })).filter((x): x is { n: string; c: number } => x.c !== null)
  if (g.length === 0) return ['這時候的紀錄還不夠，', '看不出誰在長高。']
  g.sort((a, b) => b.c - a.c)
  const up = g.filter((x) => x.c >= 1).slice(0, 2).map((x) => x.n)
  const low = g[g.length - 1]
  if (up.length === 0) return low.c <= -1 ? ['這兩週沒有山長高，', `${low.n}往下掉。`] : ['六座山都很穩，', '這兩週沒什麼起伏。']
  const first = `${up.join('和')}在長高，`
  if (up.includes(low.n)) return [first, '其他面向還沒有紀錄。']
  return [first, low.c <= -1 ? `${low.n}往下掉。` : '沒有哪座往下掉。']
}

/** 從容 → 浪的大小（引擎的 rough）；沒紀錄給中間值 */
export const waveOf = (calm: number | null): number => (calm === null ? 1 : Math.max(0.45, Math.min(1.7, (92 - calm) / 24)))
export function seaWords(calm: number | null): string {
  if (calm === null) return '從容沒有紀錄，海先維持普通的浪'
  return `從容 ${Math.round(calm)}，${calm >= 76 ? '海很平' : calm >= 60 ? '海上有點浪' : '海上浪大'}`
}

// ── 事情（光點、海面文字、卡片共用） ──
export interface Note {
  id: string
  /** 短標題（海面上那一行） */
  title: string
  /** 出處：日期＋哪裡來的 */
  meta: string
  body: string
  /** YYYY-MM-DD */
  date: string
  /** 第幾天；不在 90 天內可為負 */
  i: number
  /** 屬於哪座山（DIMENSIONS 的順序）；知識庫沒寫明就是 null，不畫在山上 */
  dim: number | null
  /** 前往原頁的 hash；沒有就只看卡片 */
  href: string | null
  /** 知識庫已經連好的相關項目 */
  kin: Array<{ label: string; href: string }>
}

export function shortTitle(s: string, n = 16): string {
  const t = s.replace(/\s+/g, ' ').trim()
  const cut = t.split(/[。！？；\n]/)[0]
  const base = cut.length >= 4 ? cut : t
  const cs = [...base]
  return cs.length <= n ? base : `${cs.slice(0, n - 1).join('')}…`
}

const EV_SOURCE: Record<GoalEvidence['source'], string> = { diary: '日記', idea: '想法', trip: '遊記', insight: '心得' }
const dimIndex = (key: string | null): number | null => {
  const k = DIMENSIONS.findIndex((d) => d.key === key)
  return k < 0 ? null : k
}

/** 事件與心得影響到的面向（thing-dims feed）：`event:<id>`／`insight:<id>` → 面向順位與一句理由。知識庫沒標的不在裡面 */
export type ThingDims = ReadonlyMap<string, { dims: number[]; why: string }>
export function parseThingDims(raw: unknown): ThingDims {
  const out = new Map<string, { dims: number[]; why: string }>()
  const things = (raw as { things?: unknown } | null)?.things
  for (const t of Array.isArray(things) ? (things as Array<Record<string, unknown> | null>) : []) {
    if (!t || (t.kind !== 'event' && t.kind !== 'insight') || typeof t.id !== 'string' || !Array.isArray(t.dims)) continue
    const dims = [...new Set(t.dims.flatMap((d) => { const k = typeof d === 'string' ? dimIndex(d) : null; return k === null ? [] : [k] }))]
    if (dims.length > 0) out.set(`${t.kind}:${t.id}`, { dims, why: typeof t.why === 'string' ? t.why.trim() : '' })
  }
  return out
}

export interface NoteSources {
  todayIso: string
  goalAi: GoalAiFeed | null
  insights: readonly Insight[]
  trips: readonly Trip[]
  life: DailyLife | null
  graph: HermesGraphData | null
  things?: ThingDims
}

/** 有日期的事全部攤平。掛得上山的只有：目標證據、心得、事件（管線標了面向的）、運動→身體、相處→關係、旅行／新店／作品→玩樂 */
export function buildNotes(s: NoteSources): Note[] {
  const out: Note[] = []
  const add = (n: Omit<Note, 'i' | 'meta' | 'title'> & { from: string; title: string }) => {
    const i = dayIndex(n.date, s.todayIso)
    if (i === null || i > TODAY || !n.title.trim()) return
    out.push({ id: n.id, title: shortTitle(n.title), body: n.body, dim: n.dim, href: n.href, kin: n.kin, date: n.date.slice(0, 10), i, meta: `${sayDate(n.date, s.todayIso)}・${n.from}` })
  }
  for (const g of s.goalAi?.goals ?? []) {
    g.evidence.forEach((e) => add({ id: `ev:${g.code}:${evidenceId(g.code, e)}`, date: e.date, from: EV_SOURCE[e.source], title: e.text, body: e.text, dim: dimIndex(e.dim), href: `#goal/${g.code}`, kin: [] }))
  }
  for (const x of s.insights) {
    add({
      id: `in:${x.id}`, date: x.date, from: '心得', title: x.text, body: x.text, dim: s.things?.get(`insight:${x.id}`)?.dims[0] ?? null, href: `#insight/${encodeURIComponent(x.id)}`,
      kin: [
        ...x.links.ideas.slice(0, 2).map((l) => ({ label: `想法：${l.title}`, href: `#ideas/${encodeURIComponent(l.id)}` })),
        ...x.links.topics.slice(0, 2).map((l) => ({ label: `知識：${l.name}`, href: `#knowledge/${encodeURIComponent(l.id)}` })),
        ...x.links.people.filter((p) => p.dossier).slice(0, 1).map((l) => ({ label: l.name, href: `#dossier/person/${encodeURIComponent(l.dossier ?? l.name)}` })),
      ],
    })
  }
  const play = dimIndex('travel'), body = dimIndex('fitness'), close = dimIndex('social')
  for (const t of s.trips) {
    if (t.status === 'planned') continue
    add({ id: `tr:${t.id}`, date: t.start, from: '遊記', title: t.name, body: t.summary ?? t.name, dim: play, href: `#sea/trips/trip-${encodeURIComponent(t.id)}`, kin: [] })
  }
  for (const d of Object.values(s.life ?? {})) {
    const day = `#time/day/${d.date}`
    if (d.workouts.length > 0) add({ id: `wk:${d.date}`, date: d.date, from: '運動紀錄', title: d.workouts.join('、'), body: `這天練了 ${d.workouts.join('、')}。`, dim: body, href: day, kin: [] })
    const met = [...new Set([...d.coreNames, ...d.reconnected])]
    if (met.length > 0) add({ id: `so:${d.date}`, date: d.date, from: '日記', title: `跟${met.slice(0, 3).join('、')}在一起`, body: d.reconnected.length > 0 ? `久違地跟${d.reconnected.join('、')}碰面。` : `這天好好陪了${met.join('、')}。`, dim: close, href: day, kin: [] })
    for (const w of d.works) add({ id: `wo:${d.date}:${w.title}`, date: d.date, from: '看過玩過的', title: `《${w.title}》`, body: `《${w.title}》，你給 ${w.stars} 顆星。`, dim: play, href: day, kin: [] })
    if (d.newPlaces.length > 0) add({ id: `pl:${d.date}`, date: d.date, from: '新店', title: `第一次去${d.newPlaces[0]}`, body: `這天去了新的地方：${d.newPlaces.join('、')}。`, dim: play, href: '#sea/trips', kin: [] })
  }
  for (const e of s.graph?.graph?.events ?? []) {
    if (e.domain === 'system') continue
    add({ id: `ge:${e.id}`, date: e.date, from: e.case ? `事件，${e.case}` : '事件', title: e.title, body: e.title, dim: s.things?.get(`event:${e.id}`)?.dims[0] ?? null, href: `#dossier/event/${encodeURIComponent(e.id)}`, kin: e.case ? [{ label: `案件：${e.case}`, href: `#dossier/case/${encodeURIComponent(e.case)}` }] : [] })
  }
  return out
}

/** 山上的光點：掛得上面向、在 90 天內，每座最多 MAX_CAMPS 個（新的優先，同一天只留一個） */
export function campsOf(notes: readonly Note[]): Note[] {
  return DIMENSIONS.flatMap((_, k) => {
    const seen = new Set<number>()
    return notes.filter((n) => n.dim === k && n.i >= 0).sort((a, b) => b.i - a.i)
      .filter((n) => (seen.has(n.i) ? false : (seen.add(n.i), true))).slice(0, MAX_CAMPS)
  })
}

// 同樣近的時候，先講心得，再講目標證據、遊記、生活，最後才是事件
const RANK: Record<string, number> = { in: 0, ev: 1, tr: 2, so: 3, wo: 3, pl: 4, wk: 5, ge: 6 }
/** 那幾天發生的事：前後 3 天、最多 3 則、標題不重複，照時間排 */
export function notesNear(notes: readonly Note[], day: number, span = 3, max = 3): Note[] {
  const seen = new Set<string>()
  return notes.filter((n) => Math.abs(n.i - day) <= span)
    .sort((a, b) => Math.abs(a.i - day) - Math.abs(b.i - day) || (RANK[a.id.slice(0, 2)] ?? 9) - (RANK[b.id.slice(0, 2)] ?? 9))
    .filter((n) => (seen.has(n.title) ? false : (seen.add(n.title), true)))
    .slice(0, max).sort((a, b) => a.i - b.i)
}

// ── 面向標籤的位置 ──
export type Box = readonly [x0: number, y0: number, x1: number, y1: number]
export const LABEL_H = 29
/** 離山頂太遠就看不出是誰的標籤，寧可不畫 */
const MAX_LIFT = 110
/** 標籤從山頂往上讓開彼此與畫面上的文字；讓不開就不畫（null）。at＝標籤左上角想放的位置 */
export function placeLabels(want: ReadonlyArray<{ x: number; y: number; w: number } | null>, text: readonly Box[], minY: number, maxLift = MAX_LIFT): Array<{ x: number; y: number } | null> {
  const taken: Box[] = [...text]
  return want.map((a) => {
    if (!a) return null
    let y = a.y
    for (;;) {
      const hit = taken.find((b) => a.x < b[2] && a.x + a.w > b[0] && y < b[3] && y + LABEL_H > b[1])
      if (!hit) break
      y = hit[1] - LABEL_H
    }
    if (y < minY || a.y - y > maxLift) return null
    taken.push([a.x, y, a.x + a.w, y + LABEL_H])
    return { x: a.x, y }
  })
}

/** 山頂旁放不下時的排法：有分數的面向排成一列，(x, y) 是第一個的左上角 */
export function rowLabels(widths: ReadonlyArray<number | null>, x: number, y: number): Array<{ x: number; y: number } | null> {
  let at = x
  return widths.map((w) => { if (w === null) return null; const p = { x: at, y }; at += w + 8; return p })
}

// ── 日蝕 ──
export interface EclipseView {
  code: string | null
  title: string
  /** 今天離對準多近的說法 */
  word: string
  /** 露出多少光 0～1；null＝還看不出來 */
  near: number | null
  /** 最近幾件依據；id＝對應筆記（buildNotes）的 id */
  evidence: Array<{ id: string; i: number; k: number; stance: 'aligned' | 'drift'; text: string; date: string }>
}

/** code 給了就看那個目標（目標頁），沒給看第一個進行中的 */
export function eclipseOf(goals: readonly Goal[], goalAi: GoalAiFeed | null, todayIso: string, code: string | null = null): EclipseView {
  const g = (code && goals.find((x) => x.code === code)) || goals.find((x) => x.status === 'active')
  if (!g) return { code: null, title: '還沒有目標', word: '點這裡寫一個方向', near: null, evidence: [] }
  const t = compassTelemetry(g.alignment)
  const word = { aligned: '走在這個方向上', drift: '偏了一點', off: '離得有點遠', unknown: '還看不出來' }[t.band]
  const evidence = (goalAi?.goals.find((x) => x.code === g.code)?.evidence ?? []).flatMap((e) => {
    const i = dayIndex(e.date, todayIso), k = dimIndex(e.dim)
    return i !== null && i >= 0 && i <= TODAY && k !== null ? [{ id: `ev:${g.code}:${evidenceId(g.code, e)}`, i, k, stance: e.stance, text: e.text, date: e.date }] : []
  }).sort((a, b) => b.i - a.i).slice(0, 3)
  return { code: g.code, title: g.title, word, near: t.band === 'unknown' ? null : 1 - Math.min(45, Math.abs(t.angle)) / 45, evidence }
}

// ── 搜尋 ──
/** 搜尋結果 → 海面上最多 6 則：最佳命中一定在，其餘各類輪流取，最後新的排前面（近處） */
export function seaHits(r: SearchResponse, max = MAX_SEA): SearchHit[] {
  const key = (h: SearchHit) => `${h.kind}:${h.id}`
  const out: SearchHit[] = [], seen = new Set<string>()
  const take = (h: SearchHit | null | undefined) => { if (h && out.length < max && !seen.has(key(h))) { seen.add(key(h)); out.push(h) } }
  take(r.best)
  const groups = [...r.groups].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  const deepest = Math.max(0, ...groups.map((g) => g.items.length))
  for (let n = 0; n < deepest && out.length < max; n++) for (const g of groups) take(g.items[n])
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}
export function hitMeta(h: SearchHit, todayIso: string): string {
  const d = h.date && dayIndex(h.date, todayIso) !== null ? sayDate(h.date, todayIso) : null
  return d ? `${d}・${kindLabel(h.kind)}` : kindLabel(h.kind)
}
/** 日期 → 沉多深（0 水面～.82 很深）；沒有日期放中間 */
export function depthOf(date: string | null, todayIso: string): number {
  const i = dayIndex(date, todayIso)
  return i === null ? 0.4 : Math.min(0.82, Math.sqrt(Math.max(0, TODAY - i) / 480) * 0.95)
}

// ── 這台裝置的選擇 ──
export type HomeStyle = 'horizon' | 'classic'
export type Power = 'full' | 'save'
type Store = Pick<Storage, 'getItem' | 'setItem'>
const local = (): Store | null => { try { return window.localStorage } catch { return null } }
const read = (k: string, s: Store | null): string | null => { try { return s?.getItem(k) ?? null } catch { return null } }
const write = (k: string, v: string, s: Store | null) => { try { s?.setItem(k, v) } catch { /* 存不進去就只在這次有效 */ } }
export const readHomeStyle = (s: Store | null = local()): HomeStyle => (read('home-style', s) === 'classic' ? 'classic' : 'horizon')
export const saveHomeStyle = (v: HomeStyle, s: Store | null = local()): void => write('home-style', v, s)
export const readPower = (s: Store | null = local()): Power => (read('horizon-power', s) === 'save' ? 'save' : 'full')
export const savePower = (v: Power, s: Store | null = local()): void => write('horizon-power', v, s)

// ── 時間之河在窄螢幕的排法 ──
/** 手指點得到的最小高度 */
export const TAP = 44
/** 水面一排字（標題＋下面一行）的高度是字級的幾倍；跟 horizonScene 的 ROW_H / FONT_PX 一致 */
const ROW_K = 208 / 84
/** 連到的字排在按鈕上面（放不下就換行），眼前那件再往上；回傳畫面比例 0～1 與字級 px */
export function riverLayout({ W, H, folk, oarTop }: { W: number; H: number; folk: number; oarTop: number | null }): { stoneY: number; folk: Array<[number, number, number]> } {
  const big = W >= 600, cols = Math.max(1, Math.min(folk, big && W >= 780 ? 3 : 2))
  // 標題最多 12 個字：字級跟著欄寬縮，兩欄才不會疊到、也不會跑出螢幕
  const fs = Math.min(big ? 20 : 15, (W / cols - 18) / 12), pitch = Math.max(TAP, fs * ROW_K + 6), rows = Math.ceil(folk / cols)
  const bottom = Math.min(oarTop ?? H * 0.87, H) - 6
  const out = Array.from({ length: folk }, (_, i): [number, number, number] => {
    const r = Math.floor(i / cols), n = Math.min(cols, folk - r * cols)
    return [((i % cols) + 0.5) / n, (bottom - (rows - r - 0.5) * pitch) / H, fs]
  })
  return { stoneY: Math.min(0.75, (bottom - rows * pitch - ((big ? 30 : 21) * ROW_K) / 2 - 2) / H), folk: out }
}
/** 點在哪個字上：小的字放大到手指點得到；重疊時選中心最近的 */
export function nearestBox(boxes: readonly Box[], x: number, y: number): number | null {
  let best: number | null = null, bd = Infinity
  boxes.forEach(([l, t, r, b], i) => {
    const hw = Math.max(TAP, r - l + 12) / 2, hh = Math.max(TAP, b - t + 8) / 2, dx = Math.abs(x - (l + r) / 2), dy = Math.abs(y - (t + b) / 2)
    if (dx > hw || dy > hh) return
    const d = Math.hypot(dx / hw, dy / hh)
    if (d < bd) { bd = d; best = i }
  })
  return best
}
