import { describe, expect, it } from 'vitest'
import { evidenceOf, parsePrinciples, principleWeave, principlesOfCluster, textAt, touchesOf } from './principleModel'

const raw = () => ({
  generatedAt: '2026-11-30', basis: { insights: 5, used: 3 }, changed: ['P1', 'P9'], pending: [{ principleId: 'P1', text: '其實只有週末' }, { text: 'x' }],
  dormant: [{ id: 'P3', name: '舊', text: '舊句' }], lastRun: { at: '2026-11-30 23:00', notes: ['P1 改寫'] },
  items: [
    { id: 'P1', name: '早起', state: '成熟', text: '要寫東西的日子才早起。', use: '週末',
      rounds: [
        { date: '2026-11-01', act: '立', text: '早起寫東西。', why: '', ev: ['A'], by: '' },
        { date: '2026-11-10', act: '印證', text: '', why: '', ev: ['B'], by: 'GLM' },
        { date: '2026-11-20', act: '改寫', text: '要寫東西的日子才早起。', why: '', ev: ['C'], by: 'GLM' }],
      bridge: { text: '也適用', ev: ['D'] }, tension: 'bad' },
    { id: 'P2', name: '', text: '句', rounds: [{ date: '2026-11-02', act: '立', text: '句', ev: ['B'] }] },
    { id: 'P1', text: '重複', rounds: [{ date: '2026-11-02', text: '重複' }] },
    { id: 'P4', text: '沒有輪次', rounds: [] }, 7,
  ],
})

describe('parsePrinciples', () => {
  it('壞的單條丟掉、指到不存在的 changed 丟掉；整份沒有合格的回 null', () => {
    const p = parsePrinciples(raw())!
    expect(p.items.map((x) => x.id)).toEqual(['P1', 'P2'])
    expect(p.changed).toEqual(['P1'])
    expect(p.pending).toHaveLength(1)
    expect(p.items[0]!.tension).toEqual({ text: '', ev: [] })
    expect(p.items[1]!.name).toBe('P2')
    for (const bad of [null, [], {}, { items: [] }, { items: [{ id: 'P1' }] }]) expect(parsePrinciples(bad)).toBeNull()
  })
})

describe('版本與依據', () => {
  const p = parsePrinciples(raw())!
  it('沒改字的輪次沿用前一句', () => {
    expect([0, 1, 2].map((k) => textAt(p.items[0]!, k))).toEqual(['早起寫東西。', '早起寫東西。', '要寫東西的日子才早起。'])
  })
  it('依據去重；某則心得動過哪幾條；哪些判準落在這座島', () => {
    expect(evidenceOf(p.items[0]!)).toEqual(['A', 'B', 'C', 'D'])
    expect(touchesOf(p.items, 'B').map((t) => [t.p.id, t.round])).toEqual([['P1', 1], ['P2', 0]])
    expect(touchesOf(p.items, 'D')).toEqual([])
    const c = new Map([['A', 'K1'], ['B', 'K1'], ['C', 'K2']])
    expect(principlesOfCluster(p.items, c, 'K2').map((x) => x.id)).toEqual(['P1'])
  })
  it('全景索引：每座島一個章、跨島一座橋、不在清單的心得不算', () => {
    const w = principleWeave(p.items, [{ id: 'A', cluster: 'K1' }, { id: 'B', cluster: 'K1' }, { id: 'C', cluster: 'K2' }])
    expect(w.cluster('K1').lighthouses).toHaveLength(2)
    expect(w.cluster('K2').bridges.map((b) => b.title)).toEqual(['早起'])
    expect([...w.related('K2')].sort()).toEqual(['K1', 'K2'])
  })
})
