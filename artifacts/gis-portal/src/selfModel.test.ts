import { describe, expect, it } from 'vitest'
import { parseCompanion } from './companion'
import type { HermesGraphData } from './hermesGraphApi'
import { parseRelationDays } from './dimscene/relation'
import { parseInsightLinks } from './insightModel'
import { isSelf, withoutSelf } from './selfModel'
import { orphanEvents } from './warRoomCellsModel'

const ev = (id: string) => ({ id, date: '2026-12-01', title: id, status: null, tags: [], case: null })
const data = {
  available: true, computedAt: null,
  metrics: { peopleCount: 3, personRelationsCount: 2, mostActivePerson: { name: '阿明', eventCount: 1 }, eventsCount: 3 },
  graph: {
    people: [{ name: '陳韋翰', eventCount: 2 }, { name: '阿明', eventCount: 1 }, { name: '小芳', eventCount: 0 }],
    events: [ev('只有我'), ev('一起'), ev('沒人')], cases: [], objects: [],
    edges: [{ person: '陳韋翰', eventId: '只有我', role: '' }, { person: '陳韋翰', eventId: '一起', role: '' }, { person: '阿明', eventId: '一起', role: '' }],
    caseEdges: [], objectEdges: [],
    personRelations: [{ from: '陳韋翰', to: '阿明', description: '' }, { from: '阿明', to: '小芳', description: '' }],
    hubNarratives: [{ hub: '陳韋翰', kind: 'person', date: '', type: 'weave', text: '' }, { hub: '我', kind: 'case', date: '', type: 'weave', text: '' }],
    hubAssessments: [{ hub: '陳韋翰', kind: 'person', date: '', text: '' }],
  },
} as unknown as HermesGraphData

describe('本人不當人物', () => {
  it('人物、邊、關係、敘事與數字都拿掉本人，事件一件不少', () => {
    const r = withoutSelf(data), g = r.graph!
    expect(g.people.map((p) => p.name)).toEqual(['阿明', '小芳'])
    expect(g.edges).toEqual([{ person: '阿明', eventId: '一起', role: '' }])
    expect(g.personRelations).toHaveLength(1)
    expect(g.hubNarratives.map((h) => h.kind)).toEqual(['case'])
    expect(g.hubAssessments).toEqual([])
    expect(g.events).toHaveLength(3)
    expect(r.metrics).toMatchObject({ peopleCount: 2, personRelationsCount: 1, eventsCount: 3 })
  })
  it('只有本人的事件不算待認領', () => {
    expect(orphanEvents(withoutSelf(data).graph).map((e) => e.id)).toEqual(['沒人'])
  })
  it('沒有圖譜時原樣放行，別人的名字不受影響', () => {
    const empty = { available: false, computedAt: null }
    expect(withoutSelf(empty)).toBe(empty)
    expect([isSelf('陳韋翰'), isSelf('使用者'), isSelf('陳韋'), isSelf('我們'), isSelf(null)]).toEqual([true, true, false, false, false])
  })
  it('壞列與缺欄位不會當掉，也不會變成 NaN', () => {
    const r = withoutSelf({ available: true, computedAt: null, metrics: { eventsCount: 1 }, graph: { people: [null, { name: '阿明', eventCount: 1 }], edges: [null] } } as unknown as HermesGraphData)
    expect(r.graph!.people.map((p) => p.name)).toEqual(['阿明'])
    expect(r.metrics!.peopleCount).toBeUndefined()
  })
  it('關係走馬燈不點本人的燈，同行名單也不列本人', () => {
    const day = { date: '2026-12-01', type: 'call', quality: 'none' }
    expect(parseRelationDays({ relationDays: [{ ...day, name: '陳韋翰' }, { ...day, name: '阿明', with: ['我', '小芳'] }] })).toEqual([{ ...day, name: '阿明', with: ['小芳'] }])
  })
  it('心得連結與陪伴的名單也排除，人數跟著減', () => {
    expect(parseInsightLinks({ people: [{ id: 'P1', name: '我', dossier: '陳韋翰' }, { id: 'P2', name: '阿明' }] }).people.map((p) => p.name)).toEqual(['阿明'])
    const c = parseCompanion({ available: true, payload: { computedAt: 'x', onThisDay: [], quietPeople: [{ name: '陳韋翰' }, { name: '阿明' }], socialDays: [{ date: '2026-12-01', people: 2, names: ['陳韋翰', '阿明'] }, { date: '2026-12-03', people: 2, names: ['陳韋翰', '我'] }, { date: '2026-12-02', people: 1 }] } })!
    expect(c.quietPeople.map((q) => q.name)).toEqual(['阿明'])
    expect(c.socialDays).toEqual([{ date: '2026-12-01', people: 1, names: ['阿明'] }, { date: '2026-12-03', people: 0, names: [] }, { date: '2026-12-02', people: 1 }])
  })
})
