import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchMilestonesSourceCached,
  peekMilestonesSource,
  clearTimelineCache,
  ensureCacheOwner,
  fetchTimelineDetailCached,
  fetchTimelineListCached,
  peekTimelineDetail,
  peekTimelineList,
  sameDetail,
  sameTimelineList,
} from './timelineCache'
import type { TimelineDetail, TimelineItem } from './timelineApi'

const mkItem = (level: TimelineItem['level'], periodKey: string, startDate: string, endDate: string, hasReport = true): TimelineItem => ({
  level,
  periodKey,
  startDate,
  endDate,
  title: periodKey,
  summary: `摘要 ${periodKey}`,
  hasReport,
  rangeInferred: false,
  periodNote: null,
  generation: 1,
  eventCount: 0,
  events: [],
  reportScore: null,
})

const mkDetail = (level: TimelineDetail['level'], periodKey: string, startDate: string, endDate: string, bodyMd = '內容'): TimelineDetail => ({
  ...mkItem(level, periodKey, startDate, endDate),
  bodyMd,
  children: [],
})

afterEach(() => {
  clearTimelineCache()
  vi.restoreAllMocks()
})

describe('timelineCache', () => {
  it('同一個請求並發只發一次，並寫入快取供瞬間讀取', async () => {
    const items = [mkItem('month', '2026-12', '2026-12-01', '2026-12-31')]
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ level: 'month', items, nextCursor: null }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const [a, b] = await Promise.all([
      fetchTimelineListCached('pw-a', 'month'),
      fetchTimelineListCached('pw-a', 'month'),
    ])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(a).toHaveLength(1)
    expect(b).toHaveLength(1)
    expect(peekTimelineList('pw-a', 'month')?.[0]?.periodKey).toBe('2026-12')
  })

  it('登出或切換密碼時立刻清空快取，不留給下一位使用者', async () => {
    const detail = mkDetail('month', '2026-12', '2026-12-01', '2026-12-31', '私密內容')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => detail,
    }))

    await fetchTimelineDetailCached('pw-alice', 'month', '2026-12')
    expect(peekTimelineDetail('pw-alice', 'month', '2026-12')?.detail?.bodyMd).toBe('私密內容')

    // 切換到另一組密碼：立刻清空
    expect(peekTimelineDetail('pw-bob', 'month', '2026-12')).toBeNull()
    expect(peekTimelineDetail('pw-alice', 'month', '2026-12')).toBeNull()

    // 登出（pw 為 null）：立刻清空
    await fetchTimelineDetailCached('pw-alice', 'month', '2026-12')
    expect(ensureCacheOwner(null)).toBe(false)
    expect(peekTimelineDetail('pw-alice', 'month', '2026-12')).toBeNull()
  })

  it('force 重驗會更新快取內容，404 視為無報告非錯誤', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => mkDetail('day', '2026-12-23', '2026-12-23', '2026-12-23', '舊版') })
      .mockResolvedValueOnce({ ok: true, json: async () => mkDetail('day', '2026-12-23', '2026-12-23', '2026-12-23', '新版') })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)

    const r1 = await fetchTimelineDetailCached('pw', 'day', '2026-12-23')
    expect(r1.detail?.bodyMd).toBe('舊版')
    const r2 = await fetchTimelineDetailCached('pw', 'day', '2026-12-23', { force: true })
    expect(r2.detail?.bodyMd).toBe('新版')

    const r404 = await fetchTimelineDetailCached('pw', 'day', '2026-12-01')
    expect(r404).toEqual({ detail: null, err: false })
  })

  it('要週報內容時換回後端的編號「第52週」，其他期別照舊', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(decodeURIComponent(u)); return { ok: true, json: async () => mkDetail('week', '2026-第52週', '2026-12-15', '2026-12-21', '週報全文') } }))
    expect((await fetchTimelineDetailCached('pw', 'week', '2026-W52')).detail).toMatchObject({ bodyMd: '週報全文', periodKey: '2026-W52' })
    for (const [lv, k] of [['week', '2026-W03'], ['week', '2026-第40週'], ['month', '2026-12'], ['quarter', '2026-Q4'], ['day', '2026-12-23']] as const) await fetchTimelineDetailCached('pw', lv, k)
    expect(urls.map((u) => u.split('hermes-timeline/')[1])).toEqual(['week/2026-第52週', 'week/2026-第03週', 'week/2026-第40週', 'month/2026-12', 'quarter/2026-Q4', 'day/2026-12-23'])
  })

  it('里程碑來源有一支沒抓到時不存成最新的，下次會再抓', async () => {
    clearTimelineCache()
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('斷線'))
    const r = await fetchMilestonesSourceCached('tok-ms')
    expect(r).toEqual({ ideas: [], tasks: null, life: null })
    expect(peekMilestonesSource('tok-ms')).toBeNull()
    const n = spy.mock.calls.length
    await fetchMilestonesSourceCached('tok-ms')
    expect(spy.mock.calls.length).toBe(n * 2)
    spy.mockRestore()
  })

  it('sameDetail 與 sameTimelineList 精準辨識內容異同', () => {
    const d1 = mkDetail('month', '2026-12', '2026-12-01', '2026-12-31', 'A')
    const d2 = mkDetail('month', '2026-12', '2026-12-01', '2026-12-31', 'A')
    const d3 = mkDetail('month', '2026-12', '2026-12-01', '2026-12-31', 'B')
    expect(sameDetail(d1, d2)).toBe(true)
    expect(sameDetail(d1, d3)).toBe(false)

    const l1 = [mkItem('week', '2026-W52', '2026-12-21', '2026-12-27')]
    const l2 = [mkItem('week', '2026-W52', '2026-12-21', '2026-12-27')]
    const l3 = [mkItem('week', '2026-W51', '2026-12-14', '2026-12-20')]
    expect(sameTimelineList(l1, l2)).toBe(true)
    expect(sameTimelineList(l1, l3)).toBe(false)
  })
})
