import { describe, expect, it } from 'vitest'
import { gaugeEntries } from './dimensionGauges'
import type { DashboardSummary, SiteData } from './portalApi'

const site = (id: string, subsystemId: string | null, isPrivate = true): SiteData =>
  ({ id, name: `站台${id}`, subtitle: '', links: [{ label: '進入', url: `https://example.test/${id}` }], worldXZ: [0, 0], isPrivate, subsystemId })
const sum = (subsystemId: string): DashboardSummary =>
  ({ subsystemId, name: subsystemId, isPrivate: true, status: 'ok', errorMessage: null, fetchedAt: null, data: {} })
const IDS = ['pf-cwh', 'fitnessforge', 'travel', 'vikunja']

describe('gaugeEntries', () => {
  it('玩樂沒有站台列也有一張虛擬卡，排在第四', () => {
    const r = gaugeEntries([site('1', 'vikunja'), site('2', 'pf-cwh'), site('3', 'fitnessforge')], IDS.map(sum), IDS)
    expect(r.map((e) => e.summary.subsystemId)).toEqual(['pf-cwh', 'fitnessforge', 'vikunja', 'travel'])
    const travel = r[3]!
    expect(travel.virtual).toBe(true)
    expect(travel.site.name).toBe('玩樂')
    expect(travel.site.links).toEqual([])
    expect(travel.site.isPrivate).toBe(true)
  })
  it('有站台列就用站台列（不是虛擬）', () => {
    const r = gaugeEntries([site('9', 'travel')], [sum('travel')], IDS)
    expect(r).toHaveLength(1)
    expect(r[0]!.virtual).toBe(false)
    expect(r[0]!.site.id).toBe('9')
  })
  it('後端沒回摘要的子系統不畫；公開站台不算', () => {
    const r = gaugeEntries([site('1', 'pf-cwh', false)], [sum('pf-cwh')], IDS)
    expect(r).toHaveLength(1)
    expect(r[0]!.virtual).toBe(true)
    expect(gaugeEntries([], [], IDS)).toEqual([])
  })
  it('不在名單內的子系統不畫', () => {
    expect(gaugeEntries([site('1', 'mind-index')], [sum('mind-index')], IDS)).toEqual([])
  })
})
