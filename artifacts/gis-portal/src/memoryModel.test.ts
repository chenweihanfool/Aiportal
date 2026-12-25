import { describe, expect, it } from 'vitest'
import type { HermesGraphData } from './hermesGraphApi'
import type { Goal } from './goalsModel'
import { TODAY, type Note, type Terrain, type ThingDims } from './horizonModel'
import type { Insight } from './insightModel'
import { buildMemory, buildThing, memKindOf, mergeThing, noteHref, pickMemory, thatDay, type ThingSources, ideaDoor } from './memoryModel'
import { parseStage } from './timeRulerModel'

const T = '2026-12-22'
const ev = (id: string, date: string, title: string, o = {}) => ({ id, date, title, case: null, domain: 'work', ...o })
const graph = {
  graph: {
    events: [ev('e1', '2026-12-01', '開頭'), ev('e2', '2026-12-10', '中間'), ev('e3', '2026-12-20', '收尾'), ev('s1', '2026-12-21', '備份', { case: '系統案', domain: 'system' })],
    cases: [{ name: '甲案', eventCount: 3, taskState: '進行中' }, { name: '系統案', eventCount: 1, taskState: null }],
    people: [{ name: '阿明', eventCount: 2 }, { name: '沒出現過', eventCount: 0 }],
    objects: [], edges: [{ person: '阿明', eventId: 'e1', role: '' }, { person: '阿明', eventId: 'e3', role: '' }],
    caseEdges: ['e1', 'e2', 'e3'].map((eventId) => ({ case: '甲案', eventId })), objectEdges: [], personRelations: [], hubAssessments: [], hubNarratives: [],
  },
} as unknown as HermesGraphData
const insight = (id: string, date: string, text: string, o = {}): Insight => ({ id, date, text, thread: '', cluster: '', relation: 'new', links: { ideas: [], topics: [], people: [] }, ...o }) as unknown as Insight
const note = (o: Partial<Note>): Note => ({ id: 'wo:1', i: TODAY, date: T, title: '跑步', body: '跑步', meta: '今天・運動', dim: null, href: '#x', kin: [], ...o }) as Note
const goal = { code: 'G-01', title: '活得自由', links: [{ id: 1, kind: 'insight', ref: 'i1' }] } as unknown as Goal
const src = (o: Partial<ThingSources> = {}): ThingSources => ({ todayIso: T, graph, insights: [], ideas: [], notes: [], goals: [], faces: [], principles: [], ...o })
const mem = (o = {}) => buildMemory({ todayIso: T, graph, insights: [], topics: [], trips: [], places: [], reports: [], notes: [], ...o })

describe('記得什麼', () => {
  it('系統案、沒出現過的人不列；日期取最後一次；新的在前', () => {
    const m = mem({ insights: [insight('i1', '2026-12-15', '心得一'), insight('i2', '亂寫', '心得二')] })
    expect(m.map((x) => [x.id, x.date])).toEqual([['case:甲案', '2026-12-20'], ['person:阿明', '2026-12-20'], ['insight:i1', '2026-12-15'], ['insight:i2', null]])
  })
  it('同一天的日記併成一則', () => {
    const m = mem({ graph: null, notes: [note({}), note({ id: 'wo:2', title: '讀書' }), note({ id: 'wo:3', title: '煮飯' }), note({ id: 'wo:4', date: '2026-12-21', title: '跑步' })] })
    expect(m).toHaveLength(2); expect(m[0]).toMatchObject({ id: `diary:${T}`, title: '跑步、讀書' }); expect(m[0]!.meta).toContain('3 件事')
  })
  it('拖回過去只列那天以前的，日期不明的不列；全部時各類都輪得到', () => {
    const many = Array.from({ length: 9 }, (_, i) => insight(`i${i}`, `2026-12-1${i}`, `心得${i}`))
    const m = mem({ insights: [...many, insight('ix', '', '沒日期')] })
    expect(pickMemory(m, 'insight', TODAY, T)).toHaveLength(10)
    expect(pickMemory(m, 'insight', TODAY - 9, T).map((x) => x.title)).toEqual(['心得3', '心得2', '心得1', '心得0'])
    expect(new Set(pickMemory(m, 'all', TODAY, T).slice(0, 4).map((x) => x.kind))).toEqual(new Set(['case', 'person', 'insight']))
  })
  it('搜尋種類對分類', () => { expect(memKindOf('event')).toBe('case'); expect(memKindOf('idea')).toBe('idea'); expect(memKindOf('repo')).toBeNull() })
})

describe('事情頁', () => {
  it('案件：經過由新到舊、連到人；沒有寫明的影響是空的', () => {
    const t = buildThing('case', '甲案', src())!
    expect(t.steps.map((s) => s.title)).toEqual(['收尾', '中間', '開頭'])
    expect(t.kin).toEqual([{ label: '阿明', sub: '一起做過 2 件事', href: '#thing/person/' + encodeURIComponent('阿明') }])
    expect(t.moves).toEqual([]); expect(t.full).toBeNull()
    expect(t.steps[0]!.folk!.map((k) => k.label)).toEqual(['阿明']); expect(t.steps[0]!.read).toEqual({ kind: 'event', id: 'e3' })
  })
  it('人：從他身上學到的心得跟事情排在同一條河；超過十二件也不截斷', () => {
    const learned = insight('i1', '2026-12-15', '想通一件事', { links: { ideas: [], topics: [], people: [{ id: 'p', name: '阿明', dossier: '阿明', sameSegment: true }] } })
    expect(buildThing('person', '阿明', src({ insights: [learned] }))!.steps.map((s) => s.title)).toEqual(['收尾', '想通一件事', '開頭'])
    const many = structuredClone(graph) as unknown as { graph: { events: unknown[]; caseEdges: unknown[] } }
    for (let i = 0; i < 30; i++) { many.graph.events.push(ev(`x${i}`, `2026-10-${String((i % 28) + 1).padStart(2, '0')}`, `第${i}件`)); many.graph.caseEdges.push({ case: '甲案', eventId: `x${i}` }) }
    expect(buildThing('case', '甲案', src({ graph: many as unknown as HermesGraphData }))!.steps).toHaveLength(33)
  })
  it('事件：標出自己、不連回自己', () => {
    const t = buildThing('event', 'e2', src())!
    expect(t.steps.filter((s) => s.here)).toEqual([expect.objectContaining({ title: '中間', href: null })])
    expect(t.kin.map((k) => k.label)).toEqual(['甲案'])
  })
  it('心得：是哪個目標的根據', () => {
    expect(buildThing('insight', 'i1', src({ insights: [insight('i1', '2026-12-15', '心得一')], goals: [goal] }))!.moves).toEqual([{ label: '活得自由', sub: '這個方向的根據', href: '#goal/G-01' }])
  })
  it('知識庫標過面向的事件、心得列出面向與理由；案件統計自己的事', () => {
    const things: ThingDims = new Map([['event:e1', { dims: [2], why: '' }], ['event:e2', { dims: [2, 1], why: '趕了三天' }], ['event:e3', { dims: [1], why: '' }], ['event:s1', { dims: [0], why: '' }], ['insight:i1', { dims: [3], why: '想通一件事' }]])
    expect(buildThing('event', 'e2', src({ things }))!.moves.map((m) => [m.label, m.sub])).toEqual([['從容', '趕了三天'], ['身體', '也跟這個面向有關']])
    expect(buildThing('event', 'e1', src({ things }))!.moves[0]!.sub).toBe('屬於這個面向')
    expect(buildThing('insight', 'i1', src({ things, insights: [insight('i1', '2026-12-15', '心得一')], goals: [goal] }))!.moves.map((m) => m.label)).toEqual(['活得自由', '心智'])
    expect(buildThing('case', '甲案', src({ things }))!.moves.map((m) => [m.label, m.sub])).toEqual([['身體', '其中 2 件事'], ['從容', '其中 2 件事']])
    expect(buildThing('person', '阿明', src({ things }))!.moves.map((m) => [m.label, m.sub])).toEqual([['身體', '其中 1 件事'], ['從容', '其中 1 件事']])
  })
  it('目標出處的筆記連回目標；找不到回 null', () => {
    expect(buildThing('note', 'ev:G-01:evabc', src({ goals: [goal], notes: [note({ id: 'ev:G-01:evabc' })] }))!.moves[0]).toMatchObject({ href: '#goal/G-01' })
    for (const [k, id] of [['note', 'x'], ['case', '沒有'], ['event', 'x'], ['insight', 'x'], ['diary', '亂寫'], ['topic', 't']] as const) expect(buildThing(k, id, src()), k).toBeNull()
    expect(buildThing('case', '甲案', src({ graph: null }))).toBeNull()
  })
  it('筆記的網址解析得回同一個 id', () => {
    for (const id of ['wo:甲/乙', 'ev:G-01:evabc', 'in:i1', 'ge:e1']) {
      const s = parseStage(noteHref(note({ id }))); expect(s?.page === 'thing' && s.id).toBe(/^(in|ge)/.test(id) ? id.slice(3) : id)
    }
  })
  it('預覽補上連結、不蓋掉本地；兩邊都沒有是 null', () => {
    const p = { kind: 'topic', id: 't', title: '知識', one: '一句', points: ['甲'], related: [{ kind: 'case', id: '甲案', title: '甲案' }], source: '', url: null } as never
    expect(mergeThing(null, null, '')).toBeNull()
    expect(mergeThing(null, p, '知識')).toMatchObject({ title: '知識', say: '一句', full: { hash: '#knowledge/t' } })
    const m = mergeThing(buildThing('case', '甲案', src()), p, '案件')!
    expect(m.title).toBe('甲案'); expect(m.kin.map((k) => k.label)).toEqual(['阿明', '甲案'])
  })
  it('那天的分數', () => {
    const terrain = { V: [], total: Array.from({ length: 90 }, (_, i) => (i === TODAY ? 71.6 : null)) } as unknown as Terrain
    expect(thatDay(T, terrain, T)).toContain('72'); expect(thatDay('2026-12-21', terrain, T)).toContain('沒有'); expect(thatDay('2020-01-01', terrain, T)).toBe(''); expect(thatDay(null, terrain, T)).toBe('')
  })
})

describe('河上的每一步都點得開', () => {
  it('想法沒有自己原文的那幾步，讀當天的日記', () => {
    const idea = { id: 'IDEA-0001', title: '虛構想法', category: '', dimension: null, why: '', bornAt: '2026-12-01T08:00:00+08:00', history: [{ status: 'doing', at: '2026-12-03T08:00:00+08:00' }] } as unknown as ThingSources['ideas'][number]
    expect(buildThing('idea', 'IDEA-0001', src({ ideas: [idea] }))!.steps.map((s) => s.read)).toEqual([{ kind: 'diary', id: '2026-12-03' }, { kind: 'diary', id: '2026-12-01' }])
  })
  it('正在看的心得讀當天日記；沒有日期就不給', () => {
    expect(buildThing('insight', 'i1', src({ insights: [insight('i1', '2026-12-15', '心得')] }))!.steps[0]!.read).toEqual({ kind: 'diary', id: '2026-12-15' })
    expect(buildThing('insight', 'i1', src({ insights: [insight('i1', '亂寫', '心得')] }))!.steps[0]!.read).toBeUndefined()
  })
})

it('首頁通往想法庫的那句話：幾個、最新是哪個；沒有就請人去看', () => {
  expect(ideaDoor([{ title: '舊的', bornAt: '2026-11-01' }, { title: '新的點子', bornAt: '2026-12-20' }])).toBe('2 個想法，最新：新的點子')
  expect(ideaDoor([])).toBe('看天上的燈')
})
