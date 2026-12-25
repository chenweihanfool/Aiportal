// 遊記之海純計算測試：航線排布、換日間隔、相片排序、時刻天光、相片與文字不重疊、自動對齊站點與大圖窗口。
// 一律用虛構行程資料，不引用真實日記或相片。
import { describe, expect, it } from 'vitest'
import type { TripStop } from './tripStopsModel'
import {
  buildTripSea,
  cameraTarget,
  coverPhotoSlots,
  coverSky,
  hiResRange,
  isUtilityPhoto,
  nearestStop,
  parseHour,
  photoSlots,
  resolveHours,
  routeXAtZ,
  skyAt,
  snapStop,
  sortStopPhotos,
  wordSpot,
} from './tripSeaModel'

const photo = (id: string) => ({ url: `/api/media/demo/${id}.webp`, thumb: `/api/media/demo/${id}-t.webp`, w: 1200, h: 900, takenAt: null, caption: null })

const makeStop = (o: Partial<TripStop> = {}): TripStop => ({
  date: '2026-11-27',
  day: 1,
  time: '09:30',
  title: '海港車站',
  photos: [],
  ...o,
})

describe('遊記之海：相片排序（單據往後排）', () => {
  it('辨識網址解碼後含結帳單、收據、發票、明細、截圖、訂單、菜單的相片', () => {
    expect(isUtilityPhoto('/api/media/trip/2026-%E7%B5%90%E5%B8%B3%E5%96%AE.jpg')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/收據_01.webp?v=1')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/電子發票.png')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/消費明細.jpg')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/路線截圖.png')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/訂房訂單.jpg')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/餐廳菜單.webp')).toBe(true)
    expect(isUtilityPhoto('/api/media/trip/海港夕陽.webp')).toBe(false)
    // 壞掉的百分比編碼也不會拋錯
    expect(isUtilityPhoto('/api/media/trip/%E0%A4%A.jpg')).toBe(false)
  })

  it('一般相片優先排在前面，單據類往後排；整站都是單據類時保留原順序', () => {
    const receipt = photo(encodeURIComponent('結帳單_001'))
    const menu = photo(encodeURIComponent('晚餐菜單'))
    const view1 = photo('harbor-1')
    const view2 = photo('harbor-2')

    const mixed = sortStopPhotos([receipt, view1, menu, view2])
    expect(mixed.map((p) => p.url)).toEqual([view1.url, view2.url, receipt.url, menu.url])

    const onlyUtility = sortStopPhotos([receipt, menu])
    expect(onlyUtility.map((p) => p.url)).toEqual([receipt.url, menu.url])

    // buildTripSea 也會套用排序，且不改動原始輸入陣列
    const raw = [receipt, view1]
    const sea = buildTripSea([makeStop({ photos: raw })])
    expect(sea.stops[0]!.stop.photos[0]!.url).toBe(view1.url)
    expect(raw[0]!.url).toBe(receipt.url)
  })
})

describe('遊記之海：航線、換日與自動對齊', () => {
  const stops: TripStop[] = [
    makeStop({ date: '2026-11-27', day: 1, time: '08:15', title: '出發月台', photos: [photo('a')] }),
    makeStop({ date: '2026-11-27', day: 1, time: '12:30', title: '海邊麵攤', quote: '海風吹過來很舒服', photos: [photo('b1'), photo('b2'), photo('b3')] }),
    makeStop({ date: '2026-11-28', day: 2, time: '17:45', title: '燈塔步道', photos: [] }),
    makeStop({ date: '2026-11-28', day: 2, time: '21:10', title: '港邊夜色', photos: [photo('c')] }),
  ]

  it('第一站最近、越往後越遠，換日間隔比同日更大', () => {
    const sea = buildTripSea(stops)
    expect(sea.stops).toHaveLength(4)
    expect(sea.photoCount).toBe(5)
    for (let i = 1; i < sea.stops.length; i++) {
      expect(sea.stops[i]!.z).toBeLessThan(sea.stops[i - 1]!.z)
    }
    const sameDayGap = sea.stops[0]!.z - sea.stops[1]!.z
    const newDayGap = sea.stops[1]!.z - sea.stops[2]!.z
    expect(newDayGap).toBeGreaterThan(sameDayGap + 3)
  })

  it('每天都產生日期標記，格式含月日與週幾，且位於換日間隙中', () => {
    const sea = buildTripSea(stops)
    expect(sea.days).toHaveLength(2)
    expect(sea.days[0]!.label).toBe('11 月 27 日 週五')
    expect(sea.days[0]!.stopIndex).toBe(0)
    expect(sea.days[1]!.label).toBe('11 月 28 日 週六')
    expect(sea.days[1]!.stopIndex).toBe(2)
    expect(sea.days[1]!.z).toBeLessThan(sea.stops[1]!.z)
    expect(sea.days[1]!.z).toBeGreaterThan(sea.stops[2]!.z)
  })

  it('原話加上「」，沒有原話用標題，並附第 N 天與時間', () => {
    const sea = buildTripSea(stops)
    expect(sea.stops[0]!.text).toBe('出發月台')
    expect(sea.stops[0]!.when).toBe('第 1 天 08:15')
    expect(sea.stops[1]!.text).toBe('「海風吹過來很舒服」')
    expect(sea.stops[1]!.when).toBe('第 1 天 12:30')
  })

  it('航線水平內插、最近站與停手自動對齊（依滑動方向偏向下一站或前一站）', () => {
    const sea = buildTripSea(stops)
    for (const s of sea.stops) {
      expect(routeXAtZ(sea, s.z)).toBeCloseTo(s.x, 4)
      expect(nearestStop(sea, s.z)).toBe(s.index)
    }
    const z0 = sea.stops[0]!.z, z1 = sea.stops[1]!.z
    // 過了 35%：往前拖偏向下一站(1)，往回拖偏向前一站(0)，無方向取最近(0)
    const z35 = z0 + (z1 - z0) * 0.35
    expect(snapStop(sea, z35, 1)).toBe(1)
    expect(snapStop(sea, z35, -1)).toBe(0)
    expect(snapStop(sea, z35, 0)).toBe(0)
  })
})

describe('遊記之海：時刻與天光（四種時段一眼分明）', () => {
  it('解析與補齊缺漏時刻', () => {
    expect(parseHour('06:30')).toBeCloseTo(6.5, 4)
    expect(parseHour('23:45')).toBeCloseTo(23.75, 4)
    expect(parseHour('')).toBeNull()
    expect(resolveHours([makeStop({ time: '' }), makeStop({ time: '10:00' }), makeStop({ time: '' })])).toEqual([10, 10, 10])
    expect(resolveHours([makeStop({ time: '' })])).toEqual([14])
  })

  it('清晨冷藍粉、白天黑金（上空深藍黑＋海平線淡金）、傍晚濃橘紅、深夜最暗星星最多', () => {
    const dawn = skyAt(6.8), noon = skyAt(12.5), dusk = skyAt(18), night = skyAt(0)
    // 深夜星星最多，中午最少
    expect(night.stars).toBeGreaterThan(dusk.stars)
    expect(dusk.stars).toBeGreaterThan(noon.stars)
    // 清晨冷藍上空（mid B > R）＋粉紅海平線（R 與 B 都高於 G）
    expect(dawn.mid[2]).toBeGreaterThan(dawn.mid[0] * 2)
    expect(dawn.horizon[0]).toBeGreaterThan(dawn.horizon[1])
    expect(dawn.horizon[2]).toBeGreaterThan(dawn.horizon[1])
    // 白天黑金味：上空深藍黑（mid B > R、低亮）、海平線淡金暖光（glow R > G > B）
    expect(noon.mid[2]).toBeGreaterThan(noon.mid[0])
    expect(noon.mid[2]).toBeLessThan(0.05)
    expect(noon.glow[0]).toBeGreaterThan(noon.glow[1])
    expect(noon.glow[1]).toBeGreaterThan(noon.glow[2])
    // 傍晚橘紅更濃（R 明顯大於 G 與 B）
    expect(dusk.horizon[0]).toBeGreaterThan(dusk.horizon[1] * 2.5)
    expect(dusk.glow[0]).toBeGreaterThan(dusk.glow[2] * 10)
    // 封面採用傍晚黑金餘暉
    expect(coverSky().horizon).toEqual(dusk.horizon)
    // 午夜前後環狀連續
    const near0 = skyAt(23.99)
    expect(Math.abs(near0.stars - night.stars)).toBeLessThan(0.02)
  })
})

describe('遊記之海：相片、文字、封面展開與鏡頭配置', () => {
  const sea = buildTripSea([
    makeStop({ photos: [photo('p1'), photo('p2'), photo('p3')] }),
    makeStop({ photos: [] }),
    makeStop({ date: '2026-11-28', day: 2, photos: [photo('p4'), photo('p5')] }),
  ])

  it('寬螢幕多張相片：主相片在前且底邊微沒入水面，其餘一律排在外側或後上方、不進字的那一側', () => {
    const s = sea.stops[0]!
    const wordX = wordSpot(s, false).p[0]
    const a = photoSlots(s, 3, 0, false)
    expect(a[0]!.isMain).toBe(true)
    expect(a[0]!.y).toBeLessThan(0)
    for (let i = 1; i < a.length; i++) {
      expect(a[i]!.z).toBeLessThan(a[0]!.z)
      // 每張後方相片都在主相片遠離文字的那一側
      expect(Math.sign(a[i]!.x - a[0]!.x)).toBe(-Math.sign(wordX - a[0]!.x))
    }

    const b = photoSlots(s, 3, 2, false)
    expect(b[2]!.isMain).toBe(true)
    expect(b[2]!.z).toBe(s.z)
    expect(b[0]!.z).toBeLessThan(b[2]!.z)
  })

  it('寬螢幕主相片與字分居左右；窄螢幕相片在上字在下；無相片站字放大', () => {
    const withPhoto = sea.stops[0]!, noPhoto = sea.stops[1]!
    const wideSlot = photoSlots(withPhoto, 1, 0, false)[0]!
    const wideWord = wordSpot(withPhoto, false)
    expect(Math.abs(wideSlot.x - wideWord.p[0])).toBeGreaterThan(2.2)

    const narrowSlot = photoSlots(withPhoto, 1, 0, true)[0]!
    const narrowWord = wordSpot(withPhoto, true)
    expect(narrowSlot.y).toBeGreaterThan(narrowWord.p[1])
    expect(narrowWord.p[2]).toBeGreaterThan(narrowSlot.z)

    expect(wordSpot(noPhoto, false).size).toBeGreaterThan(wideWord.size)
  })

  it('封面展開鋪滿左右海面、近大遠小且大圖窗口前後約 6 站', () => {
    const cover = cameraTarget(sea, 'cover', 0, 0, false)
    const stop0 = cameraTarget(sea, 'stop', 0, 0, false)
    expect(cover.cam[1]).toBeGreaterThan(stop0.cam[1] + 2)
    expect(stop0.cam[2]).toBeGreaterThan(sea.stops[0]!.z)
    const slots = coverPhotoSlots(sea, 1707 / 790)
    expect(slots).toHaveLength(sea.photoCount)
    // 第一張在右半避開左下操作列，整體左右有明顯展開
    expect(slots[0]!.x).toBeGreaterThan(0)
    const xs = slots.map((p) => p.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(10)
    expect(hiResRange(10, 30, 6)).toEqual([4, 16])
    expect(hiResRange(1, 5, 6)).toEqual([0, 4])
  })
})
