import { describe, expect, it } from 'vitest'
import type { IdeaItem } from './boardApi'
import { MAP_WEEKS, buildFunnel, buildThinkingMap, funnelPopulation, mapAreaOf, mapWeekIndex, median } from './mindChartsModel'

const TODAY = '2026-11-22'
const idea = (o: Partial<IdeaItem> & { id: string }): IdeaItem => ({
  title: o.id, category: null, dimension: null, source: null, why: null, value: null, effort: null, status: 'new',
  bornAt: '2026-11-01T00:00:00Z', lastMentioned: '2026-11-01', mentions: 1, backfill: false, days: [], history: [],
  score: null, scoreWhy: [], weakBoost: false, ...o,
})

describe('想法漏斗', () => {
  const ideas: IdeaItem[] = [
    idea({ id: 'a', bornAt: '2026-11-01T00:00:00Z', status: 'done', history: [{ status: 'doing', at: '2026-11-03T00:00:00Z' }, { status: 'done', at: '2026-11-07T00:00:00Z' }] }),
    idea({ id: 'b', bornAt: '2026-11-02T00:00:00Z', status: 'doing', history: [{ status: 'doing', at: '2026-11-06T00:00:00Z' }] }),
    idea({ id: 'c', bornAt: '2026-11-05T00:00:00Z', status: 'shelved', history: [{ status: 'doing', at: '2026-11-06T00:00:00Z' }, { status: 'shelved', at: '2026-11-09T00:00:00Z' }] }),
    idea({ id: 'd', status: 'new' }),
    idea({ id: 'e', status: 'dropped' }),
    idea({ id: 'old', bornAt: '2026-05-01T00:00:00Z', status: 'done' }),
    idea({ id: 'bf', backfill: true }),
    idea({ id: 'ab', status: 'absorbed' }),
  ]
  it('母體：近 90 天、非回填、非 absorbed', () => {
    expect(funnelPopulation(ideas, TODAY).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
  it('三段計數與封存', () => {
    const f = buildFunnel(ideas, TODAY)
    expect(f.stages.map((s) => s.count)).toEqual([5, 3, 1])
    expect(f.archived).toBe(2)
  })
  it('轉換率與停留天數中位數', () => {
    const f = buildFunnel(ideas, TODAY)
    expect(f.steps[0]).toEqual({ rate: 60, medianDays: 2 })
    expect(f.steps[1]).toEqual({ rate: 33, medianDays: 4 })
  })
  it('資料不足顯示 null', () => {
    const f = buildFunnel([idea({ id: 'x', status: 'doing' })], TODAY)
    expect(f.steps[0]).toEqual({ rate: 100, medianDays: null })
    expect(f.steps[1]).toEqual({ rate: 0, medianDays: null })
    const empty = buildFunnel([], TODAY)
    expect(empty.steps).toEqual([{ rate: null, medianDays: null }, { rate: null, medianDays: null }])
  })
  it('median', () => {
    expect(median([])).toBeNull()
    expect(median([1, 3])).toBe(2)
  })
})

describe('思考版圖', () => {
  // TODAY＝2026-11-22：本週＝11-16～11-22，上週＝11-09～11-15
  it('類別與心得群歸領域（實際資料出現過的寫法）', () => {
    const cases: Array<[string, string]> = [
      ['系統', 'system'], ['工作改善', 'work'], ['財務', 'money'], ['健身', 'body'], ['學習', 'mind'], ['生活', 'calm'], ['旅遊', 'play'],
      ['人生規劃／價值觀', 'mind'], ['自我認識／知識庫應用', 'mind'], ['工作改善（入口網／工具）', 'work'], ['知識庫檢索／本業工具', 'work'],
      ['投資工具／資料分析', 'money'], ['工具／系統（pf.weihanc.cloud 持有資產追蹤 app 前端）', 'system'], ['居家生活', 'calm'],
      ['娛樂／個人專案', 'play'], ['健康／運動計分', 'body'], ['入口網 UI', 'system'], ['系統（入口網心得島）', 'system'],
      ['知識庫核心', 'system'], ['家庭溝通', 'people'], ['識人判斷', 'people'], ['收納與總量', 'calm'], ['理財原則', 'money'],
      ['就醫經驗', 'body'], ['思維方法', 'mind'], ['職涯定位', 'work'], ['運動與身體', 'body'], ['人生優先序', 'mind'],
      ['技術選型判斷', 'system'], ['地政業務判斷', 'work'], ['', 'other'], ['奇怪的東西', 'other'],
    ]
    for (const [text, key] of cases) expect([text, mapAreaOf(text)]).toEqual([text, key])
    expect(mapAreaOf(null)).toBe('other')
  })
  it('週索引：今天往回滾動 7 天', () => {
    expect(mapWeekIndex('2026-11-22', TODAY)).toBe(0)
    expect(mapWeekIndex('2026-11-16', TODAY)).toBe(0)
    expect(mapWeekIndex('2026-11-15', TODAY)).toBe(1)
    expect(mapWeekIndex('2026-11-23', TODAY)).toBeNull()
    expect(mapWeekIndex('2026-08-31', TODAY)).toBe(11)
    expect(mapWeekIndex('2026-08-30', TODAY)).toBeNull()
  })

  const ideas: IdeaItem[] = [
    // 台北 11-22 產生，日記又在 11-22（同日只算一次）與 11-10 提起 → 本週 1、上週 1
    idea({ id: 'a', title: '想法A', category: '財務', bornAt: '2026-11-21T20:00:00Z', days: ['2026-11-22', '2026-11-10'] }),
    idea({ id: 'b', title: '想法B', category: '健身', bornAt: '2026-09-20T00:00:00Z', days: ['2026-09-20'] }), // 63 天前＝第 9 週 → 冷掉
    idea({ id: 'c', title: '想法C', category: '系統', bornAt: '2026-11-18T00:00:00Z', days: ['壞掉'] }),
    idea({ id: 'bf', category: '財務', bornAt: '2026-11-20T00:00:00Z', backfill: true }),
    idea({ id: 'ab', category: '財務', bornAt: '2026-11-20T00:00:00Z', status: 'absorbed' }),
    idea({ id: 'x', title: '想法X', category: '雜項', bornAt: '2026-11-17T00:00:00Z' }),
  ]
  const insights = [
    { date: '2026-11-20', cluster: 'K05', text: '心得1' },
    { date: '2026-11-19', cluster: 'K07', text: '心得2' },
    { date: '2026-11-01', cluster: 'K99', text: '心得3' }, // 名稱查不到，用 id 比對 → 其他
  ]
  const v = buildThinkingMap({ ideas, insights, clusterNames: { K05: '理財原則', K07: '思維方法' } }, TODAY)
  const row = (k: string) => v.rows.find((r) => r.key === k)!

  it('每格＝想法被提起的天數＋心得則數；排除回填與被併入', () => {
    expect(row('money').weeks.slice(-2)).toEqual([1, 2]) // 上週 A；本週 A＋心得1
    expect(row('money').total).toBe(3)
    expect(row('money').items[MAP_WEEKS - 1]!.map((i) => `${i.kind}:${i.text}`)).toEqual(['idea:想法A', 'insight:心得1'])
    expect(row('mind').recent).toBe(1)
    expect(row('system').total).toBe(1)
    expect(v.max).toBe(2)
  })
  it('冷掉：最後一次在 4 週以前；12 週都沒有不算冷掉', () => {
    expect(row('body').lastWeek).toBe(9)
    expect(row('body').cold).toBe(true)
    expect(row('play').lastWeek).toBeNull()
    expect(row('play').cold).toBe(false)
    expect(v.cold).toEqual(['身體'])
  })
  it('近 4 週最熱前兩名；其他有資料才列', () => {
    expect(v.hot[0]).toBe('財務')
    expect(v.hot).toHaveLength(2)
    expect(row('other').total).toBe(2) // 想法X、心得3
    const w = buildThinkingMap({ ideas: [], insights: [], clusterNames: {} }, TODAY)
    expect(w.rows.some((r) => r.key === 'other')).toBe(false)
    expect(w.hasAny).toBe(false)
  })
  it('讀不到的來源列在 missing', () => {
    const w = buildThinkingMap({ ideas: null, insights: insights, clusterNames: {} }, TODAY)
    expect(w.missing).toEqual(['ideas'])
    expect(w.hasAny).toBe(true)
    // 少一個來源時不判冷掉（心得3 在第 3 週、這列近 4 週沒有，但不標冷）
    expect(w.rows.every((r) => !r.cold)).toBe(true)
    expect(w.cold).toEqual([])
  })
})
