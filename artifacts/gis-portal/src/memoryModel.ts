// 「記得什麼」清單與「事情頁」（6.0.0）的純邏輯：把知識庫各處的東西變成同一種項目、同一種頁。不碰 DOM、不發請求。
// 鐵則：只寫資料裡真的連著的關係；沒連到就讓畫面照實說沒有，不推測。
import type { IdeaItem } from './boardApi'
import { DIMENSIONS } from './dimensions'
import { dimHref } from './dimensionPageModel'
import type { FoodPlace } from './foodMap'
import type { Goal } from './goalsModel'
import type { HermesGraphData } from './hermesGraphApi'
import { dayIndex, sayDate, shortTitle, TODAY, type Note, type Terrain, type ThingDims } from './horizonModel'
import { RELATION_LABEL, type Insight } from './insightModel'
import type { Topic } from './knowledgeViewModel'
import { STATUS_LABEL } from './ideasView'
import type { LifeFace } from './lifeViewModel'
import { kindLabel, type SearchKind, type SearchPreview } from './omniSearchModel'
import type { Principle } from './principleModel'
import type { ReportCatalogItem } from './statusAsideModel'
import { thingHash } from './timeRulerModel'
import type { FoodPhoto } from './foodMap'
import type { Trip } from './tripsApi'

export type MemKind = 'all' | 'case' | 'person' | 'insight' | 'topic' | 'diary' | 'place' | 'report' | 'idea'
/** more＝這一類的完整頁 */
export const MEM_KINDS: ReadonlyArray<{ id: MemKind; label: string; more?: { label: string; hash: string } }> = [
  { id: 'all', label: '全部' },
  { id: 'case', label: '手上的事', more: { label: '看海上的案件', hash: '#past/dossier' } },
  { id: 'person', label: '人', more: { label: '看海上的人', hash: '#past/dossier' } },
  { id: 'insight', label: '心得', more: { label: '看心得的星空', hash: '#past/islands' } },
  { id: 'topic', label: '知識', more: { label: '去知識群島', hash: '#knowledge' } },
  { id: 'diary', label: '日記', more: { label: '沿著日子走', hash: '#past/timeline' } },
  { id: 'place', label: '去過的地方', more: { label: '在海上的地圖看', hash: '#dim/travel?map=' } },
  { id: 'report', label: '報告', more: { label: '看海上的瓶中信', hash: '#past/reports' } },
  { id: 'idea', label: '想法', more: { label: '看天上的燈', hash: '#ideas' } },
]

export interface MemItem {
  id: string
  kind: MemKind
  title: string
  meta: string
  /** YYYY-MM-DD；不明＝null（只有看今天時才列） */
  date: string | null
  href?: string
  /** 報告是站外檔案，另開分頁 */
  file?: string
}

export interface MemSources {
  todayIso: string
  graph: HermesGraphData | null
  insights: readonly Insight[]
  topics: readonly Topic[]
  trips: readonly Trip[]
  places: readonly FoodPlace[]
  reports: readonly ReportCatalogItem[]
  ideas?: readonly IdeaItem[]
  notes: readonly Note[]
}

/** 上游少給一段時當作沒有，不讓整頁打不開 */
const list = <T>(a: readonly T[] | null | undefined): readonly T[] => (Array.isArray(a) ? a : [])
const later = (a: string | null, b: string | null): number => (b ?? '').localeCompare(a ?? '')
const okDate = (d: string | null | undefined): string | null => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null)

export function buildMemory(s: MemSources): MemItem[] {
  const say = (d: string | null) => (d ? sayDate(d, s.todayIso) : '日期不明')
  const out: MemItem[] = []
  const add = (kind: MemKind, id: string, title: string, date: string | null, what: string, to: Pick<MemItem, 'href' | 'file'>) => {
    if (title.trim()) out.push({ id: `${kind}:${id}`, kind, title: title.replace(/\s+/g, ' ').trim(), date, meta: `${say(date)}・${what}`, ...to })
  }
  const g = s.graph?.graph
  if (g) {
    const dateOf = new Map(list(g.events).map((e) => [e.id, okDate(e.date)]))
    const last = new Map<string, string>()
    const touch = (key: string, id: string) => { const d = dateOf.get(id); if (d && d > (last.get(key) ?? '')) last.set(key, d) }
    list(g.caseEdges).forEach((e) => touch(`c:${e.case}`, e.eventId))
    list(g.edges).forEach((e) => touch(`p:${e.person}`, e.eventId))
    // 系統類案件不是使用者手上的事
    const system = new Set(g.cases.map((c) => c.name).filter((n) => { const ds = g.events.filter((e) => e.case === n); return ds.length > 0 && ds.every((e) => e.domain === 'system') }))
    for (const c of g.cases) if (!system.has(c.name)) add('case', c.name, c.name, last.get(`c:${c.name}`) ?? null, c.taskState === '已結案' ? '已結案' : `案件，${c.eventCount} 件事`, { href: thingHash('case', c.name) })
    for (const p of g.people) if (p.eventCount > 0) add('person', p.name, p.name, last.get(`p:${p.name}`) ?? null, `一起出現過 ${p.eventCount} 次`, { href: thingHash('person', p.name) })
  }
  for (const x of s.insights) add('insight', x.id, x.text, okDate(x.date), x.thread ? `心得，${x.thread}` : '心得', { href: thingHash('insight', x.id) })
  for (const t of s.topics) if (t.revision > 0) add('topic', t.id, t.name, okDate(t.updated ?? t.lastSeen), `知識，出自 ${t.docs} 份紀錄`, { href: thingHash('topic', t.id) })
  for (const t of s.trips) if (t.status !== 'planned') add('place', `trip:${t.id}`, t.name, okDate(t.start), `遊記${t.area ? `，${t.area}` : ''}`, { href: thingHash('trip', t.id) })
  for (const p of s.places) if (p.status === 'visited' || p.status === 'favorite') add('place', `food:${p.id}`, p.name, okDate(p.visitedAt ?? p.addedAt), `去過${p.area ? `，${p.area}` : ''}`, { href: thingHash('place', p.id) })
  for (const r of s.reports) add('report', r.path, r.title, okDate(r.date), `報告${r.project ? `，${r.project}` : ''}`, { file: r.path })
  for (const x of s.ideas ?? []) add('idea', x.id, x.title, okDate(x.bornAt), `想法，${STATUS_LABEL[x.status] ?? '還在想'}`, { href: thingHash('idea', x.id) })
  // 日記：同一天的事併成一則
  const days = new Map<string, string[]>()
  for (const n of s.notes) { const a = days.get(n.date) ?? []; if (!a.includes(n.title)) a.push(n.title); days.set(n.date, a) }
  for (const [d, names] of days) add('diary', d, names.slice(0, 2).join('、'), d, names.length > 2 ? `日記，那天記了 ${names.length} 件事` : '日記', { href: thingHash('diary', d) })
  return out.sort((a, b) => later(a.date, b.date))
}

/** 首頁通往想法庫的那句話：最新想到什麼。還沒有想法就只說去看看 */
export function ideaDoor(ideas: readonly Pick<IdeaItem, 'title' | 'bornAt'>[]): string {
  const own = ideas.filter((x) => typeof x?.title === 'string' && x.title.trim() !== '')
  if (own.length === 0) return '看天上的燈'
  const last = own.reduce((a, b) => ((okDate(b.bornAt) ?? '') > (okDate(a.bornAt) ?? '') ? b : a))
  return `${own.length} 個想法，最新：${shortTitle(last.title, 14)}`
}

/** 分類＋時間軸：只列那天以前的。「全部」每類輪流取，免得被數量多的那一類洗掉 */
export function pickMemory(items: readonly MemItem[], kind: MemKind, day: number, todayIso: string): MemItem[] {
  const till = items.filter((x) => (kind === 'all' || x.kind === kind) && (x.date === null ? day === TODAY : (dayIndex(x.date, todayIso) ?? 0) <= day))
  if (kind !== 'all') return till
  const seen = new Map<MemKind, number>()
  return till.map((x) => { const n = seen.get(x.kind) ?? 0; seen.set(x.kind, n + 1); return { x, n: Math.floor(n / 2) } })
    .sort((a, b) => a.n - b.n || later(a.x.date, b.x.date)).map((a) => a.x)
}

const HIT_KIND: Partial<Record<SearchKind, MemKind>> = { case: 'case', event: 'case', object: 'case', person: 'person', insight: 'insight', topic: 'topic', concept: 'topic', method: 'topic', source: 'topic', template: 'topic', diary: 'diary', place: 'place', trip: 'place', idea: 'idea' }
/** 搜尋結果屬於哪一類；倉庫、工具只在「全部」裡 */
export const memKindOf = (k: SearchKind): MemKind | null => HIT_KIND[k] ?? null

// ── 事情頁 ──
/** 知識庫的 [[2026-11-23_標題]] 換成看得懂的字 */
export const plain = (s: string): string => s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, (_, __, x: string) => `「${x.replace(/^\d{4}-(\d{2})-(\d{2})_/, (_m, a: string, b: string) => `${Number(a)}/${Number(b)} `)}」`)
export interface Link { label: string; sub?: string; href: string }
export interface Step { date: string | null; title: string; sub: string; href: string | null; here: boolean; /** 知識庫裡跟這件事連著的人、案件、物件 */ folk?: Link[]; /** 影響到哪個面向 */ dim?: number | null; /** 原文在哪，可以就地讀 */ read?: { kind: SearchKind | 'period'; id: string }; /** 記下的時刻 HH:MM，用來在日記裡找到那一段 */ time?: string | null; /** 那一刻拍的相片 */ photos?: FoodPhoto[] }
export interface Thing {
  title: string
  /** 哪裡來的（標題上面那行） */
  from: string
  say: string
  date: string | null
  steps: Step[]
  kin: Link[]
  /** 影響到：面向、方向、人生觀。空陣列＝知識庫還沒寫明 */
  moves: Link[]
  full: { label: string; hash: string } | null
}
export interface ThingSources {
  todayIso: string
  graph: HermesGraphData | null
  insights: readonly Insight[]
  ideas: readonly IdeaItem[]
  notes: readonly Note[]
  goals: readonly Goal[]
  faces: readonly LifeFace[]
  principles: readonly Principle[]
  things?: ThingDims
  trips?: readonly Trip[]
  places?: readonly FoodPlace[]
}

/** 玩樂頁的海上地圖，直接點亮某個地方 */
export const mapHash = (name = ''): string => `#dim/travel?map=${encodeURIComponent(name)}`

/** 同一張地圖，只亮想去、還沒去的 */
export const WANT_MAP = `${mapHash()}&chip=want`

/** 一條時間之河最多放幾件；放得下就全部，不再叫人去別頁看剩下的 */
const STEPS = 400
const uniq = (ls: Link[]): Link[] => ls.filter((l, i) => ls.findIndex((x) => x.href === l.href) === i)
const lifeOf = (k: number, why: string): Link => ({ label: DIMENSIONS[k].label, sub: why, href: dimHref(DIMENSIONS[k].key) })
const dimAt = (name: string | null): number => (name ? DIMENSIONS.findIndex((d) => d.key === name || d.label === name) : -1)

/** 這件事是哪些目標、人生觀、判準的根據 */
function rootsOf(kind: 'insight' | 'idea', id: string, s: ThingSources): Link[] {
  return [
    ...s.goals.filter((g) => g.links.some((l) => l.kind === kind && l.ref === id)).map((g) => ({ label: g.title, sub: '這個方向的根據', href: `#goal/${g.code}` })),
    ...(kind === 'insight' ? s.faces.filter((f) => f.ev.includes(id) || f.rounds.some((r) => r.ev.includes(id))).map((f) => ({ label: `你的${f.name}`, sub: '寫進了人生觀', href: `#view/${f.id}` })) : []),
    ...(kind === 'insight' ? s.principles.filter((p) => p.rounds.some((r) => r.ev.includes(id))).map((p) => ({ label: p.name, sub: '成了一條判準', href: `#past/principles/${encodeURIComponent(p.id)}` })) : []),
  ]
}

/** 知識庫標的：這件事影響到哪個面向 */
const dimsOf = (kind: 'event' | 'insight', id: string, s: ThingSources): Link[] => {
  const t = s.things?.get(`${kind}:${id}`)
  return t ? t.dims.map((k, n) => lifeOf(k, n === 0 && t.why ? t.why : n === 0 ? '屬於這個面向' : '也跟這個面向有關')) : []
}
/** 案件、人、物件：看自己那些事各影響到哪個面向，多的在前 */
function dimsAcross(ids: readonly string[], s: ThingSources): Link[] {
  const n = new Map<number, number>()
  ids.forEach((id) => s.things?.get(`event:${id}`)?.dims.forEach((k) => n.set(k, (n.get(k) ?? 0) + 1)))
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map(([k, c]) => lifeOf(k, `其中 ${c} 件事`))
}

/** 不靠網路就能組出來的部分；認不得（要等預覽）回 null */
export function buildThing(kind: string, id: string, s: ThingSources): Thing | null {
  const g = s.graph?.graph
  const day = (d: string | null) => (d ? sayDate(d, s.todayIso) : '日期不明')
  /** 沒有自己原文的那一步：點了就讀那天的日記，不要點了沒反應 */
  const dayOf = (d: string | null | undefined): Pick<Step, 'read'> => { const id = okDate(d ?? null); return id ? { read: { kind: 'diary', id } } : {} }
  const eventStep = (e: { id: string; date: string; title: string }, here = false): Step => ({ date: okDate(e.date), title: e.title, sub: day(okDate(e.date)), href: here ? null : thingHash('event', e.id), here, dim: s.things?.get(`event:${e.id}`)?.dims[0] ?? null, read: { kind: 'event', id: e.id },
    folk: uniq([
      ...(g?.edges ?? []).filter((x) => x.eventId === e.id).map((x) => ({ label: x.person, sub: x.role || '在場', href: thingHash('person', x.person) })),
      ...(g?.caseEdges ?? []).filter((x) => x.eventId === e.id).map((x) => ({ label: x.case, sub: '案件', href: thingHash('case', x.case) })),
      ...(g?.objectEdges ?? []).filter((x) => x.eventId === e.id).map((x) => ({ label: x.object, sub: '物件', href: thingHash('object', x.object) })),
    ]).filter((x) => x.label !== id) })
  const eventsOf = (ids: Iterable<string>) => { const want = new Set(ids); return (g?.events ?? []).filter((e) => want.has(e.id)).sort((a, b) => later(okDate(a.date), okDate(b.date))) }
  const tell = (k: 'person' | 'case' | 'object') =>
    g?.hubAssessments.find((h) => h.kind === k && h.hub === id)?.text ?? [...(g?.hubNarratives ?? [])].filter((h) => h.kind === k && h.hub === id && h.type === 'weave').sort((a, b) => later(a.date, b.date))[0]?.text ?? ''
  const count = (names: string[]) => { const m = new Map<string, number>(); names.forEach((n) => m.set(n, (m.get(n) ?? 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]) }

  if (g && (kind === 'person' || kind === 'case' || kind === 'object')) {
    const ids = kind === 'person' ? g.edges.filter((e) => e.person === id).map((e) => e.eventId) : kind === 'case' ? g.caseEdges.filter((e) => e.case === id).map((e) => e.eventId) : g.objectEdges.filter((e) => e.object === id).map((e) => e.eventId)
    const known = kind === 'person' ? g.people.some((x) => x.name === id) : kind === 'case' ? g.cases.some((x) => x.name === id) : g.objects.some((x) => x.name === id)
    if (!known && ids.length === 0) return null
    const own = eventsOf(ids), set = new Set(own.map((e) => e.id))
    const rel = kind === 'person' ? g.personRelations.filter((r) => r.from === id || r.to === id).map((r) => { const o = r.from === id ? r.to : r.from; return { label: o, sub: r.description, href: thingHash('person', o) } }) : []
    const cases = kind === 'case' ? [] : count(g.caseEdges.filter((e) => set.has(e.eventId)).map((e) => e.case)).slice(0, 4).map(([n, c]) => ({ label: n, sub: `案件，一起出現 ${c} 次`, href: thingHash('case', n) }))
    const folk = kind === 'person' ? [] : count(g.edges.filter((e) => set.has(e.eventId)).map((e) => e.person)).slice(0, 5).map(([n, c]) => ({ label: n, sub: `一起做過 ${c} 件事`, href: thingHash('person', n) }))
    const state = kind === 'case' ? g.cases.find((c) => c.name === id)?.taskState : null
    const last = own[0] ? okDate(own[0].date) : null
    // 從他身上學到的心得，照日期跟事情排在同一條河裡
    const learned: Step[] = kind === 'person' ? s.insights.filter((i) => i.links.people.some((p) => p.dossier === id)).map((i) => ({ date: okDate(i.date), title: i.text, sub: `${day(okDate(i.date))}・從這個人身上想到的`, href: thingHash('insight', i.id), here: false, dim: s.things?.get(`insight:${i.id}`)?.dims[0] ?? null })) : []
    return {
      title: id, from: `${kind === 'person' ? '人' : kind === 'case' ? '案件' : '物件'}${state ? `・${state}` : ''}・${own.length} 件事`, date: null,
      say: tell(kind) || (own[0] ? `最近一次：${day(last)}，${own[0].title}` : '還沒有連到任何事。'),
      steps: [...own.map((e) => eventStep(e)), ...learned].sort((a, b) => later(a.date, b.date)).slice(0, STEPS), kin: uniq([...rel, ...cases, ...folk]), moves: dimsAcross(own.map((e) => e.id), s),
      full: null,
    }
  }
  if (g && kind === 'event') {
    const e = g.events.find((x) => x.id === id)
    if (!e) return null
    const cases = [...new Set([...(e.case ? [e.case] : []), ...g.caseEdges.filter((x) => x.eventId === id).map((x) => x.case)])]
    const all = cases[0] ? eventsOf(g.caseEdges.filter((x) => x.case === cases[0]).map((x) => x.eventId)) : []
    const at = all.findIndex((x) => x.id === id)
    const near = at < 0 ? [e] : all.slice(0, STEPS)
    return {
      title: e.title, from: `${day(okDate(e.date))}・事件`, date: okDate(e.date), say: cases[0] ? `「${cases[0]}」裡的一件事。` : '',
      steps: near.map((x) => eventStep(x, x.id === id)),
      kin: uniq([
        ...cases.map((c) => ({ label: c, sub: '案件', href: thingHash('case', c) })),
        ...g.edges.filter((x) => x.eventId === id).map((x) => ({ label: x.person, sub: x.role || '在場', href: thingHash('person', x.person) })),
        ...g.objectEdges.filter((x) => x.eventId === id).map((x) => ({ label: x.object, sub: '物件', href: thingHash('object', x.object) })),
      ]), moves: dimsOf('event', id, s), full: null,
    }
  }
  if (kind === 'insight') {
    const x = s.insights.find((i) => i.id === id)
    if (!x) return null
    const line = x.thread ? s.insights.filter((i) => i.thread === x.thread && i.cluster === x.cluster) : [x]
    return {
      title: x.text, from: `${day(okDate(x.date))}・心得`, date: okDate(x.date), say: line.length > 1 ? `「${x.thread}」這條線上的一則，前後共 ${line.length} 則。` : '',
      steps: [...line].sort((a, b) => later(a.date, b.date)).slice(0, STEPS).map((i) => ({ date: okDate(i.date), title: i.text, sub: `${day(okDate(i.date))}・${RELATION_LABEL[i.relation]}`, href: i.id === id ? null : thingHash('insight', i.id), here: i.id === id, ...(i.id === id ? { ...dayOf(i.date), time: i.time } : {}) })),
      kin: uniq([
        ...x.links.ideas.map((l) => ({ label: l.title, sub: '想法', href: thingHash('idea', l.id) })),
        ...x.links.topics.map((l) => ({ label: l.name, sub: '知識', href: thingHash('topic', l.id) })),
        ...x.links.people.map((l) => ({ label: l.name, sub: '人', href: thingHash('person', l.dossier ?? l.name) })),
      ]), moves: [...rootsOf('insight', id, s), ...dimsOf('insight', id, s)], full: { label: '看它在星空的哪裡', hash: `#insight/${encodeURIComponent(id)}` },
    }
  }
  if (kind === 'idea') {
    const x = s.ideas.find((i) => i.id === id)
    if (!x) return null
    const k = dimAt(x.dimension)
    const born: Step = { date: okDate(x.bornAt), title: '第一次想到', sub: day(okDate(x.bornAt)), href: null, here: false, ...dayOf(x.bornAt) }
    return {
      title: x.title, from: `${day(okDate(x.bornAt))}・想法`, date: okDate(x.bornAt), say: x.why ?? '',
      steps: [...[...x.history].sort((a, b) => later(a.at, b.at)).map((h) => ({ date: okDate(h.at), title: `變成「${(STATUS_LABEL as Record<string, string>)[h.status] ?? h.status}」`, sub: day(okDate(h.at)), href: null, here: false, ...dayOf(h.at) })), born].slice(0, STEPS),
      kin: uniq(s.insights.filter((i) => i.links.ideas.some((l) => l.id === id)).slice(0, 6).map((i) => ({ label: shortTitle(i.text, 24), sub: `${day(okDate(i.date))}・心得`, href: thingHash('insight', i.id) }))),
      moves: [...rootsOf('idea', id, s), ...(k >= 0 ? [lifeOf(k, '這個想法屬於這個面向')] : [])], full: { label: '看它在天上的樣子', hash: `#ideas/${encodeURIComponent(id)}` },
    }
  }
  if (kind === 'diary' && okDate(id) === id) {
    const own = s.notes.filter((n) => n.date === id)
    const dims = [...new Set(own.flatMap((n) => (n.dim === null ? [] : [n.dim])))]
    return {
      title: day(id), from: '日記', date: id, say: own.length > 0 ? `那天記下了 ${own.length} 件事。` : '那天沒有整理出來的事。',
      steps: own.slice(0, STEPS).map((n) => ({ date: id, title: n.title, sub: n.meta.split('・')[1] ?? '', href: noteHref(n), here: false, dim: n.dim, read: { kind: 'diary' as const, id }, folk: n.kin.map((x) => ({ label: x.label, href: x.href })) })),
      kin: uniq(own.flatMap((n) => n.kin.map((x) => ({ label: x.label, href: x.href })))).slice(0, 8), moves: dims.map((k) => lifeOf(k, '那天有屬於這個面向的事')),
      full: { label: '從這一天沿著日子走', hash: `#graph/timeline/day/${id}` },
    }
  }
  if (kind === 'note') {
    const n = s.notes.find((x) => x.id === id)
    if (!n) return null
    const code = /^ev:([^:]+):/.exec(n.id)?.[1]
    const goal = code ? s.goals.find((x) => x.code === code) : null
    const near = s.notes.filter((x) => Math.abs(x.i - n.i) <= 3).sort((a, b) => b.i - a.i).slice(0, STEPS)
    return {
      title: n.title, from: n.meta, date: n.date, say: n.body === n.title ? '' : n.body,
      steps: (near.includes(n) ? near : [n, ...near]).map((x) => ({ date: x.date, title: x.title, sub: x.meta, href: x === n ? null : noteHref(x), here: x === n, dim: x.dim, read: { kind: 'diary' as const, id: x.date }, folk: x.kin.map((l) => ({ label: l.label, href: l.href })) })),
      kin: n.kin.map((x) => ({ label: x.label, href: x.href })),
      moves: [...(goal ? [{ label: goal.title, sub: '這個方向的依據', href: `#goal/${goal.code}` }] : []), ...(n.dim === null ? [] : [lifeOf(n.dim, '屬於這個面向')])],
      full: { label: '從這一天沿著日子走', hash: `#graph/timeline/day/${n.date}` },
    }
  }
  if (kind === 'trip') {
    const t = s.trips?.find((x) => x.id === id)
    if (!t) return null
    const at = (ids: readonly string[]): Link[] => ids.flatMap((p) => { const x = s.places?.find((y) => y.id === p); return x ? [{ label: x.name, sub: x.area ?? '地點', href: thingHash('place', x.id) }] : [] })
    const steps = t.days.flatMap((d) => (d.entries.length > 0 ? d.entries.map((e) => ({ title: e.text, sub: [day(okDate(d.date)), e.time, d.title].filter(Boolean).join('・'), photos: e.photos })) : d.title ? [{ title: d.title, sub: day(okDate(d.date)) }] : []).map((x) => ({ ...x, date: okDate(d.date), href: null, here: false, folk: at(d.placeIds), read: { kind: 'diary' as const, id: d.date } })))
    // 時間之河從最近往回走
    steps.reverse()
    return { title: t.name, from: `${day(okDate(t.start))}・遊記${t.area ? `・${t.area}` : ''}`, date: okDate(t.start), say: t.summary ?? '', steps: steps.slice(0, STEPS), kin: at(t.placeIds), moves: [], full: { label: '看它在哪裡', hash: mapHash(t.name) } }
  }
  if (kind === 'place') {
    const p = s.places?.find((x) => x.id === id)
    if (!p) return null
    const went = p.status !== 'want', days = [...new Set([...p.days.map((d) => okDate(typeof d === 'string' ? d : null)), went ? okDate(p.visitedAt ?? p.addedAt) : null])].filter((d): d is string => d !== null).sort().reverse()
    const trips = (s.trips ?? []).filter((t) => t.placeIds.includes(id)).map((t) => ({ label: t.name, sub: '遊記', href: thingHash('trip', t.id) }))
    const gone: Step[] = days.map((d) => ({ date: d, title: went ? `去了${p.name}` : `寫到${p.name}`, sub: day(d), href: null, here: false, read: { kind: 'diary' as const, id: d } }))
    if (gone[0] && p.photos.length > 0) gone[0].photos = p.photos
    return {
      title: p.name, from: [p.area, p.cuisine, went ? '去過' : '還沒去'].filter(Boolean).join('・'), date: days[0] ?? null, say: [p.why, p.mustTry.length > 0 ? `必點：${p.mustTry.join('、')}。` : ''].filter(Boolean).join(' '),
      steps: [...gone, ...(p.addedAt && !days.includes(okDate(p.addedAt) ?? '') ? [{ date: okDate(p.addedAt), title: '第一次記下它', sub: day(okDate(p.addedAt)), href: null, here: false, ...dayOf(p.addedAt) }] : [])],
      kin: trips, moves: [], full: { label: '看它在哪裡', hash: mapHash(p.name) },
    }
  }
  return null
}

/** 一則筆記的事情頁：本來就有身分的（心得、事件、遊記）用自己的，其他用筆記本身 */
export function noteHref(n: Note): string {
  const kind = ({ in: 'insight', ge: 'event', tr: 'trip' } as Record<string, string>)[n.id.slice(0, 2)]
  return kind ? thingHash(kind, n.id.slice(3)) : thingHash('note', n.id)
}

/** 只有預覽的種類（知識、遊記、地點、概念…）能去的完整頁 */
export function fullOf(kind: SearchKind, id: string): Thing['full'] {
  const e = encodeURIComponent(id)
  switch (kind) {
    case 'topic': return { label: '打開這頁知識', hash: `#knowledge/${e}` }
    case 'trip': case 'place': return { label: '看海上的地圖', hash: mapHash() }
    case 'insight': return { label: '看它在星空的哪裡', hash: `#insight/${e}` }
    case 'idea': return { label: '看它在天上的樣子', hash: `#ideas/${e}` }
    default: return null
  }
}

/** 本地組出來的＋預覽補上的。兩邊都沒有回 null */
export function mergeThing(local: Thing | null, p: SearchPreview | null, kindName: string): Thing | null {
  if (!p) return local
  const kin = p.related.map((r) => ({ label: r.title, sub: kindLabel(r.kind), href: thingHash(r.kind, r.id) }))
  if (!local) return { title: p.title, from: [kindName, p.source].filter(Boolean).join('・'), say: p.one, date: null, steps: p.points.map((x) => ({ date: null, title: x, sub: '', href: null, here: false })), kin, moves: [], full: fullOf(p.kind, p.id) }
  return { ...local, say: local.say || (p.one === local.title ? '' : p.one), kin: uniq([...local.kin, ...kin]) }
}

/** 那天的分數一句話；沒紀錄就照實說。不在 90 天內回空字串 */
export function thatDay(date: string | null, terrain: Terrain, todayIso: string): string {
  const i = dayIndex(date, todayIso)
  if (i === null || i < 0 || i > TODAY) return ''
  const v = terrain.total[i]
  return v === null ? '那天沒有幸福指數的紀錄。' : `那天的幸福指數是 ${Math.round(v)}。`
}
