import { describe, expect, it } from 'vitest'
import type { SearchHit, SearchKind, SearchResponse } from '../omniSearchModel'
import { talkState, linkRefOf } from './seaActs'
import { findOf } from './seaFindData'
import type { SeaCase } from './seaThingData'
import { emptyRun } from '../chatView'

const hit = (kind: SearchKind, id: string, o: Partial<SearchHit> = {}): SearchHit => ({ kind, id, title: `${kind}${id}`, snippet: '', date: null, ...o }) as SearchHit
const resp = (groups: SearchResponse['groups'], o: Partial<SearchResponse> = {}): SearchResponse => ({ q: 'q', total: 40, tookMs: 1, groups, best: null, facets: { months: [] }, ...o }) as SearchResponse
const cases = [{ id: '甲案', ev: [{ id: 'E1' }] }] as unknown as SeaCase[]

describe('找到的', () => {
  it('每一類先給前三件，同一件不重複，點得到的都在海上', () => {
    const ev = ['E1', 'E2', 'E3', 'E4'].map((id) => hit('event', id, { date: '2026-12-01' }))
    const F = findOf(resp([{ kind: 'event', count: 9, items: ev }, { kind: 'topic', count: 1, items: [hit('topic', 't1')] }], { best: hit('topic', 't1') }), null, { cases })
    expect(F.hits.map((h) => h.id)).toEqual(['topic-t1', 'event-E1', 'event-E2', 'event-E3', 'event-E4'])
    expect(F.hits[1]!.links).toEqual(['cases/甲案', 'days/2026-12-01']); expect(F.hits[2]!.links).toEqual(['days/2026-12-01'])
    expect(F.hits[1]!.doc).toEqual({ kind: 'event', id: 'E1' })
    expect([F.total, F.kinds.map((k) => k[0]), F.answer]).toEqual([40, ['event', 'topic'], null])
  })
  it('清單裡已經沒有的工具不列', () => {
    const g = [{ kind: 'tool' as const, count: 2, items: [hit('tool', '1'), hit('tool', '2')] }]
    const F = findOf(resp(g), null, { cases, tools: new Map([['2', { t: '工具乙', href: 'https://example.test' }]]) })
    expect(F.hits.map((h) => [h.t, h.href])).toEqual([['工具乙', 'https://example.test']])
  })
})

it('只有想法、人生觀、判準、心得接得上目標', () => {
  expect(linkRefOf('ideas/IDEA-0001')).toEqual({ kind: 'idea', ref: 'IDEA-0001' })
  expect(linkRefOf('heart/P3')?.kind).toBe('principle')
  expect(linkRefOf('trips/x')).toBeNull()
})

it('HERMES 回話：等核准、失敗、沒有回話，各說各的', () => {
  const r = emptyRun()
  expect(talkState(r).t).toBe('收到，正在想…')
  expect(talkState({ ...r, done: true }).t).toBe('（沒有回話）')
  expect(talkState({ ...r, approval: { command: 'x', description: '' } as never })).toMatchObject({ t: '要你點頭才會做', done: false })
  expect(talkState({ ...r, text: '**好**\n第二行', done: true })).toMatchObject({ t: '好', say: '第二行', failed: false })
  expect(talkState({ ...r, error: '斷線了' })).toMatchObject({ t: '斷線了', done: true, failed: true })
})
