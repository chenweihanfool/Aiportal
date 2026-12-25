// 附近美食：你站在中間，記過的店照真實的方位與距離散在四周（上面是北）。底下那條線不是時間，是你願意走多遠。店是島，不會動；你走動了，整片海才重排。
import { areaCounts, bearingDeg, bearingLabel, coverPhoto, daysBetween, distanceM, filterPlaces, formatDistance, KIND_LABEL, navigateUrl, nearbyPlaces, tagCounts, type FoodPlace, type LatLng } from '../foodMap'
import { iconFor } from './icons'
import { clamp, cut, keep, room, settle, type CardLink, type Star, type Story, type Thing } from './types'

/** 你站的地方。guess＝瀏覽器沒給位置，先站在哪一區 */
export interface Origin { lat: number; lng: number; accuracyM: number | null; guess: string | null; /** 自己選的：站到那一區去看 */ stand?: boolean; /** 位置拿不到，記過的店也都沒有座標：沒有方位可言 */ nowhere?: boolean }
const REACH: ReadonlyArray<number | null> = [300, 500, 1000, 2000, 3000, 5000, 10_000, 30_000, null]
const HOME = 4, MAX_SHOPS = 16, MAX_AREAS = 3, MAX_LOST = 2, MAX_ADRIFT = 8
const reach = (i: number) => (REACH[i] === null ? '不限距離' : REACH[i]! < 1000 ? `${REACH[i]} 公尺內` : `${REACH[i]! / 1000} 公里內`)

/** 定位拿不到時站在哪：記最多店的那一區的中心 */
export function guessOrigin(places: readonly FoodPlace[]): Origin | null {
  const by = new Map<string, FoodPlace[]>(), known = places.filter((p) => p.lat !== null && p.lng !== null), live = known.filter((p) => p.status !== 'skip')
  for (const p of live.length > 0 ? live : known) { const k = p.area ?? '那一帶'; by.set(k, [...(by.get(k) ?? []), p]) }
  const top = [...by].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0]
  if (!top) return places.length > 0 ? { lat: 0, lng: 0, accuracyM: null, guess: null, nowhere: true } : null
  const mid = (f: (p: FoodPlace) => number) => top[1].reduce((s, p) => s + f(p), 0) / top[1].length
  return { lat: mid((p) => p.lat!), lng: mid((p) => p.lng!), accuracyM: null, guess: top[0] }
}

const mapped = (p: FoodPlace): p is FoodPlace & { lat: number; lng: number } => p.lat !== null && p.lng !== null
/** 站到某一區的中心 */
export function standIn(places: readonly FoodPlace[], area: string): Origin | null {
  const l = places.filter((p) => p.area === area).filter(mapped)
  return l.length === 0 ? null : { lat: l.reduce((s, p) => s + p.lat, 0) / l.length, lng: l.reduce((s, p) => s + p.lng, 0) / l.length, accuracyM: null, guess: area, stand: true }
}
/** 找：店名、菜、標籤、誰說的、哪一區；「美食」「旅遊景點」這類字也找得到。沒在找的時候不放「不再去」的 */
export const lookFor = (places: readonly FoodPlace[], look: string): FoodPlace[] => { const q = look.trim(); if (!q) return places.filter((p) => p.status !== 'skip'); const hit = new Set(filterPlaces([...places], { status: 'all', tag: null, area: null, query: q }).map((p) => p.id)); return places.filter((p) => hit.has(p.id) || KIND_LABEL[p.kind].includes(q)) }

type Pick = { shops: Array<{ place: FoodPlace; meters: number; bearing: number }>; areas: Array<{ name: string; n: number; hit: number; meters: number; bearing: number }>; lost: FoodPlace[]; open: FoodPlace[]; hits: number }
/** 海上放得下的有限：先放找到的，再放近的；遠方留幾盞燈給別的地區 */
function choose(places: readonly FoodPlace[], here: LatLng, look: string, at: string | null): Pick {
  const open = lookFor(places, ''), found = look.trim() ? lookFor(places, look) : [], hit = new Set(found.map((p) => p.id))
  const got = nearbyPlaces([...found, ...open.filter((p) => !hit.has(p.id))], here, { radiusM: null, wishOnly: false }).items, rank = [...got.filter((s) => hit.has(s.place.id)), ...got.filter((s) => !hit.has(s.place.id))].slice(0, MAX_SHOPS)
  const pool = open.filter(mapped), areas = areaCounts(pool).flatMap(([name, n]) => { const o = name === at ? null : standIn(pool, name); if (!o) return []; const meters = distanceM(here, o); return meters < 5000 ? [] : [{ name, n, hit: found.filter((p) => p.area === name).length, meters, bearing: bearingDeg(here, o) }] }).sort((a, b) => b.hit - a.hit || b.n - a.n || a.meters - b.meters).slice(0, MAX_AREAS)
  const adrift = (l: readonly FoodPlace[]) => l.filter((p) => !mapped(p))
  return { shops: rank.sort((a, b) => a.meters - b.meters), areas, lost: [...adrift(found), ...adrift(open).filter((p) => !hit.has(p.id))].slice(0, rank.length === 0 ? MAX_ADRIFT : MAX_LOST), open, hits: found.length }
}
/** 放上海面的是哪些：一樣就不必重蓋場景 */
export const aroundKey = (places: readonly FoodPlace[] | null, origin: Origin | null, look: string): string => { if (!places || !origin) return ''; const c = choose(places, origin, look, origin.guess); return JSON.stringify([c.shops.map((s) => s.place.id), c.areas.map((a) => a.name), c.lost.map((p) => p.id)]) }

export function aroundStory(places: readonly FoodPlace[] | null, origin: Origin | null, look0 = '', now = new Date()): Story {
  const here: LatLng | null = origin, { shops, areas, lost, open } = here ? choose(places ?? [], here, look0, origin!.guess) : { shops: [], areas: [], lost: [], open: lookFor(places ?? [], '') } as unknown as Pick, S = shops.length, A = areas.length, whole = places ?? []
  /** 公尺 → 離你多遠（0～1）：近的拉開、遠的收緊 */
  const far = (m: number) => clamp(Math.log2(1 + m / 250) / Math.log2(1 + 12_000 / 250), 0, 1.1)
  const lay = (narrow: boolean) => {
    const cx = narrow ? 0 : 2.6, cz = narrow ? -7 : -9, rx = narrow ? 4 : 9.8, rz = narrow ? 9 : 10.5, gap = narrow ? 1.15 : 2.7
    const p = [...shops.map((s) => ({ ...s, r: 0.14 + far(s.meters) * 0.86 })), ...areas.map((s) => ({ ...s, r: 1.2 }))].map((s) => { const a = (s.bearing * Math.PI) / 180; return [cx + Math.sin(a) * s.r * rx, cz - Math.cos(a) * s.r * rz] as [number, number] }), all: Array<[number, number]> = [[cx, cz], ...p]
    settle(all, gap)
    for (const q of all) { q[0] = clamp(q[0], cx - rx * 1.05, cx + rx * 1.05); q[1] = clamp(q[1], cz - rz * 1.25, narrow ? -1.2 : -1.6); if (narrow) { const w = 0.165 * (9.2 - q[1]); q[0] = clamp(q[0], -w, w) } }
    // 左邊留給字：靠前面的往右讓
    if (!narrow) all.forEach((q, i) => { if (i > 0) { q[1] = Math.min(q[1], -2.4); q[0] = Math.max(q[0], cx - (q[1] > -8 ? 5 : 8.4)) } })
    // 不知道在哪的：漂在你眼前，不佔方位
    if (S === 0 && lost.length > 2) lost.forEach((_, i) => { const a = ((i + 0.5) / lost.length) * Math.PI * 2; all.push(narrow ? [Math.sin(a) * 1.5, -5.6 + Math.cos(a) * 3.8] : [cx + Math.sin(a) * 6.4, -8 + Math.cos(a) * 5]) })
    else lost.forEach((_, i) => all.push(narrow ? [(i ? 1 : -1) * 1.15, -0.9] : [cx - 4.9 + i * 1.5, -0.2]))
    return { cx, cz, rx, rz, all }
  }
  const wide = lay(false), slim = lay(true), hitOf = (() => { let was = '\0', set = new Set<string>(); return (look: string) => { if (look !== was) { was = look; set = new Set(lookFor(whole, look).map((p) => p.id)) } return set } })()
  const inside = (i: number, day: number, look = '') => { const r = REACH[day] ?? null; return (r === null || shops[i]!.meters <= r) && (look !== '' || shops[i]!.place.status !== 'skip') }
  const ok = (p: FoodPlace, chip: string | null) => chip === null || (chip === 'want' ? p.status === 'want' : chip === 'love' ? p.status === 'favorite' : p.status !== 'want' && p.status !== 'skip')
  const hitsIn = (area: string, look: string, chip: string | null = null) => whole.filter((p) => p.area === area && hitOf(look).has(p.id) && ok(p, chip)).length
  const placeAt = (i: number): FoodPlace | null => (i > 0 && i <= S ? shops[i - 1]!.place : i > S + A ? lost[i - 1 - S - A]! : null)
  const icon = (p: FoodPlace) => iconFor(`${p.cuisine ?? ''}${p.name}`).icon ?? (p.kind === 'food' ? 'meal' : p.kind === 'stay' ? 'home' : 'hill')
  const isle = (p: FoodPlace): Thing => ({ id: p.id, name: cut(p.name, 12), shape: 'isle', land: p.kind === 'food' ? 'harbour' : p.kind === 'stay' ? 'mesa' : 'peaks', cells: [{ icon: icon(p), text: cut(p.name, 8), strong: true }] })
  const things: Thing[] = here ? [{ id: 'me', name: origin!.guess ? cut(origin!.guess, 8) : '你在這裡', shape: 'lantern', cells: [{ icon: null, text: '你', strong: true }] }, ...shops.map((s) => isle(s.place)), ...areas.map((x): Thing => ({ id: `area:${x.name}`, name: cut(x.name, 10), shape: 'lantern', cells: [{ icon: null, text: cut(x.name, 6), strong: true }] })), ...lost.map((p): Thing => ({ id: p.id, name: cut(p.name, 12), shape: 'bottle', cells: [{ icon: icon(p), text: cut(p.name, 8), strong: true }] }))] : []
  const words = [...new Set([...tagCounts(open).map(([k]) => k), ...(new Set(open.map((p) => p.kind)).size > 1 ? [...new Set(open.map((p) => KIND_LABEL[p.kind]))] : [])])].slice(0, 12)
  const wait = (l: readonly FoodPlace[]) => l.filter((p) => p.status === 'want').map((p) => ({ p, d: daysBetween(p.addedAt, now) })).sort((x, y) => y.d - x.d)[0]
  return room({
    things: S + lost.length > 0 ? things : [], turn: 'things', rough: () => 0.2, unit: '個地方', wide: '看整圈', hint: '拖這條線，看走多遠會遇到什麼', turnHint: '左右拖動，換遠一點或近一點的',
    empty: places === null ? '地點暫時讀不到，晚點再來看。' : open.length === 0 ? '還沒有記下任何地方。跟 HERMES 說想吃什麼、去了哪裡，附近就會亮起來。' : '記過的地方都還沒有座標，算不出離你多遠。',
    search: open.length < 2 ? undefined : { placeholder: '店名、想吃的、誰說的、哪一區', words, hit: (i, look) => { const p = placeAt(i); return i === 0 || (p ? hitOf(look).has(p.id) : hitsIn(areas[i - 1 - S]!.name, look) > 0) }, reach: (look) => { const l = shops.filter((s) => hitOf(look).has(s.place.id)), m = l[l.length - 1]?.meters; return m === undefined ? null : Math.max(HOME, REACH.findIndex((r) => r === null || m <= r)) } },
    stand: (area) => standIn(open, area),
    axis: { n: REACH.length, home: HOME, label: reach, end: '不限', back: `回到 ${reach(HOME)}`, play: '慢慢走遠', aria: '拖動，選要走多遠' },
    count: (day, look, chip = null) => look || origin?.nowhere ? lookFor(whole, look ?? '').filter((p) => ok(p, chip)).length : nearbyPlaces(open.filter((p) => ok(p, chip)), here!, { radiusM: REACH[day] ?? null, wishOnly: false }).items.length,
    chips: ([['want', '還沒去'], ['been', '去過'], ['love', '愛店']] as const).filter(([k]) => shops.some((s) => ok(s.place, k))).map(([key, label]) => ({ key, label, icon: null })),
    inChip: (i, chip) => { const p = placeAt(i); return p && ok(p, chip) ? 0 : -1 },
    put: (i, c) => {
      const L = c.narrow ? slim : wide, [x, z] = L.all[i]!
      if (i === 0) return { x, y: c.narrow ? 0.85 : 1.15, z, s: c.narrow ? 0.3 : 0.42, lit: 1.1, first: 0, n: 1, sub: origin!.nowhere ? '拿不到位置' : origin!.stand ? '你站在這裡看' : origin!.guess ? '先站在這裡' : origin!.accuracyM !== null ? `誤差約 ${formatDistance(origin!.accuracyM)}` : '', top: 0.95, zoom: 4.6 }
      if (i > S + A) { const p = placeAt(i)!; return { x, y: 0.42, z, s: 0.46, lit: 0.75, tilt: i % 2 ? -0.16 : 0.12, first: 0, n: 1, sub: p.area ? `在${cut(p.area, 8)}，沒有座標` : '不知道在哪', top: 0.85, zoom: 3.8 } }
      if (i > S) { const g = areas[i - 1 - S]!; return { x, y: 1.2, z, s: clamp((3 - z) * 0.034, 0.18, c.narrow ? 0.4 : 0.56), lit: 0.85, fog: 0.3, first: 0, n: 1, sub: `${c.look ? `找到 ${hitsIn(g.name, c.look, c.chip)}` : `${g.n} 個`}，${bearingLabel(g.bearing)} ${formatDistance(g.meters)}`, top: 1, zoom: 5 } }
      if (!inside(i - 1, c.day, c.look)) return null
      const s = shops[i - 1]!, k = (c.narrow ? 0.3 : 0.52) * (s.place.status === 'favorite' ? 1.2 : 1)
      return { x, y: k * 1.05, z, s: k, lit: s.place.status === 'want' ? 1 : s.place.status === 'favorite' ? 0.85 : 0.4, first: 0, n: 1, sub: `${formatDistance(s.meters)}，${bearingLabel(s.bearing)}`, top: 1, zoom: c.narrow ? 3.4 : 4.4 }
    },
    // 一圈光：現在願意走到的地方
    sky: (c) => {
      if (origin!.nowhere) return { stars: [], lines: [], notes: [] }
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
      const look = c.look ?? ''
      if (look) {
        const l = lookFor(whole, look).filter((p) => ok(p, c.chip)), on = shops.filter((s) => hitOf(look).has(s.place.id) && ok(s.place, c.chip)), none = l.filter((p) => !mapped(p)).length, jars = lost.filter((p) => hitOf(look).has(p.id) && ok(p, c.chip)).length, first = on[0]
        if (l.length === 0 && c.chip && hitOf(look).size > 0) return { h: `「${cut(look, 8)}」裡沒有${c.chip === 'want' ? '還沒去的' : c.chip === 'love' ? '愛店' : '去過的'}`, p: `不分類的話有 ${hitOf(look).size} 個。` }
        if (l.length === 0) return { h: `沒有記過「${cut(look, 10)}」`, p: '換個字找，或點下面的字。' }
        return { h: `「${cut(look, 8)}」有 ${l.length} 個`, p: `${first ? `最近的是「${cut(first.place.name, 10)}」，往${bearingLabel(first.bearing)} ${formatDistance(first.meters)}。` : ''}${none > 0 ? `${none} 個沒有座標，${none > jars ? `先放 ${jars} 個` : ''}裝在瓶子裡。` : ''}${l.length - none > on.length ? `更遠的 ${l.length - none - on.length} 個沒放上來。` : ''}` }
      }
      if (origin?.nowhere) return { h: `${open.length} 個地方都不知道在哪`, p: `拿不到你的位置，記過的地方也都沒有座標，先${open.length > lost.length ? `放 ${lost.length} 個` : ''}裝在瓶子裡。用店名找得到。` }
      const l = shops.filter((s, i) => inside(i, c.day) && ok(s.place, c.chip)), first = l[0], next = shops.find((s, i) => !inside(i, c.day) && s.place.status !== 'skip' && ok(s.place, c.chip)), where = origin?.stand ? '' : origin?.guess ? `拿不到你的位置，先站在${origin.guess}，你記最多地方的一區。` : ''
      const none = open.filter((p) => !mapped(p)).length, rest = open.length - none - S, tail = `${none > lost.length ? `還有 ${none} 個沒有座標，算不出距離。` : ''}${rest > 0 && REACH[c.day] === null ? `更遠還有 ${rest} 個沒放上來。` : ''}`
      if (!first) return { h: `${reach(c.day)}${c.chip === 'want' ? '沒有想去的' : c.chip === 'love' ? '沒有愛店' : c.chip ? '沒有去過的' : '還沒有記過的地方'}`, p: `${where}${next ? `再走遠一點，「${cut(next.place.name, 12)}」在 ${formatDistance(next.meters)} 外。` : ''}${tail}` }
      const want = l.filter((s) => s.place.status === 'want').length, old = c.chip === 'want' ? wait(l.map((s) => s.place)) : undefined
      if (old && old.d > 0) return { h: `「${cut(old.p.name, 10)}」等你 ${old.d} 天了`, p: `${where}${reach(c.day)}有 ${l.length} 個還沒去，最近的是「${cut(first.place.name, 10)}」，${formatDistance(first.meters)}。${tail}` }
      return { h: keep(`「${cut(first.place.name, 10)}」`) + '最近', p: `${where}往${bearingLabel(first.bearing)} ${formatDistance(first.meters)}。${c.chip ? `${reach(c.day)}有 ${l.length} 個。` : want > 0 ? `${reach(c.day)}有 ${want} 個還沒去。` : ''}${tail}` }
    },
    card: (i) => {
      const locate: CardLink = { label: origin?.stand ? '回到我現在的位置' : origin?.guess ? '用我現在的位置' : '重新定位', act: 'locate' }
      if (i === 0) return { title: origin!.guess ?? '你在這裡', state: origin!.nowhere ? '拿不到你的位置，記過的地方也都沒有座標，算不出遠近。' : origin!.stand ? '你站到這一區來看，附近的店照這裡的方位排。' : origin!.guess ? '瀏覽器沒有給位置，先站在你記最多地方的一區。' : `上面是北。位置只留在這台裝置，不會送出去。${(origin!.accuracyM ?? 0) > 200 ? '這次誤差偏大，距離當參考就好。' : ''}`, rows: [], turn: ['再遠一點', '再近一點'], links: [locate] }
      if (i > S && i <= S + A) { const g = areas[i - 1 - S]!, l = open.filter((p) => p.area === g.name), old = wait(l); return { title: g.name, state: `往${bearingLabel(g.bearing)} ${formatDistance(g.meters)}，記過 ${l.length} 個地方。`, now: l.slice(0, 4).map((p) => cut(p.name, 10)).join('、'), ...(old && old.d > 0 ? { nowSub: `「${cut(old.p.name, 10)}」等你 ${old.d} 天了。` } : {}), rows: [], turn: ['再遠一點', '再近一點'], link: { label: '站過去看', act: 'stand', arg: g.name } } }
      const p = placeAt(i)!, s = shops[i - 1], days = p.status === 'want' ? daysBetween(p.addedAt, now) : 0, nav = navigateUrl(p), photo = coverPhoto(p), been = p.status !== 'want'
      return {
        title: p.name, state: s ? `直線 ${formatDistance(s.meters)}，往${bearingLabel(s.bearing)}${p.area ? `。${p.area}` : ''}` : `${p.area ? `在${p.area}，` : ''}還沒有座標，算不出離你多遠。`, now: p.why ? cut(p.why, 70) : p.status === 'skip' ? '不再去了' : p.status === 'favorite' ? '愛店' : been ? '去過了' : p.kind === 'food' ? '想吃，還沒去' : '想去，還沒去', ...(photo ? { photo } : {}),
        facts: [...(p.status === 'skip' && p.why ? [{ text: '後來', foot: '不再去了' }] : []), ...(days > 0 ? [{ text: '等了', foot: `${days} 天` }] : []), ...(p.mustTry.length > 0 ? [{ text: '必點', foot: cut(p.mustTry.join('、'), 20) }] : []), ...(p.cuisine ? [{ text: '吃什麼', foot: p.cuisine }] : []), ...(p.priceLevel ? [{ text: '價位', foot: '$'.repeat(p.priceLevel) }] : []), ...(p.rating !== null ? [{ text: '給它', foot: '★'.repeat(Math.round(p.rating)) }] : []), ...(p.source ? [{ text: '誰說的', foot: cut(p.source, 14) }] : []), ...(p.tags.length > 0 ? [{ text: '像是', foot: cut(p.tags.join('、'), 24) }] : [])],
        rows: [], turn: ['再遠一點', '再近一點'], ...(nav ? { link: { label: '帶我去', href: nav } } : {}), links: [{ label: been ? '跟 HERMES 說又去了' : '跟 HERMES 說去過了', ask: been ? `今天又去了「${p.name}」，` : `今天去了「${p.name}」，覺得：` }],
      }
    },
  })
}
