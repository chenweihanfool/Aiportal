import { describe, it, expect } from 'vitest'
import { buildIndex } from './graphInsights'
import type { HermesGraphData, HermesGraphEventNode } from './hermesGraphApi'
import type { Topic } from './knowledgeViewModel'
import {
  addDays, buildDesk, caseDomain, caseHero, caseNowSentence, clipText, dossierHero, isClosed, isColdCandidate,
  searchDesk, topicsForCase, topicsForPerson, weeklyCounts, type StatusOverrides,
} from './dossierDeskModel'

type Graph = NonNullable<HermesGraphData['graph']>
const TODAY = '2026-12-20'
const none: StatusOverrides = new Map()

interface CaseSpec { name: string; status?: string | null; taskState?: '進行中' | '已結案'; dates: string[]; domains?: Array<'work' | 'life' | 'system' | null | undefined>; people?: string[] }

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

const topic = (id: string, name: string, caseHits: Record<string, number>, updated: string | null = null): Topic => ({
  id, name, kind: 'method', why: '', firstSeen: '2026-01-01', lastSeen: null, updated, revision: 1, docs: 1, newDocs: 0, monthsSpan: 1,
  firstMonth: null, lastMonth: null, body: null, growth: [], related: [], branch: null, path: [], monthCounts: [], diagram: null,
  sources: Object.entries(caseHits).flatMap(([c, n]) => Array.from({ length: n }, (_, i) => ({ id: `${id}-${c}-${i}`, title: 't', month: null, case: c }))),
} as Topic)

describe('日期與截斷', () => {
  it('addDays 跨月跨年', () => {
    expect(addDays('2026-12-20', -14)).toBe('2026-12-06')
    expect(addDays('2026-01-02', -3)).toBe('2025-12-30')
  })
  it('clipText', () => {
    expect(clipText('abc', 5)).toBe('abc')
    expect(clipText('abcdef', 4)).toBe('abc…')
  })
})

describe('weeklyCounts', () => {
  it('第 0/6 天落在最後一格，第 7 天落在前一格，未來與日期不明略過', () => {
    const d = (n: number) => addDays(TODAY, -n)
    const w = weeklyCounts([d(0), d(6), d(7), d(13), d(14), d(-1), '', 'null'], TODAY, 3)
    expect(w).toEqual([1, 2, 2])
  })
  it('超出範圍的舊事件不計', () => {
    expect(weeklyCounts([addDays(TODAY, -21)], TODAY, 3)).toEqual([0, 0, 0])
    expect(weeklyCounts([addDays(TODAY, -20)], TODAY, 3)).toEqual([1, 0, 0])
  })
})

describe('caseDomain', () => {
  it('多數決', () => {
    const idx = buildIndex(graphOf([{ name: 'A', dates: ['2026-12-01', '2026-12-02', '2026-12-03'], domains: ['work', 'life', 'life'] }]))
    expect(caseDomain(idx, 'A')).toBe('life')
  })
  it('平手 work > life > system', () => {
    const idx = buildIndex(graphOf([
      { name: 'A', dates: ['2026-12-01', '2026-12-02'], domains: ['life', 'work'] },
      { name: 'B', dates: ['2026-12-01', '2026-12-02'], domains: ['system', 'life'] },
    ]))
    expect(caseDomain(idx, 'A')).toBe('work')
    expect(caseDomain(idx, 'B')).toBe('life')
  })
  it('沒有 domain 或全為 null＝null', () => {
    const idx = buildIndex(graphOf([{ name: 'A', dates: ['2026-12-01'] }, { name: 'B', dates: ['2026-12-01'], domains: [null] }]))
    expect(caseDomain(idx, 'A')).toBeNull()
    expect(caseDomain(idx, 'B')).toBeNull()
  })
})

describe('caseNowSentence 三層優先序', () => {
  const base = [{ name: 'A', dates: ['2026-12-01', '2026-12-02'] }]
  it('L5 評價優先（去 wikilink）', () => {
    const idx = buildIndex(graphOf(base, {
      hubAssessments: [{ hub: 'A', kind: 'case', date: '2026-12-10', text: '現在卡在[[發文]]。下一步排程。' }],
      hubNarratives: [{ hub: 'A', kind: 'case', date: '2026-12-11', type: 'weave', text: '敘事一句。後面。' }],
    }))
    expect(caseNowSentence(idx, 'A')).toBe('現在卡在發文。下一步排程。')
  })
  it('沒評價退敘事最新一則第一句', () => {
    const idx = buildIndex(graphOf(base, {
      hubNarratives: [
        { hub: 'A', kind: 'case', date: '2026-12-01', type: 'weave', text: '舊的一句。' },
        { hub: 'A', kind: 'case', date: '2026-12-11', type: 'weave', text: '新的第一句，含[[X]]。第二句。' },
      ],
    }))
    expect(caseNowSentence(idx, 'A')).toBe('新的第一句，含X。')
  })
  it('都沒有退「共 N 件事件」', () => {
    expect(caseNowSentence(buildIndex(graphOf(base)), 'A')).toBe('共 2 件事件')
  })
})

describe('isClosed／isColdCandidate', () => {
  const idx = buildIndex(graphOf([
    { name: 'act', dates: ['2026-01-01'] },
    { name: 'nul', dates: ['2026-01-01'], status: null },
    { name: 'woven', dates: ['2026-01-01'], status: 'woven' },
    { name: 'clo', dates: ['2026-01-01'], status: 'closed' },
    { name: 'task', dates: ['2026-01-01'], taskState: '已結案' },
  ]))
  it('已結案判斷', () => {
    expect(isClosed(idx, 'clo', none)).toBe(true)
    expect(isClosed(idx, 'task', none)).toBe(true)
    expect(isClosed(idx, 'act', none)).toBe(false)
  })
  it('冷掉候選：active／缺值可，woven 與已結案不可', () => {
    expect(isColdCandidate(idx, 'act', none)).toBe(true)
    expect(isColdCandidate(idx, 'nul', none)).toBe(true)
    expect(isColdCandidate(idx, 'woven', none)).toBe(false)
    expect(isColdCandidate(idx, 'clo', none)).toBe(false)
    expect(isColdCandidate(idx, 'task', none)).toBe(false)
  })
  it('覆寫 closed／active 蓋過 graph', () => {
    const o: StatusOverrides = new Map([['act', 'closed'], ['clo', 'active'], ['woven', 'active']])
    expect(isClosed(idx, 'act', o)).toBe(true)
    expect(isColdCandidate(idx, 'act', o)).toBe(false)
    expect(isClosed(idx, 'clo', o)).toBe(false)
    expect(isColdCandidate(idx, 'clo', o)).toBe(true)
    expect(isColdCandidate(idx, 'woven', o)).toBe(true)
  })
})

describe('buildDesk', () => {
  const d = (n: number) => addDays(TODAY, -n)
  it('30 天門檻：第 30 天在、第 31 天不在', () => {
    const idx = buildIndex(graphOf([{ name: 'in30', dates: [d(30)] }, { name: 'out31', dates: [d(31)] }]))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(desk.moving.map(c => c.name)).toEqual(['in30'])
  })
  it('排序：最近日期新到舊，同日事件多者先', () => {
    const idx = buildIndex(graphOf([
      { name: 'old', dates: [d(5)] },
      { name: 'newer', dates: [d(1)] },
      { name: 'tieMany', dates: [d(3), d(3), d(10)] },
      { name: 'tieOne', dates: [d(3)] },
    ]))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(desk.moving.map(c => c.name)).toEqual(['newer', 'tieMany', 'tieOne', 'old'])
  })
  it('主區最多 12 張，system 分流且不佔名額', () => {
    const specs: CaseSpec[] = Array.from({ length: 15 }, (_, i) => ({ name: `c${String(i).padStart(2, '0')}`, dates: [d(i % 10)] }))
    specs.push({ name: 'sys1', dates: [d(0)], domains: ['system'] }, { name: 'sys2', dates: [d(1)], domains: ['system'] })
    const desk = buildDesk(buildIndex(graphOf(specs)), [], { today: TODAY, lastVisit: null, overrides: none })
    expect(desk.moving).toHaveLength(12)
    expect(desk.system.map(c => c.name)).toEqual(['sys1', 'sys2'])
    expect(desk.moving.every(c => c.domain !== 'system')).toBe(true)
  })
  it('冷掉：第 60 天不算、第 61 天算；woven 不列；新到舊；最多 8 筆', () => {
    const idx = buildIndex(graphOf([
      { name: 'd60', dates: [d(60)] },
      { name: 'd61', dates: [d(61)] },
      { name: 'wov', dates: [d(200)], status: 'woven' },
      { name: 'nul', dates: [d(300)], status: null },
    ]))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(desk.cold.map(c => c.name)).toEqual(['d61', 'nul'])
    expect(desk.cold[0]).toEqual({ name: 'd61', lastDate: d(61), total: 1 })
    expect(desk.since.coldCount).toBe(2)
    const many = buildIndex(graphOf(Array.from({ length: 11 }, (_, i) => ({ name: `k${i}`, dates: [d(100 + i)] }))))
    const dm = buildDesk(many, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(dm.cold).toHaveLength(8)
    expect(dm.coldAll).toBe(11)
  })
  it('覆寫 closed 的案件不進 moving／cold；覆寫 active 的 woven 可進冷掉', () => {
    const idx = buildIndex(graphOf([
      { name: 'x', dates: [d(2)] }, { name: 'y', dates: [d(90)] }, { name: 'w', dates: [d(90)], status: 'woven' },
    ]))
    const o: StatusOverrides = new Map([['x', 'closed'], ['y', 'closed'], ['w', 'active']])
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: d(20), overrides: o })
    expect(desk.moving).toEqual([])
    expect(desk.cold.map(c => c.name)).toEqual(['w'])
  })
  it('按過「還在跑」：冷掉改從保留日起算 60 天', () => {
    const idx = buildIndex(graphOf([{ name: 'kept', dates: [d(120)] }, { name: 'old', dates: [d(120)] }, { name: 'longago', dates: [d(200)] }]))
    const o: StatusOverrides = new Map([['kept', 'active'], ['longago', 'active']])
    const keptAt = new Map([['kept', d(10)], ['longago', d(61)]])
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: o, keptAt })
    expect(desk.cold.map(c => c.name)).toEqual(['old', 'longago'])
  })
  it('reopened：已結案但 baseline 之後又有事件，不進 moving', () => {
    const idx = buildIndex(graphOf([
      { name: 'again', dates: [d(40), d(2)], status: 'closed' },
      { name: 'quiet', dates: [d(40)], status: 'closed' },
    ]))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: d(7), overrides: none })
    expect(desk.reopened.map(c => c.name)).toEqual(['again'])
    expect(desk.moving).toEqual([])
    expect(desk.reopened[0].newCount).toBe(1)
  })
  it('自上次來：baseline 之後（不含當天）的事件；首次以今天 −14 天計', () => {
    const idx = buildIndex(graphOf([
      { name: 'a', dates: [d(7), d(6), d(1)] },
      { name: 'b', dates: [d(7)] },
      { name: 'c', dates: [d(3)] },
    ]))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: d(7), overrides: none })
    expect(desk.since).toMatchObject({ firstVisit: false, baseline: d(7), activeCases: 2, newEvents: 3 })
    expect(desk.moving.find(c => c.name === 'a')?.newCount).toBe(2)
    const first = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(first.since).toMatchObject({ firstVisit: true, baseline: d(14), activeCases: 3, newEvents: 5 })
  })
  it('日期不明的事件不計入節奏與最近日期', () => {
    const idx = buildIndex(graphOf([{ name: 'u', dates: ['', d(1)] }, { name: 'onlyUndated', dates: [''] }]))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(desk.moving.map(c => c.name)).toEqual(['u'])
    expect(desk.moving[0].total).toBe(2)
    expect(desk.moving[0].daysAgo).toBe(1)
  })
  it('卡片內容：現況截 90 字、10 週節奏、知識連結 ≤2', () => {
    const long = '字'.repeat(120)
    const idx = buildIndex(graphOf([{ name: 'K', dates: [d(0), d(8)] }], {
      hubAssessments: [{ hub: 'K', kind: 'case', date: d(1), text: long }],
    }))
    const topics = [topic('t1', '題一', { K: 3 }), topic('t2', '題二', { K: 2 }), topic('t3', '題三', { K: 1 })]
    const c = buildDesk(idx, topics, { today: TODAY, lastVisit: null, overrides: none }).moving[0]
    expect(c.now).toHaveLength(90)
    expect(c.now.endsWith('…')).toBe(true)
    expect(c.weeks).toHaveLength(10)
    expect(c.weeks.slice(-2)).toEqual([1, 1])
    expect(c.topics).toEqual([{ id: 't1', name: '題一' }, { id: 't2', name: '題二' }])
  })
  it('fallback：moving 與 system 都空時給最近 5 個有事件的案件（不管狀態）', () => {
    const idx = buildIndex(graphOf(Array.from({ length: 7 }, (_, i) => ({ name: `f${i}`, dates: [d(100 + i)], status: i === 0 ? 'closed' : 'active' }))))
    const desk = buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none })
    expect(desk.moving).toEqual([])
    expect(desk.fallback.map(c => c.name)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4'])
  })
  it('有在動的案件時 fallback 為空；全空圖譜回空陣列', () => {
    const idx = buildIndex(graphOf([{ name: 'a', dates: [d(1)] }]))
    expect(buildDesk(idx, [], { today: TODAY, lastVisit: null, overrides: none }).fallback).toEqual([])
    const empty = buildDesk(buildIndex(graphOf([])), [], { today: TODAY, lastVisit: null, overrides: none })
    expect(empty.fallback).toEqual([])
    expect(empty.moving).toEqual([])
  })
})

describe('topicsForCase／topicsForPerson', () => {
  it('命中數多到少，同數依 updated 新到舊再名稱，hits=0 不列，max 截斷', () => {
    const ts = [
      topic('a', 'B題', { X: 1 }, '2026-12-01'),
      topic('b', 'A題', { X: 1 }, '2026-12-01'),
      topic('c', 'C題', { X: 1 }, '2026-12-10'),
      topic('d', 'D題', { X: 3 }, null),
      topic('e', 'E題', { Y: 5 }),
    ]
    expect(topicsForCase(ts, 'X', 10).map(r => r.topic.id)).toEqual(['d', 'c', 'b', 'a'])
    expect(topicsForCase(ts, 'X', 2).map(r => [r.topic.id, r.hits])).toEqual([['d', 3], ['c', 1]])
    expect(topicsForCase(ts, 'Z', 5)).toEqual([])
  })
  it('人物：所屬案件的知識合併去重', () => {
    const idx = buildIndex(graphOf([
      { name: 'C1', dates: ['2026-12-01'], people: ['甲'] },
      { name: 'C2', dates: ['2026-12-02'], people: ['甲'] },
      { name: 'C3', dates: ['2026-12-03'], people: ['乙'] },
    ]))
    const ts = [topic('t1', '一', { C1: 1, C2: 1 }), topic('t2', '二', { C2: 1 }), topic('t3', '三', { C3: 5 })]
    expect(topicsForPerson(idx, ts, '甲', 5).map(r => [r.topic.id, r.hits])).toEqual([['t1', 2], ['t2', 1]])
  })
})

describe('searchDesk', () => {
  const idx = buildIndex(graphOf([
    { name: '116年重測', dates: ['2026-12-01'], people: ['王小明'] },
    { name: '重測說明會', dates: ['2026-12-01'], people: ['重測員'] },
    { name: 'KB Pipeline', dates: ['2026-12-01'] },
  ]))
  it('案件在前、人名在後、不分大小寫、去空白', () => {
    expect(searchDesk(idx, ' 重測 ')).toEqual([
      { kind: 'case', name: '116年重測' }, { kind: 'case', name: '重測說明會' }, { kind: 'person', name: '重測員' },
    ])
    expect(searchDesk(idx, 'kb pipe')).toEqual([{ kind: 'case', name: 'KB Pipeline' }])
  })
  it('空字串回 []，最多 20 筆', () => {
    expect(searchDesk(idx, '  ')).toEqual([])
    const big = buildIndex(graphOf(Array.from({ length: 30 }, (_, i) => ({ name: `案${i}`, dates: ['2026-12-01'] }))))
    expect(searchDesk(big, '案')).toHaveLength(20)
  })
})

describe('caseHero／dossierHero', () => {
  const d = (n: number) => addDays(TODAY, -n)
  const idx = buildIndex(graphOf([
    { name: 'H', dates: [d(20), d(10), d(5), d(3), d(1)], people: ['陳韋翰', '甲'] },
    { name: 'Z', dates: [d(2)], people: ['乙'] },
  ]))
  it('案件 hero', () => {
    const h = caseHero(idx, 'H', none, TODAY)
    expect(h.closed).toBe(false)
    expect(h.events).toBe(5)
    expect(h.people).toBe(2)
    expect(h.lastDate).toBe(d(1))
    expect(h.daysAgo).toBe(1)
    expect(h.recent.map(r => r.date)).toEqual([d(1), d(3), d(5), d(10)])
    expect(h.weeks).toHaveLength(12)
    expect(h.collaborators).toEqual(['甲'])
    expect(h.now).toBe('共 5 件事件')
  })
  it('覆寫為已結案', () => {
    expect(caseHero(idx, 'H', new Map([['H', 'closed']]), TODAY).closed).toBe(true)
  })
  it('人物 hero：現況用 p: 評價，不算已結案', () => {
    const withA = buildIndex(graphOf([{ name: 'H', dates: [d(1)], people: ['甲'] }], {
      hubAssessments: [{ hub: '甲', kind: 'person', date: d(1), text: '甲最近很忙。' }],
    }))
    const h = dossierHero(withA, 'person', '甲', none, TODAY)
    expect(h.now).toBe('甲最近很忙。')
    expect(h.closed).toBe(false)
    expect(h.events).toBe(1)
  })
})
