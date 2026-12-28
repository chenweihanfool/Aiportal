import { describe, expect, it } from 'vitest'
import type { CompanionData, PersonAction } from '../companion'
import type { FoodPlace } from '../foodMap'
import type { Wish } from '../hhiV4Api'
import type { DashboardSummary, HappinessHistoryPoint } from '../portalApi'
import type { Trip } from '../tripsApi'
import { parseSeaWorld, tripsOf } from './seaData'
import {
  abroadIdOf,
  bodyOf,
  bondsOf,
  inTaiwanTerrain,
  moneyOf,
  normalizeCounty,
  parseFeedWorks,
  parseManualWorks,
  taiwanOf,
} from './seaLifeData'
import { canonicalSeaPlaceHash, legacyOfSeaHash, isSeaHash } from './seaRoute'

const mkPlace = (over: Partial<FoodPlace> & { id: string; name: string }): FoodPlace => ({
  area: '台北 中正',
  address: null,
  lat: 25.04,
  lng: 121.52,
  cuisine: null,
  tags: [],
  status: 'visited',
  priceLevel: null,
  why: null,
  source: null,
  mustTry: [],
  rating: null,
  addedAt: '2026-01-01',
  visitedAt: null,
  days: [],
  mapUrl: null,
  kind: 'food',
  photos: [],
  ...over,
})

describe('taiwanOf 與座標正規化', () => {
  it('空資料回 null；僅有旅途時也給 taiwan', () => {
    expect(taiwanOf({ places: [], feedWorks: [], manualWorks: [], wishes: [] })).toBeNull()
    const onlyTrip = taiwanOf({
      places: [],
      feedWorks: [],
      manualWorks: [],
      wishes: [],
      trips: [{ id: 'tr-1', name: '花東小旅行', start: '2026-01-01', end: '2026-01-02', stops: [] }],
    })
    expect(onlyTrip).not.toBeNull()
    expect(onlyTrip?.places).toEqual([])
  })

  it('縣市正規化與台灣地形範圍判斷', () => {
    expect(normalizeCounty('臺南市 中西區')).toBe('台南')
    expect(normalizeCounty('台北市 大安區')).toBe('台北')
    expect(normalizeCounty('日本 九州')).toBeUndefined()
    expect(inTaiwanTerrain(121.52, 25.04)).toBe(true)
    expect(inTaiwanTerrain(118.32, 24.44)).toBe(false) // 金門超出 TW_BOX
    expect(inTaiwanTerrain(119.95, 26.16)).toBe(false) // 馬祖超出 TW_BOX
    expect(inTaiwanTerrain(130.4, 33.59)).toBe(false)  // 國外
  })

  it('地點轉換：visited/favorite、want、skip 排除、沒座標排除、保留原話與評分', () => {
    const places: FoodPlace[] = [
      mkPlace({
        id: 'F1', name: '海風麵店', area: '臺中市 西區', lat: 24.15, lng: 120.66,
        status: 'favorite', days: ['2026-01-02', '2026-01-02', '2026-01-08'], visitedAt: '2026-01-08',
        why: '湯頭清爽', mustTry: ['乾麵', '燙青菜'], rating: 5, mapUrl: 'https://maps.google.com/?q=24.15,120.66',
      }),
      mkPlace({ id: 'F2', name: '山城茶屋', area: '南投 埔里', lat: 23.96, lng: 120.97, kind: 'sight', status: 'want', why: '想看山景' }),
      mkPlace({ id: 'F3', name: '不再去店', status: 'skip' }),
      mkPlace({ id: 'F4', name: '無座標店', lat: null, lng: null }),
    ]
    const tw = taiwanOf({ places, feedWorks: [], manualWorks: [], wishes: [] })!
    expect(tw.places).toHaveLength(2)
    expect(tw.places[0]).toMatchObject({
      id: 'F1', name: '海風麵店', kind: 'food', county: '台中', visits: 2, lastDate: '2026-01-08',
      why: '湯頭清爽', mustTry: ['乾麵', '燙青菜'], rating: 5, mapUrl: 'https://maps.google.com/?q=24.15,120.66',
    })
    expect(tw.places[1]).toMatchObject({
      id: 'F2', name: '山城茶屋', kind: 'spot', county: '南投', want: true, visits: 0, why: '想看山景',
    })
  })

  it('國外與超出 TW_BOX 的外島歸到 abroad 小島，dist 夾在 45～56，不放進 places', () => {
    const places: FoodPlace[] = [
      mkPlace({ id: 'A1', name: '霧港拉麵', area: '北國 海港', lat: 33.59, lng: 130.40 }),
      mkPlace({ id: 'A2', name: '霧港咖啡', area: '北國 市區', lat: 33.60, lng: 130.42 }),
      mkPlace({ id: 'K1', name: '古堡老街', area: '金門 金城', lat: 24.44, lng: 118.32, kind: 'sight' }),
    ]
    const tw = taiwanOf({ places, feedWorks: [], manualWorks: [], wishes: [] })!
    expect(tw.places).toEqual([])
    expect(tw.abroad).toHaveLength(2)
    for (const ab of tw.abroad!) {
      expect(ab.dist).toBeGreaterThanOrEqual(45)
      expect(ab.dist).toBeLessThanOrEqual(56)
    }
    const north = tw.abroad!.find((a) => a.name === '北國')!
    expect(north.places).toEqual(['霧港拉麵', '霧港咖啡'])
    expect(north.id).toBe(abroadIdOf('北國 海港'))
  })

  it('作品合併：同日同名算一筆，手動優先但保留 quote；新的在前；支援六種 kind', () => {
    const feed = parseFeedWorks({
      available: true,
      payload: {
        works: [
          { date: '2026-01-05', title: '星海漫遊', kind: 'game', stars: 4, quote: '音樂很棒' },
          { date: '2026-01-10', title: '冬季長卷', kind: 'book', stars: 5, quote: '讀完很有感' },
          { date: 'bad', title: '壞資料', kind: 'movie' },
        ],
      },
    })
    const manual = parseManualWorks({
      works: [
        { id: 12, date: '2026-01-05', title: '星海漫遊', kind: 'game', stars: 5, note: null },
        { id: 13, date: '2026-01-08', title: '山谷影集', kind: 'series', stars: 4, note: '節奏剛好' },
      ],
    })
    const wishes: Wish[] = [
      { id: 1, title: '遠方劇場', kind: 'show', releaseDate: '2027-02-01', since: '2026-01-01' },
      { id: null, title: '未知雜談', kind: 'other', releaseDate: null, since: '2026-01-02' },
    ]
    const tw = taiwanOf({ places: [], feedWorks: feed, manualWorks: manual, wishes })!
    expect(tw.works.map((w) => [w.title, w.kind, w.stars, w.quote])).toEqual([
      ['冬季長卷', 'book', 5, '讀完很有感'],
      ['山谷影集', 'series', 4, '節奏剛好'],
      ['星海漫遊', 'game', 5, '音樂很棒'],
    ])
    expect(tw.wishes.map((w) => [w.title, w.kind, w.releaseDate])).toEqual([
      ['遠方劇場', 'show', '2027-02-01'],
      ['未知雜談', 'other', undefined],
    ])
  })
})

describe('tripsOf 座標與縣市推導', () => {
  it('同一天多個地點依條目順序分散對應；海外行程走 abroad 不放國外座標', () => {
    const places: FoodPlace[] = [
      mkPlace({ id: 'P1', name: '早午餐', area: '花蓮 花蓮市', lat: 23.98, lng: 121.60 }),
      mkPlace({ id: 'P2', name: '海濱步道', area: '花蓮 壽豐', lat: 23.86, lng: 121.56, kind: 'sight' }),
      mkPlace({ id: 'AB1', name: '北國車站', area: '北國', lat: 33.59, lng: 130.40, kind: 'sight' }),
    ]
    const mkTrip = (id: string, area: string | null, placeIds: string[], nPhotos: number): Trip => ({
      id, name: id, start: '2026-01-03', end: '2026-01-03', status: 'done', area, summary: null, cover: null, placeIds,
      days: [{
        date: '2026-01-03', title: null, placeIds,
        entries: Array.from({ length: nPhotos }, (_, i) => ({
          time: `0${9 + i}:00`, text: `第 ${i + 1} 站`, photos: [{ url: `/api/media/${id}-${i}.webp`, thumb: null, w: null, h: null, takenAt: null, caption: null }], photosPending: 0,
        })),
      }],
    })
    const out = tripsOf([
      mkTrip('東岸行', '花蓮', ['P1', 'P2'], 2),
      mkTrip('北國行', '北國', ['AB1'], 1),
      mkTrip('無照行', '宜蘭', ['P1'], 0),
    ], places)
    expect(out.map((t) => t.id)).toEqual(['東岸行', '北國行'])
    expect(out[0]!.county).toBe('花蓮')
    expect(out[0]!.stops.map((s) => [s.lng, s.lat])).toEqual([[121.60, 23.98], [121.56, 23.86]])
    expect(out[1]!.abroad).toBe(abroadIdOf('北國'))
    expect(out[1]!.stops[0]!.lng).toBeUndefined()
  })
})

describe('bodyOf', () => {
  it('空資料或壞資料回 null（不立珊瑚園）', () => {
    expect(bodyOf(null, '2026-01-10')).toBeNull()
    expect(bodyOf({}, '2026-01-10')).toBeNull()
    expect(bodyOf({ muscleComposites: [] }, '2026-01-10')).toBeNull()
  })

  it('沒有 muscleDays 時用 muscleComposites 給活力，絕不編造天數', () => {
    const b = bodyOf({
      muscleComposites: [
        { name: '胸', composite: 82 },
        { name: '二头肌', composite: 110 },
        { name: '三头肌', composite: 25 },
      ],
      weeklyReport: {
        weekStart: '2026-01-05', weekEnd: '2026-01-11', totalScore: 76,
        trainingDays: 3, strengthSets: 42, cardioMinutes: 95, dailySteps: 7800,
        observations: [{ tone: 'good', text: '上週步數穩定' }],
      },
    }, '2026-01-12')!
    expect(b.parts).toHaveLength(8)
    const chest = b.parts.find((p) => p.name === '胸')!
    const bi = b.parts.find((p) => p.name === '二頭肌')!
    const tri = b.parts.find((p) => p.name === '三頭肌')!
    expect(chest.days).toBeUndefined()
    expect(chest.level).toBeCloseTo(0.82)
    expect(chest.note).toBe('本週練到維持量的 82%')
    expect(bi.level).toBe(1)
    expect(tri.note).toBe('本週練到維持量的 25%')
    expect(b.cardio7).toBe(95)
    expect(b.week).toMatchObject({ weekStart: '2026-01-05', weekEnd: '2026-01-11', trainingDays: 3, sets: 42, steps: 7800, note: ['上週步數穩定'] })
  })

  it('有 muscleDays 時優先算出 lastDate、days、sessions28、moves', () => {
    const b = bodyOf({
      muscleDays: [
        { date: '2026-01-10', muscle: '腿', exercises: ['深蹲', '分腿蹲'] },
        { date: '2026-01-04', muscle: '腿', exercises: ['硬舉'] },
        { date: '2026-01-08', muscle: '二头肌', exercises: ['彎舉'] },
      ],
    }, '2026-01-12')!
    const leg = b.parts.find((p) => p.name === '腿')!
    const bi = b.parts.find((p) => p.name === '二頭肌')!
    const core = b.parts.find((p) => p.name === '核心')!
    expect(leg).toMatchObject({ lastDate: '2026-01-10', days: 2, sessions28: 2 })
    expect(leg.moves).toEqual([{ date: '2026-01-10', text: '深蹲、分腿蹲' }, { date: '2026-01-04', text: '硬舉' }])
    expect(bi).toMatchObject({ lastDate: '2026-01-08', days: 4, sessions28: 1 })
    expect(core.days).toBeUndefined()
    expect(core.level).toBe(0)
  })
})

describe('moneyOf', () => {
  const hist = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-01-0${i + 1}`,
    components: { lifeFreedom: 70 + i },
  })) as unknown as HappinessHistoryPoint[]

  it('缺分數回 null；pacingIndex 依門檻轉慢／剛好／偏快／null，且絕不出現金額', () => {
    expect(moneyOf([], hist)).toBeNull()
    const mk = (pacingIndex: number | null): DashboardSummary[] => [
      { subsystemId: 'hhi', data: { lifeFreedomScore: 78 } },
      { subsystemId: 'pf-cwh', data: { pacingIndex, totalAssetsTWD: 99999999 } },
    ] as unknown as DashboardSummary[]
    const slow = moneyOf(mk(0.72), hist)!
    expect(slow.level).toBeCloseTo(0.78)
    expect(slow.pace).toBe('慢')
    expect(JSON.stringify(slow)).not.toContain('99999999')
    expect(moneyOf(mk(1.0), hist)!.pace).toBe('剛好')
    expect(moneyOf(mk(1.25), hist)!.pace).toBe('偏快')
    expect(moneyOf(mk(null), hist)!.pace).toBeNull()
  })
})

describe('bondsOf', () => {
  it('排除本人、合併 companion、person-actions 標記 muted', () => {
    const people = [
      { id: '我', t: '我', n: 99, last: '2026-01-10', ev: [] },
      { id: '甲友', t: '甲友', n: 5, last: '2025-12-20', ev: [{ d: '2025-12-20', t: '一起喝茶' }] },
      { id: '乙友', t: '乙友', n: 3, last: '2025-12-01', ev: [] },
      { id: '丙友', t: '丙友', n: 2, last: '2026-01-05', ev: [{ d: '2026-01-05', t: '傳訊聊近況' }] },
    ]
    const companion: CompanionData = {
      computedAt: '2026-01-12T00:00:00Z',
      date: '2026-01-12',
      onThisDay: [],
      socialDays: [],
      quietPeople: [
        { name: '甲友', lastDate: '2025-12-20', daysQuiet: 23, events: 5, usualGapDays: 10, lastEvent: '聚餐' },
        { name: '乙友', lastDate: '2025-12-01', daysQuiet: 42, events: 3, usualGapDays: 14, lastEvent: '開會' },
      ],
    }
    const actions: PersonAction[] = [
      { name: '乙友', action: 'never', until: null, reason: null, updatedAt: '2026-01-01T00:00:00Z' },
    ]
    const bonds = bondsOf(people, companion, actions, '2026-01-12')
    expect(bonds.map((b) => b.id)).toEqual(['甲友', '乙友', '丙友'])
    expect(bonds[0]).toMatchObject({ id: '甲友', days: 23, usual: 10, recent: '聚餐' })
    expect(bonds[0]!.muted).toBeUndefined()
    expect(bonds[1]).toMatchObject({ id: '乙友', days: 42, usual: 14, muted: true })
    expect(bonds[2]).toMatchObject({ id: '丙友', days: 7, usual: null, recent: '傳訊聊近況' })
  })
})

describe('pier 清除與舊網址轉換', () => {
  it('parseSeaWorld 濾掉 pier 站與碰到它的 edges，檔案併進 shelf 並扣掉步驟已有', () => {
    const parsed = parseSeaWorld({
      today: '2026-01-10',
      harbours: [{
        id: 'h1', name: '甲業務', area: 'work', x: 0, y: 0, cases: [], topics: [],
        shelf: [{ name: '舊範本', kind: '範本', ext: 'docx', tpl: 't-old' }],
        route: {
          stops: [
            { id: 's1', name: '收件', kind: 'step', files: [{ name: '重複表', kind: '範本', ext: 'docx', tpl: 't-dup' }] },
            { id: 'pier', name: '範本碼頭', kind: 'pier', files: [
              { name: '重複表', kind: '範本', ext: 'docx', tpl: 't-dup' },
              { name: '未歸表', kind: '範本', ext: 'docx', tpl: 't-unassigned' },
            ] },
          ],
          edges: [['s1', 'pier'], ['pier', 's1']],
        },
      }],
      links: [['h1', 'h1']],
      visits: { 'h1/s1': 4, 'h1/pier': 2 },
    })!
    const h = parsed.world.harbours[0]!
    expect(h.route.stops.map((s) => s.id)).toEqual(['s1'])
    expect(h.route.edges).toEqual([])
    expect(h.shelf.map((f) => f.id)).toEqual(['t-old', 't-unassigned'])
    expect(parsed.world.visits).toEqual({ 'h1/s1': 4, 'h1/pier': 2 })
  })

  it('海開不了時，海上網址退回舊頁，而且舊頁網址又能落回海上', () => {
    for (const [sea, old] of [['#sea/trips', '#dim/travel?map='], ['#sea/trips/p-1', '#dim/travel?map='], ['#sea/trips/want', '#dim/travel?map=&chip=want'], ['#sea/trips/nearby', '#food/nearby'], ['#sea/trips/trip-t%2F1', '#trips/t%2F1'],
      ['#sea/body', '#dim/fitness'], ['#sea/money', '#dim/lifeFreedom'], ['#sea/people', '#dim/social'], ['#sea/people/x', '#dossier/person/x'], ['#sea/dims/calm', '#dim/calm']] as const) {
      expect(legacyOfSeaHash(sea)).toBe(old)
      expect(isSeaHash(old), old).toBe(true)
    }
    for (const h of ['', '#sea/dims', '#sea/dims/nope', '#sea/ahead', '#dim/calm', '#isle/a']) expect(legacyOfSeaHash(h), h).toBeNull()
  })

  it('canonicalSeaPlaceHash 與 isSeaHash 轉換所有舊頁網址', () => {
    expect(canonicalSeaPlaceHash('#food')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#food/detail')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#present/food')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#food/nearby')).toBe('#sea/trips/nearby')
    expect(canonicalSeaPlaceHash('#trips')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#present/trips')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#trips/tr-01')).toBe('#sea/trips/trip-tr-01')
    expect(canonicalSeaPlaceHash('#dim/fitness')).toBe('#sea/dims/fitness')
    expect(canonicalSeaPlaceHash('#dim/travel?map=1')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#dim/travel?map=')).toBe('#sea/trips')
    expect(canonicalSeaPlaceHash('#dim/travel?map=&chip=want')).toBe('#sea/trips/want')
    expect(canonicalSeaPlaceHash('#isle/jj/pier')).toBe('#isle/jj')
    expect(canonicalSeaPlaceHash('#dim/nope')).toBeNull()
    expect(canonicalSeaPlaceHash('#ideas')).toBe('#sea/ideas')
    for (const h of ['#food', '#food/nearby', '#trips', '#trips/t1', '#dim/calm', '#dim/travel?map=', '#present/food', '#present/trips']) {
      expect(isSeaHash(h), h).toBe(true)
    }
  })
})
