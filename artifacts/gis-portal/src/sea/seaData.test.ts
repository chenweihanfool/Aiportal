import { describe, expect, it } from 'vitest'
import type { DashboardSummary, HappinessHistoryPoint } from '../portalApi'
import type { ThoughtPayload } from '../thoughtModel'
import type { Trip } from '../tripsApi'
import { dimsOf, fullPageOf, ideasOf, parseSeaWorld, tripsOf } from './seaData'
import { isSeaHash } from './seaRoute'

const raw = {
  today: '2026-01-10',
  harbours: [
    { id: 'a', name: '甲業務', area: '工作', x: 1, y: 2, cases: ['虛構案'], topics: [], shelf: [{ name: '空白表', kind: '範本', ext: 'docx', tpl: 't1' }],
      route: { stops: [{ id: 's1', name: '收件', kind: 'step', files: [{ name: '掃描', kind: '檔案', ext: 'pdf', where: 'Z 槽' }] }], edges: [['s1', 's2'], ['s2']] } },
  ],
  links: [['a', 'b'], ['a', 'a']],
  voyages: [{ name: '虛構案', harbour: 'a', also: ['b'], legs: [{ stop: 's1', items: [{ d: '2026-01-02', t: '收到申請' }] }] }, { name: '孤兒案', harbour: 'zzz', legs: [] }],
  visits: { 'a/s1': 3, 'a/s2': 'x' },
  days: [{ id: '2026-01-09', t: '早上去量地，下午寫報告', full: '早上去量地，下午寫報告。', ph: [] }, { id: '2026-01-08', t: '休息', full: '休息', ph: ['在家休息'] }],
  stars: [{ id: 'T1', t: '做法一', n: 4, u: '2026-01-01', w: 'x', one: '', judge: [], h: 'zzz' }],
  reefs: [{ id: 'T1', t: '坑', h: 'a', pits: ['會漏一筆'] }, { id: 'T2', t: '空', h: 'a', pits: [] }, { id: 'T3', t: '外', h: 'zzz', pits: ['x'] }],
}

describe('海圖資料', () => {
  it('不是物件、沒有業務都當作還沒有這片海', () => {
    for (const x of [null, [], 'x', {}, { harbours: [] }]) expect(parseSeaWorld(x)).toBeNull()
  })
  it('缺的欄位補成引擎能直接用的空值，對不到業務的丟掉', () => {
    const { world, life } = parseSeaWorld(raw)!
    const s = world.harbours[0]!.route.stops[0]!
    expect([s.how, s.watch, s.law, s.heads, s.cases]).toEqual([[], [], [], [], []])
    expect(s.files[0]).toMatchObject({ id: 'Z 槽', note: '' })
    expect(world.harbours[0]!.route.edges).toEqual([['s1', 's2', '']])
    expect(world.links).toEqual([['a', 'a']])
    expect(world.voyages.map((v) => v.name)).toEqual(['虛構案'])
    expect(world.voyages[0]!.also).toEqual([])
    expect(world.visits).toEqual({ 'a/s1': 3, 'a/s2': 0 })
    expect(life.stars[0]!.h).toBeNull()
    expect(life.reefs.map((r) => r.id)).toEqual(['T1'])
    expect(life.birds).toEqual([])
  })
  it('沒有短標題的日子用第一句切開頂著', () => {
    expect(parseSeaWorld(raw)!.life.days.map((d) => d.ph)).toEqual([['早上去量地', '下午寫報告'], ['在家休息']])
  })
})

describe('接既有 API', () => {
  it('想法沒有出生日的不放，歸不了類的另放一格，有 f 時帶上', () => {
    const p = { sources: [{ k: 'A', name: '走路', d: '' }], ideas: [{ id: 'i1', t: '一', w: '', o: 'A', b: 'land', born: '2026-01-01', f: ['i0'] }, { id: 'i2', t: '二', w: '', o: '?', b: 'open', born: '2026-01-02', f: [] }, { id: 'i3', t: '三', w: '', o: 'A', b: 'open', born: '' }] } as unknown as ThoughtPayload
    const out = ideasOf(p).ideas
    expect(out.map((i) => [i.id, i.o])).toEqual([['i1', 'A'], ['i2', 'Z']])
    expect(out[0]!.f).toEqual(['i0'])
    expect(out[1]!.f).toBeUndefined()
    expect(ideasOf(null).ideas).toEqual([])
  })
  const trip = (id: string, start: string, entries: unknown[], status = 'done') => ({ id, name: id, start, end: start, status, area: null, summary: null, cover: null, placeIds: [], days: [{ date: start, title: null, placeIds: [], entries }] }) as unknown as Trip
  const ph = (u: string) => ({ url: u })
  it('遊記只立有照片的紀錄，同一張不重複，密碼那類不放', () => {
    const [t] = tripsOf([trip('海邊', '2026-01-03', [
      { time: '09:00', text: '出發 — 吃早餐\n使用者原話：「好吃」', photos: [ph('/api/media/trips/a/1.webp')], photosPending: 0 },
      { time: '10:00', text: '同一張', photos: [ph('/api/media/trips/a/1.webp')], photosPending: 0 },
      { time: '11:00', text: '房間保險箱', photos: [ph('/api/media/trips/a/2.webp')], photosPending: 0 },
      { time: '12:00', text: '沒照片', photos: [], photosPending: 0 },
    ]), trip('還沒去', '2026-02-01', [{ time: '09:00', text: 'x', photos: [ph('/x.webp')], photosPending: 0 }], 'planned')])
    expect(t!.stops.map((s) => [s.t, s.q])).toEqual([['吃早餐', '好吃']])
    expect(tripsOf([trip('還沒去', '2026-02-01', [], 'planned')])).toEqual([])
  })
  it('照片有上限，最近的旅途優先', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ time: '09:00', text: `第 ${i} 站`, photos: [ph(`/p${n}-${i}.webp`)], photosPending: 0 }))
    const out = tripsOf([trip('舊', '2025-01-01', many(60)), trip('新', '2026-01-01', many(61))])
    expect(out.map((t) => [t.name, t.stops.length])).toEqual([['新', 61], ['舊', 29]])
  })
  it('六維缺分數或走勢太短就不立山', () => {
    const hist = Array.from({ length: 100 }, (_, i) => ({ date: `d${i}`, components: { calm: 50 + (i % 3), fitness: i > 95 ? 60 : null } })) as unknown as HappinessHistoryPoint[]
    const sum = [{ subsystemId: 'hhi', data: { displayedScore: 71.6, calmScore: 52, fitnessHabitScore: 60 } }] as unknown as DashboardSummary[]
    const d = dimsOf(sum, hist)!
    expect(d.total).toBe(72)
    expect(d.list.map((x) => [x.id, x.series.length])).toEqual([['calm', 90]])
    expect(dimsOf([], hist)).toBeNull()
    expect(dimsOf(sum, [])).toBeNull()
  })
})

describe('網址', () => {
  it('海上的網址', () => {
    for (const h of ['', '#', '#isles', '#sea/days', '#sea/ahead', '#sea/ahead/t1', '#time', '#time/', '#time/day', '#time/week/2026-W51', '#time/day/2026-12-22/2', '#isle/a/s1', '#case/x/0', '#dossier/case/x', '#knowledge/T1', '#past/timeline', '#graph/timeline/day/2026-12-22']) expect(isSeaHash(h)).toBe(true)
    for (const h of ['#dossier/event/x', '#knowledge/T1?full', '#sea', '#islesx', '#sea/']) expect(isSeaHash(h)).toBe(false)
  })
  it('每一件連得到自己的完整頁', () => {
    const f = (place: string, id: string, x = {}) => fullPageOf({ place, id, raw: { id }, ...x })?.hash
    expect(f('stars', 'T1', { star: true })).toBe('#knowledge/T1?full')
    expect(f('days', '2026-01-09')).toBe('#time/day/2026-01-09')
    expect(f('days', '2026-第02週')).toBe('#time/week/2026-W02')
    expect(f('days', '2026-01')).toBe('#time/month/2026-01')
    expect(f('trips', 'x-0', { trip: { id: 'x' } })).toBeUndefined()
    expect(f('dims', 'calm')).toBe('#sea/ahead')
    expect(f('dims', 'fitness')).toBe('#sea/body')
    expect(f('dims', 'lifeFreedom')).toBe('#sea/money')
    expect(f('dims', 'travel')).toBe('#sea/trips')
    expect(f('dims', 'social')).toBe('#sea/people')
    expect(f('dims', 'mind')).toBe('#sea/ideas')
    expect(f('today', '2026-01-09', { bird: true })).toBeUndefined()
  })
})
