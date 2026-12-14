import { describe, expect, it } from 'vitest'
import { groupByMonth } from './reportsShelfModel'
import type { ReportCatalogItem } from './statusAsideModel'

const r = (path: string, date: string): ReportCatalogItem => ({ path, title: path, date, project: '', tags: [], status: '', summary: '' })

describe('groupByMonth', () => {
  it('新月份在前、日期不明放最後、組內維持原順序', () => {
    const g = groupByMonth([r('a', '2026-12-10'), r('b', ''), r('c', '2026-11-30'), r('d', '2026-12-01'), r('e', 'bad')])
    expect(g.map(x => [x.ym, x.items.map(i => i.path)])).toEqual([
      ['2026-12', ['a', 'd']],
      ['2026-11', ['c']],
      ['', ['b', 'e']],
    ])
  })
  it('空清單', () => { expect(groupByMonth([])).toEqual([]) })
})
