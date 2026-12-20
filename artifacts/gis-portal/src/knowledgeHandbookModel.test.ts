import { describe, it, expect } from 'vitest'
import { buildIndex } from './graphInsights'
import type { HermesGraphData, HermesGraphEventNode } from './hermesGraphApi'
import type { Topic } from './knowledgeViewModel'
import { addDays } from './dossierDeskModel'
import { badgeOf, casesUsing, coverTopic, handbookShelves, loadReadMap, markRead, pickGrowthCount, readKey, splitDecision, splitMyth } from './knowledgeHandbookModel'

type Graph = NonNullable<HermesGraphData['graph']>
const TODAY = '2026-12-20'

const none: StatusOverrides = new Map()

interface CaseSpec { name: string; dates: string[]; domains?: Array<"work" | "life" | "system" | null | undefined> }

function graphOf(specs: CaseSpec[], extra: Partial<Graph> = {}): Graph {
  const events: HermesGraphEventNode[] = []
  const caseEdges: Graph['caseEdges'] = []
  const edges: Graph['edges'] = []
  const peopleSet = new Set<string>()
  specs.forEach((c, ci) => {
    c.dates.forEach((d, i) => {
      const id = `e${ci}_${i}`
      const ev: HermesGraphEventNode = { id, date: d, title: `${c.name}事件${i}`, status: null, tags: [], case: c.name }
      const dm = c.domains?.[i]
      if (dm !== undefined) ev.domain = dm
      events.push(ev)
      caseEdges.push({ eventId: id, case: c.name })
      for (const p of c.people ?? []) { edges.push({ person: p, eventId: id, role: 'participant' }); peopleSet.add(p) }
    })
  })
  return {
    people: [...peopleSet].map(name => ({ name, eventCount: 1 })),
    events,
    cases: specs.map(c => ({ name: c.name, eventCount: c.dates.length, status: c.status === undefined ? 'active' : c.status, ...(c.taskState ? { taskState: c.taskState } : {}) })),
    objects: [], edges, caseEdges, objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [],
    ...extra,
  }
}


const T = (id: string, over: Partial<Topic> = {}, caseHits: Record<string, number> = {}): Topic => ({
  id, name: `題 ${id}`, kind: 'method', why: '', firstSeen: '2026-01-01', lastSeen: null, updated: null, revision: 1, docs: 1, newDocs: 0, monthsSpan: 1,
  firstMonth: null, lastMonth: null, body: null, growth: [], related: [], branch: null, path: [], monthCounts: [], diagram: null,
  sources: Object.entries(caseHits).flatMap(([c, n]) => Array.from({ length: n }, (_, i) => ({ id: `${id}-${c}-${i}`, title: 't', month: null, case: c }))),
  ...over,
} as Topic)

describe('coverTopic 成長數字（實機 growth 寫法）', () => {
  it('抓「新增 N 個來源」與「條目 +N」', () => {
    const t = T('g1', { updated: '2026-12-17', newDocs: 3, docs: 11, growth: [
      { date: '2026-12-10', text: '第 1 版：新增 2 個來源（甲）' },
      { date: '2026-12-17', text: '第 2 版：新增 11 個來源（槍兵、盾衛）；條目 +22 ／改 0 ／退 0' },
    ] })
    const c = coverTopic([t], '2026-12-20', new Map())!
    expect(c.growth).toMatchObject({ newSources: 11, claimsAdded: 22, sources: 11 })
  })
})

describe('pickGrowthCount', () => {
  it('多種寫法', () => {
    expect(pickGrowthCount('新增 4 個判斷點、4 個踩過的坑', '判斷點')).toBe(4)
    expect(pickGrowthCount('新增 4 個判斷點、3 個踩過的坑', '坑')).toBe(3)
    expect(pickGrowthCount('判斷點+4，坑+2', '判斷點')).toBe(4)
    expect(pickGrowthCount('判斷點+4，坑+2', '坑')).toBe(2)
    expect(pickGrowthCount('判斷點 5 坑 1', '坑')).toBe(1)
    expect(pickGrowthCount('判斷點：6', '判斷點')).toBe(6)
    expect(pickGrowthCount('新增 2 判斷點', '判斷點')).toBe(2)
  })
  it('抓不到回 undefined', () => {
    expect(pickGrowthCount('新增來源 3 份', '判斷點')).toBeUndefined()
    expect(pickGrowthCount('', '坑')).toBeUndefined()
  })
})

describe('coverTopic', () => {
  const none = new Map<string, string>()
  it('14 天含邊界；超過 14 天不算；newDocs=0 排除', () => {
    const edge = T('edge', { updated: addDays(TODAY, -14), newDocs: 2 })
    const old = T('old', { updated: addDays(TODAY, -15), newDocs: 9 })
    const zero = T('zero', { updated: TODAY, newDocs: 0 })
    expect(coverTopic([old, zero, edge], TODAY, none)?.topic.id).toBe('edge')
    expect(coverTopic([old, zero], TODAY, none)?.mode).not.toBe('grown')
  })
  it('updated 最新優先，同日 newDocs 多者先，再名稱', () => {
    const a = T('a', { updated: '2026-12-18', newDocs: 1 })
    const b = T('b', { updated: '2026-12-19', newDocs: 1 })
    const c = T('c', { updated: '2026-12-19', newDocs: 3 })
    expect(coverTopic([a, b, c], TODAY, none)?.topic.id).toBe('c')
    const c2 = T('c2', { updated: '2026-12-19', newDocs: 3, name: 'B' })
    const d = T('d', { updated: '2026-12-19', newDocs: 3, name: 'A' })
    expect(coverTopic([c2, d], TODAY, none)?.topic.id).toBe('d')
  })
  it('成長數字取最新一筆；取不到只給來源數', () => {
    const t = T('t', { updated: TODAY, newDocs: 1, docs: 9, growth: [{ date: '2026-12-01', text: '判斷點 1' }, { date: '2026-12-19', text: '新增 4 個判斷點、4 個踩過的坑' }] })
    expect(coverTopic([t], TODAY, none)?.growth).toEqual({ decisions: 4, pitfalls: 4, sources: 9 })
    const u = T('u', { updated: TODAY, newDocs: 1, docs: 5, growth: [{ date: '2026-12-19', text: '補了幾個來源' }] })
    expect(coverTopic([u], TODAY, none)?.growth).toEqual({ sources: 5 })
  })
  it('退路：docs>=10 中最久沒看的（沒讀過最舊，再依 docs 多）', () => {
    const a = T('a', { docs: 12 })
    const b = T('b', { docs: 15 })
    const c = T('c', { docs: 30 })
    const small = T('s', { docs: 9 })
    const r = coverTopic([a, b, c, small], TODAY, new Map([['c', '2026-12-01']]))
    expect(r?.mode).toBe('stale')
    expect(r?.topic.id).toBe('b')
    expect(coverTopic([a, b], TODAY, new Map([['a', '2026-11-01'], ['b', '2026-12-01']]))?.topic.id).toBe('a')
  })
  it('全空回 null', () => {
    expect(coverTopic([], TODAY, none)).toBeNull()
    expect(coverTopic([T('x', { docs: 3 })], TODAY, none)).toBeNull()
  })
})

describe('badgeOf／handbookShelves', () => {
  it('三態', () => {
    const t = T('t', { updated: '2026-12-10' })
    expect(badgeOf(t, new Map())).toBe('unread')
    expect(badgeOf(t, new Map([['t', '2026-12-05']]))).toBe('updated')
    expect(badgeOf(t, new Map([['t', '2026-12-10']]))).toBeNull()
    expect(badgeOf(T('n'), new Map([['n', '2026-12-10']]))).toBeNull()
  })
  it('分組依題數多到少、組內 updated 新到舊、熟度上限 1、沒有 path＝未分類', () => {
    const topics = [
      T('a', { path: ['甲', 'x'], updated: '2026-12-01', docs: 10 }),
      T('b', { path: ['乙', 'y'], updated: '2026-12-09', docs: 40 }),
      T('c', { path: ['乙', 'y'], updated: '2026-12-15', docs: 5 }),
      T('d', { path: [], updated: null }),
    ]
    const s = handbookShelves(topics, new Map([['c', '2026-12-15']]))
    expect(s.map((x) => x.name)).toEqual(['乙', '未分類', '甲'])
    expect(s[0].books.map((b) => b.topic.id)).toEqual(['c', 'b'])
    expect(s[0].books[0].maturity).toBeCloseTo(0.25)
    expect(s[0].books[1].maturity).toBe(1)
    expect(s[0].books[0].badge).toBeNull()
    expect(s[0].books[1].badge).toBe('unread')
  })
})

describe('casesUsing', () => {
  const idx = buildIndex(graphOf([
    { name: '案甲', dates: ['2026-12-19'] },
    { name: '案乙', dates: ['2026-12-10'] },
    { name: '系統案', dates: ['2026-12-19'], domains: ['system'] },
    { name: '舊案', dates: ['2026-01-01'] },
  ]))
  it('依案件順序攤平、去重、不含系統案與沒在動的案', () => {
    const topics = [T('t1', {}, { 案甲: 3, 案乙: 1 }), T('t2', {}, { 案甲: 1 }), T('t3', {}, { 案乙: 2 }), T('ts', {}, { 系統案: 5 }), T('to', {}, { 舊案: 5 })]
    const r = casesUsing(idx, topics, TODAY)
    expect(r.map((x) => [x.topic.id, x.caseName])).toEqual([['t1', '案甲'], ['t2', '案甲'], ['t3', '案乙']])
  })
  it('最多 6 筆、每案最多 3 題', () => {
    const topics = Array.from({ length: 10 }, (_, i) => T(`k${i}`, {}, { 案甲: 10 - i }))
    expect(casesUsing(idx, topics, TODAY)).toHaveLength(3)
    const many = [...topics, ...Array.from({ length: 10 }, (_, i) => T(`m${i}`, {}, { 案乙: 10 - i }))]
    expect(casesUsing(idx, many, TODAY)).toHaveLength(6)
  })
  it('對不到回空陣列', () => {
    expect(casesUsing(idx, [T('z')], TODAY)).toEqual([])
  })
})

describe('splitDecision', () => {
  it('→ 優先', () => {
    expect(splitDecision('如果手上是繳費公文 → 只取退費第一版')).toEqual({ q: '手上是繳費公文', then: '只取退費第一版' })
    expect(splitDecision('若 A -> 就 B')).toEqual({ q: 'A', then: 'B' })
  })
  it('沒有箭頭用冒號', () => {
    expect(splitDecision('退費方式還沒定：照申請書填三選一')).toEqual({ q: '退費方式還沒定', then: '照申請書填三選一' })
    expect(splitDecision('a: b')).toEqual({ q: 'a', then: 'b' })
  })
  it('箭頭先於冒號', () => {
    expect(splitDecision('比例：高 → 直接做')).toEqual({ q: '比例：高', then: '直接做' })
  })
  it('都沒有：q＝全文', () => {
    expect(splitDecision('  單獨一句  ')).toEqual({ q: '單獨一句', then: '' })
  })
})

describe('splitMyth', () => {
  it('→ 與其實', () => {
    expect(splitMyth('以為搜不到就自創欄位 → 其實 schema 在附件')).toEqual({ wrong: '搜不到就自創欄位', right: '其實 schema 在附件' })
    expect(splitMyth('以為搜不到就自創欄位；其實搜尋被截在 60 筆')).toEqual({ wrong: '搜不到就自創欄位', right: '搜尋被截在 60 筆' })
    expect(splitMyth('以為要印一份，其實要兩份')).toEqual({ wrong: '要印一份', right: '要兩份' })
  })
  it('拆不開', () => {
    expect(splitMyth('單獨一句')).toEqual({ wrong: '單獨一句', right: '' })
  })
})

describe('閱讀紀錄', () => {
  const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }
  it('key 與讀寫', () => {
    const s = mem()
    expect(readKey('abc')).toBe('kn.read.abc')
    markRead(s, 'abc', TODAY)
    expect(s.m.get('kn.read.abc')).toBe(TODAY)
    expect([...loadReadMap(s, ['abc', 'zzz'])]).toEqual([['abc', TODAY]])
  })
  it('store 為 null、壞值、丟例外都不炸', () => {
    expect(loadReadMap(null, ['a']).size).toBe(0)
    markRead(null, 'a', TODAY)
    const bad = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(loadReadMap(bad, ['a']).size).toBe(0)
    markRead(bad, 'a', TODAY)
    expect(loadReadMap({ getItem: () => 'garbage', setItem: () => {} }, ['a']).size).toBe(0)
  })
})
