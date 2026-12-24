// 附近美食：你站在中間，記過的店照真實的方位與距離散在四周（上面是北）。底下那條線不是時間，是你願意走多遠。店是島，不會動；你走動了，整片海才重排。
import { bearingLabel, coverPhoto, formatDistance, navigateUrl, nearbyPlaces, type FoodPlace, type LatLng } from '../foodMap'
import { iconFor } from './icons'
import { clamp, cut, keep, room, type CardLink, type Star, type Story, type Thing } from './types'

/** 你站的地方。guess＝瀏覽器沒給位置，先站在哪一區 */
export interface Origin { lat: number; lng: number; accuracyM: number | null; guess: string | null }
const REACH: ReadonlyArray<number | null> = [300, 500, 1000, 2000, 3000, 5000, 10_000, 30_000, null]
const HOME = 4, MAX_SHOPS = 20
const reach = (i: number) => (REACH[i] === null ? '不限距離' : REACH[i]! < 1000 ? `${REACH[i]} 公尺內` : `${REACH[i]! / 1000} 公里內`)

/** 定位拿不到時站在哪：記最多店的那一區的中心 */
export function guessOrigin(places: readonly FoodPlace[]): Origin | null {
  const by = new Map<string, FoodPlace[]>()
  for (const p of places) if (p.lat !== null && p.lng !== null && p.status !== 'skip') { const k = p.area ?? '那一帶'; by.set(k, [...(by.get(k) ?? []), p]) }
  const top = [...by].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0]
  if (!top) return null
  const mid = (f: (p: FoodPlace) => number) => top[1].reduce((s, p) => s + f(p), 0) / top[1].length
  return { lat: mid((p) => p.lat!), lng: mid((p) => p.lng!), accuracyM: null, guess: top[0] }
}

export function aroundStory(places: readonly FoodPlace[] | null, origin: Origin | null): Story {
  const here: LatLng | null = origin, open = (places ?? []).filter((p) => p.status !== 'skip'), got = here ? nearbyPlaces([...open], here, { radiusM: null, wishOnly: false }) : { items: [], unmapped: 0 }, shops = got.items.slice(0, MAX_SHOPS)
  /** 公尺 → 離你多遠（0～1）：近的拉開、遠的收緊 */
  const far = (m: number) => clamp(Math.log2(1 + m / 250) / Math.log2(1 + 12_000 / 250), 0, 1.1)
  const lay = (narrow: boolean) => {
    const cx = narrow ? 0 : 2.6, cz = narrow ? -7 : -9, rx = narrow ? 4 : 9.8, rz = narrow ? 9 : 10.5, gap = narrow ? 1.15 : 2.7
    const p = shops.map((s) => { const a = (s.bearing * Math.PI) / 180, r = 0.14 + far(s.meters) * 0.86; return [cx + Math.sin(a) * r * rx, cz - Math.cos(a) * r * rz] as [number, number] }), all: Array<[number, number]> = [[cx, cz], ...p]
    // 擠在一起的互相讓開一點，你不動
    for (let k = 0; k < 60; k++) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const dx = all[j]![0] - all[i]![0] || 0.01 * (j - i), dz = (all[j]![1] - all[i]![1] || 0.01) * 0.8, d = Math.hypot(dx, dz), push = gap - d
      if (push <= 0) continue
      const w = i === 0 ? 0 : 0.5, ux = (dx / d) * push, uz = (dz / d) * push
      all[i]![0] -= ux * w; all[i]![1] -= uz * w; all[j]![0] += ux * (1 - w); all[j]![1] += uz * (1 - w)
    }
    for (const q of all) { q[0] = clamp(q[0], cx - rx * 1.05, cx + rx * 1.05); q[1] = clamp(q[1], cz - rz * 1.25, narrow ? -1.2 : -1.6); if (narrow) { const w = 0.165 * (9.2 - q[1]); q[0] = clamp(q[0], -w, w) } }
    return { cx, cz, rx, rz, all }
  }
  const wide = lay(false), slim = lay(true), inside = (i: number, day: number) => { const r = REACH[day] ?? null; return r === null || shops[i]!.meters <= r }
  const ok = (p: FoodPlace, chip: string | null) => chip === null || (chip === 'want' ? p.status === 'want' : chip === 'love' ? p.status === 'favorite' : p.status !== 'want')
  const things: Thing[] = here ? [{ id: 'me', name: origin!.guess ? cut(origin!.guess, 8) : '你在這裡', shape: 'lantern', cells: [{ icon: null, text: '你', strong: true }] }, ...shops.map(({ place: p }): Thing => ({ id: p.id, name: cut(p.name, 12), shape: 'isle', land: p.kind === 'food' ? 'harbour' : p.kind === 'stay' ? 'mesa' : 'peaks', cells: [{ icon: iconFor(`${p.cuisine ?? ''}${p.name}`).icon ?? (p.kind === 'food' ? 'meal' : p.kind === 'stay' ? 'home' : 'hill'), text: cut(p.name, 8), strong: true }] }))] : []
  return room({
    things: shops.length > 0 ? things : [], turn: 'things', rough: () => 0.2, unit: '個地方', wide: '看整圈', hint: '拖這條線，看走多遠會遇到什麼', turnHint: '左右拖動，換遠一點或近一點的',
    empty: places === null ? '地點暫時讀不到，晚點再來看。' : open.length === 0 ? '還沒有記下任何地方。跟 HERMES 說想吃什麼、去了哪裡，附近就會亮起來。' : '記過的地方都還沒有座標，算不出離你多遠。',
    axis: { n: REACH.length, home: HOME, label: reach, end: '不限', back: `回到 ${reach(HOME)}`, play: '慢慢走遠', aria: '拖動，選要走多遠' },
    count: (day) => shops.filter((_, i) => inside(i, day)).length,
    chips: ([['want', '還沒去'], ['been', '去過'], ['love', '愛店']] as const).filter(([k]) => shops.some((s) => ok(s.place, k))).map(([key, label]) => ({ key, label, icon: null })),
    inChip: (i, chip) => (i > 0 && ok(shops[i - 1]!.place, chip) ? 0 : -1),
    put: (i, c) => {
      const L = c.narrow ? slim : wide, [x, z] = L.all[i]!
      if (i === 0) return { x, y: c.narrow ? 0.85 : 1.15, z, s: c.narrow ? 0.3 : 0.42, lit: 1.1, first: 0, n: 1, sub: origin!.guess ? '先站在這裡' : origin!.accuracyM !== null ? `誤差約 ${formatDistance(origin!.accuracyM)}` : '', top: 0.95, zoom: 4.6 }
      if (!inside(i - 1, c.day)) return null
      const s = shops[i - 1]!, k = (c.narrow ? 0.3 : 0.52) * (s.place.status === 'favorite' ? 1.2 : 1)
      return { x, y: k * 1.05, z, s: k, lit: s.place.status === 'want' ? 1 : s.place.status === 'favorite' ? 0.85 : 0.4, first: 0, n: 1, sub: `${formatDistance(s.meters)}，${bearingLabel(s.bearing)}`, top: 1, zoom: c.narrow ? 3.4 : 4.4 }
    },
    // 一圈光：現在願意走到的地方
    sky: (c) => {
      const L = c.narrow ? slim : wide, r = REACH[c.day] ?? null, stars: Star[] = [], lines: Array<[number, number]> = [], N = 72
      // 店互相讓開後可能站到線外：光圈跟著放大，圈裡的就是走得到的
      const need = Math.max(0, ...shops.flatMap((_, i) => (inside(i, c.day) ? [Math.hypot((L.all[i + 1]![0] - L.cx) / L.rx, (L.all[i + 1]![1] - L.cz) / L.rz) + 0.05] : [])))
      const ring = (m: number, lit: number, size: number, tie: boolean) => { const q = Math.max(0.14 + far(m) * 0.86, tie ? need : 0), from = stars.length; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; stars.push({ x: L.cx + Math.sin(a) * q * L.rx, y: 0.06, z: L.cz - Math.cos(a) * q * L.rz, size, lit, cool: tie ? 0 : 0.7 }); if (tie) lines.push([from + i, from + ((i + 1) % N)]) } }
      const dim = c.sel === null ? 1 : 0.3
      for (const m of [500, 3000, 10_000]) if (m !== r && (r === null || m < r)) ring(m, 0.3 * dim, 5, false)
      if (r !== null) ring(r, 0.75 * dim, 8, true)
      return { stars, lines, notes: [] }
    },
    say: (c) => {
      const l = shops.filter((s, i) => inside(i, c.day) && ok(s.place, c.chip)), first = l[0], next = shops.find((s, i) => !inside(i, c.day) && ok(s.place, c.chip)), where = origin?.guess ? `拿不到你的位置，先站在${origin.guess}，你記最多地方的一區。` : ''
      const rest = got.items.length - shops.length, tail = `${got.unmapped > 0 && c.day >= HOME ? `另外 ${got.unmapped} 個沒有座標，算不出距離。` : ''}${rest > 0 && REACH[c.day] === null ? `更遠還有 ${rest} 個沒放上來。` : ''}`
      if (!first) return { h: `${reach(c.day)}${c.chip === 'want' ? '沒有想去的' : c.chip === 'love' ? '沒有愛店' : c.chip ? '沒有去過的' : '還沒有記過的地方'}`, p: `${where}${next ? `再走遠一點，「${cut(next.place.name, 12)}」在 ${formatDistance(next.meters)} 外。` : ''}${tail}` }
      const want = l.filter((s) => s.place.status === 'want').length
      return { h: keep(`「${cut(first.place.name, 10)}」`) + '最近', p: `${where}往${bearingLabel(first.bearing)} ${formatDistance(first.meters)}。${c.chip ? `${reach(c.day)}有 ${l.length} 個。` : want > 0 ? `${reach(c.day)}有 ${want} 個還沒去。` : ''}${tail}` }
    },
    card: (i) => {
      const locate: CardLink = { label: origin?.guess ? '用我現在的位置' : '重新定位', act: 'locate' }
      if (i === 0) return { title: origin!.guess ?? '你在這裡', state: origin!.guess ? '瀏覽器沒有給位置，先站在你記最多地方的一區。' : `上面是北。位置只留在這台裝置，不會送出去。${(origin!.accuracyM ?? 0) > 200 ? '這次誤差偏大，距離當參考就好。' : ''}`, rows: [], turn: ['再遠一點', '再近一點'], links: [locate] }
      const s = shops[i - 1]!, p = s.place, nav = navigateUrl(p), photo = coverPhoto(p), been = p.status !== 'want'
      return {
        title: p.name, state: `直線 ${formatDistance(s.meters)}，往${bearingLabel(s.bearing)}${p.area ? `。${p.area}` : ''}`, now: p.why ? cut(p.why, 70) : p.status === 'favorite' ? '愛店' : been ? '去過了' : p.kind === 'food' ? '想吃，還沒去' : '想去，還沒去', ...(photo ? { photo } : {}),
        facts: [...(p.mustTry.length > 0 ? [{ text: '必點', foot: cut(p.mustTry.join('、'), 20) }] : []), ...(p.cuisine ? [{ text: '吃什麼', foot: p.cuisine }] : []), ...(p.priceLevel ? [{ text: '價位', foot: '$'.repeat(p.priceLevel) }] : []), ...(p.rating !== null ? [{ text: '給它', foot: '★'.repeat(Math.round(p.rating)) }] : []), ...(p.source ? [{ text: '誰說的', foot: cut(p.source, 14) }] : [])],
        rows: [], turn: ['再遠一點', '再近一點'], ...(nav ? { link: { label: '帶我去', href: nav } } : {}), links: [{ label: been ? '跟 HERMES 說又去了' : '跟 HERMES 說去過了', ask: been ? `今天又去了「${p.name}」，` : `今天去了「${p.name}」，覺得：` }],
      }
    },
  })
}
