import { describe, expect, it } from 'vitest'
import type { HermesGraphData } from './hermesGraphApi'
import { abstractionCell, orphanCell, orphanEvents, relationsCell, staleActiveCases, staleCaseCell } from './warRoomCellsModel'

type Graph = NonNullable<HermesGraphData['graph']>
type Metrics = NonNullable<HermesGraphData['metrics']>

const ev = (id: string, date: string, k: Partial<Graph['events'][number]> = {}) => ({ id, date, title: `事件 ${id}`, status: null, tags: [], case: null, ...k })
function graph(p: Partial<Graph> = {}): Graph {
  return { people: [], events: [], cases: [], objects: [], edges: [], caseEdges: [], objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [], ...p }
}
const metrics = (p: Partial<Metrics> = {}): Metrics => ({
  peopleCount: 0, eventsCount: 0, casesCount: 0, objectsCount: 0, avgParticipantsPerEvent: 0, orphanEventRatioPct: 0, trueOrphanEventRatioPct: 0,
  newEventsThisWeek: 0, newPeopleThisWeek: 0, mostActivePerson: null, activeCasesCount: 0, personRelationsCount: 0, ...p,
})
// 2026-12-14 12:00 台北
const NOW = Date.parse('2026-12-14T04:00:00Z')

describe('abstractionCell', () => {
  it('加總已晉升概念與方法，候選另計', () => {
    expect(abstractionCell(metrics({ conceptsCount: 12, methodsCount: 5, candidateConceptsCount: 20, candidateMethodsCount: 10 })))
      .toEqual({ label: '概念・方法', value: '17', sub: '概念 12・方法 5・候選 30', tone: null })
  })
  it('舊版接口沒有欄位 → —', () => {
    expect(abstractionCell(metrics()).value).toBe('—')
    expect(abstractionCell(null).tone).toBe('dim')
  })
})

describe('orphanEvents', () => {
  it('沒人物、沒案件的才算，新的在前', () => {
    const g = graph({
      events: [ev('a', '2026-12-01'), ev('b', '2026-12-10'), ev('c', '2026-12-05', { case: '案X' }), ev('d', '2026-12-09'), ev('e', '')],
      edges: [{ person: '阿明', eventId: 'd', role: 'x' }],
      caseEdges: [{ eventId: 'c', case: '案X' }],
    })
    expect(orphanEvents(g).map(o => o.id)).toEqual(['b', 'a', 'e'])
  })
  it('只有 caseEdges（case 欄位空）也算已認領', () => {
    const g = graph({ events: [ev('a', '2026-12-01')], caseEdges: [{ eventId: 'a', case: '案Y' }] })
    expect(orphanEvents(g)).toEqual([])
  })
  it('沒有圖 → 空', () => { expect(orphanEvents(undefined)).toEqual([]) })
  it('orphanCell：0 件顯示已全部認領、沒有事件顯示 —', () => {
    expect(orphanCell([], 10).sub).toBe('每件都有人或案件')
    expect(orphanCell([], 0).value).toBe('—')
    expect(orphanCell([{ id: 'a', date: '', title: 't' }], 3).value).toBe('1')
  })
})

describe('relationsCell', () => {
  it('條數用 metrics、人數從關係兩端去重', () => {
    const g = graph({ personRelations: [{ from: '甲', to: '乙', description: '' }, { from: '乙', to: '丙', description: '' }] })
    expect(relationsCell(metrics({ personRelationsCount: 2 }), g)).toEqual({ label: '人際關係', value: '2', sub: '牽涉 3 人', tone: null })
  })
  it('沒有資料 → —', () => { expect(relationsCell(null, null).value).toBe('—') })
})

describe('staleActiveCases', () => {
  const g = graph({
    cases: [
      { name: '冷案', eventCount: 2, status: null },
      { name: '熱案', eventCount: 1, status: 'active' },
      { name: '結案', eventCount: 1, status: null, taskState: '已結案' },
      { name: '封存', eventCount: 1, status: 'archived' },
      { name: '無日期', eventCount: 1, status: null },
    ],
    events: [
      ev('1', '2026-10-01', { case: '冷案' }), ev('2', '2026-11-01'), ev('3', '2026-12-13', { case: '熱案' }),
      ev('4', '2026-01-01', { case: '結案' }), ev('5', '2026-01-01', { case: '封存' }), ev('6', '', { case: '無日期' }),
    ],
    caseEdges: [{ eventId: '2', case: '冷案' }],
  })
  it('只看進行中、取最後有日期事件、最久沒動在前', () => {
    expect(staleActiveCases(g, NOW)).toEqual([
      { name: '冷案', lastDate: '2026-11-01', days: 43 },
      { name: '熱案', lastDate: '2026-12-13', days: 1 },
    ])
  })
  it('台北跨日：UTC 16:30 已是隔天', () => {
    const late = Date.parse('2026-12-14T16:30:00Z') // 台北 12-15 00:30
    expect(staleActiveCases(g, late)[1]!.days).toBe(2)
  })
  it('staleCaseCell：≥30 天標警示並計件數', () => {
    const list = [{ name: '甲', lastDate: '2026-09-01', days: 104 }, { name: '乙', lastDate: '2026-10-01', days: 74 }, { name: '丙', lastDate: '2026-12-10', days: 4 }]
    expect(staleCaseCell(list, true)).toEqual({ label: '最冷的進行中案件', value: '104 天', sub: '甲・≥30 天沒動 2 件', tone: 'warn' })
    expect(staleCaseCell([list[2]!], true)).toEqual({ label: '最冷的進行中案件', value: '4 天', sub: '丙', tone: null })
    expect(staleCaseCell([], true).sub).toBe('沒有進行中的案件')
    expect(staleCaseCell([], false).value).toBe('—')
  })
})
