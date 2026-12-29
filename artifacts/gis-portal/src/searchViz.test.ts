import { describe, expect, it } from 'vitest'
import { flattenHits, parseSearchResponse, type SearchGroup, type SearchHit, type SearchKind } from './omniSearchModel'

const hit = (kind: SearchKind, id: string, title = id, date: string | null = null, snippet = ''): SearchHit => ({ kind, id, title, snippet, date })
const grp = (kind: SearchKind, count: number): SearchGroup => ({ kind, count, items: [hit(kind, `${kind}1`)] })

describe('flattenHits 依 KIND_ORDER', () => {
  it('後端順序顛倒也照畫面順序', () => {
    const groups = [grp('topic', 1), grp('case', 1)]
    expect(flattenHits(groups).map((h) => h.kind)).toEqual(['case', 'topic'])
  })
})

describe('parseSearchResponse facets', () => {
  it('缺 facets 當空、壞項目略過', () => {
    expect(parseSearchResponse({ q: 'a', groups: [] }).facets).toEqual({ months: [] })
    expect(parseSearchResponse({ facets: { months: [{ ym: '2026-03', n: 2 }, { ym: 'x', n: 1 }, { ym: '2026-04', n: 0 }] } }).facets.months).toEqual([{ ym: '2026-03', n: 2 }])
  })
})
