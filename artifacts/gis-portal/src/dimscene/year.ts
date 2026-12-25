// 年度回顧：十二個月是十二座島，從遠處排到眼前。那個月平均越高，島越大越亮；旅行、去過的店、最好與最低的一天都立在島上。時間軸走的是這一年，拖過去島就一座座浮出來。
// 數字都用 yearReviewModel 算（舊公式不混算、沒有紀錄不補 0）。
import { DIMENSIONS } from '../dimensions'
import { coverPhoto, type FoodPlace } from '../foodMap'
import type { Trip } from '../tripsApi'
import { dimensionsYear, hhiYear, placesYear, tripsYear, type HistoryDay } from '../yearReviewModel'
import { iconFor, type IconKey } from './icons'
import { clamp, cut, md, mix, room, sayMd, seaX, type CardLink, type CardRow, type Cell, type Star, type Story, type Thing } from './types'

export interface YearBag { history: readonly HistoryDay[] | null; trips: readonly Trip[] | null; places: readonly FoodPlace[] | null }
interface Item { ix: number; date: string; icon: IconKey | null; name: string; what: string; say?: string; photo?: string; facts?: CardRow[]; links: CardLink[]; rank: number }
const DAY = 86_400_000, PER_MONTH = 8, MAX_YEARS = 5
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
const dayLink = (date: string): CardLink => ({ label: '看那天的日記', hash: `#graph/timeline/day/${date}` })

/** 有紀錄的年份，新到舊；指名的那一年一定在 */
export function yearsOf(today: string, bag: YearBag, want: number | null): number[] {
  const now = Number(today.slice(0, 4)), s = new Set<number>([now, ...(want ? [want] : [])]), add = (d: string | null | undefined) => { const y = Number(d?.slice(0, 4)); if (y >= 2000 && y <= now) s.add(y) }
  bag.history?.forEach((h) => add(h.date)); bag.trips?.forEach((t) => t.status !== 'planned' && add(t.start)); bag.places?.forEach((p) => add(p.visitedAt))
  const l = [...s].sort((a, b) => b - a), top = l.slice(0, MAX_YEARS)
  return want && !top.includes(want) ? [...top.slice(0, MAX_YEARS - 1), want] : top
}

function oneYear(today: string, year: number, bag: YearBag): Story {
  const jan = ms(`${year}-01-01`), last = Math.min(ms(`${year}-12-31`), Math.max(jan, ms(today))), n = Math.round((last - jan) / DAY) + 1
  const iso = (ix: number) => new Date(jan + ix * DAY).toISOString().slice(0, 10), ixOf = (d: string) => Math.round((ms(d) - jan) / DAY), inYear = (d: string | null | undefined): d is string => !!d && d.slice(0, 4) === String(year) && ixOf(d) < n
  const history = (bag.history ?? []).filter((h) => inYear(h.date)), whole = hhiYear(history, year), months = Number(iso(n - 1).slice(5, 7))
  // 同一把尺：hhiYear 怎麼挑日子，逐月、逐面向也照同一批
  const mixed = history.some((h) => h.formula !== 'legacy'), rows = history.filter((h) => !mixed || h.formula !== 'legacy').map((h) => ({ ...h, ix: ixOf(h.date), m: Number(h.date.slice(5, 7)) - 1 }))
  const trips = (bag.trips ?? []).filter((t) => t.status !== 'planned'), places = (bag.places ?? []).filter((p) => inYear(p.visitedAt))
  const mean = (l: readonly number[]) => (l.length > 0 ? l.reduce((a, b) => a + b, 0) / l.length : null)
  const valueOf = (h: HistoryDay, dim: string | null) => { if (!dim) return h.displayedScore; const v = h.components?.[dim]; return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 100) : null }
  const avg = (m: number, dim: string | null, day: number) => mean(rows.flatMap((h) => { const v = h.m === m && h.ix <= day ? valueOf(h, dim) : null; return v === null ? [] : [v] }))
  const items: Item[][] = Array.from({ length: months }, () => []), more = Array<number>(months).fill(0)
  const put = (date: string, x: Omit<Item, 'ix' | 'date'>) => items[Number(date.slice(5, 7)) - 1]?.push({ ix: ixOf(date), date, ...x })
  for (const t of trips) {
    // 去年出發、跨到今年的，從元旦算起
    const from = ms(t.start) < jan ? iso(0) : t.start.slice(0, 10)
    if (!inYear(from) || ms(t.end) < jan) continue
    const said = t.days.flatMap((d) => [d.title, ...d.entries.map((e) => e.text)]).find((x) => !!x), days = Math.round((Math.min(ms(t.end), jan + (n - 1) * DAY) - ms(from)) / DAY) + 1, photo = t.cover ?? t.days.flatMap((d) => d.entries.flatMap((e) => e.photos))[0]?.url
    put(from, { icon: iconFor(t.name).icon ?? 'hill', name: t.name, what: `出門 ${days} 天${t.area ? `，${t.area}` : ''}`, ...(t.summary || said ? { say: cut(t.summary ?? said!, 70) } : {}), ...(photo ? { photo } : {}), links: [{ label: '看這一趟', hash: `#sea/trips/trip-${encodeURIComponent(t.id)}` }], rank: 0 })
  }
  for (const p of places) { const photo = coverPhoto(p); put(p.visitedAt!, { icon: iconFor(`${p.cuisine ?? ''}${p.name}`).icon ?? (p.kind === 'food' ? 'meal' : 'hill'), name: p.name, what: `${p.status === 'favorite' ? '成了愛店' : '去過'}${p.area ? `，${p.area}` : ''}`, ...(p.why ? { say: cut(p.why, 70) } : {}), ...(photo ? { photo } : {}), links: [], rank: p.status === 'favorite' ? 1 : 3 }) }
  if (whole.best && whole.worst && whole.count > 1) for (const [x, w] of [[whole.best, '這一年最好的一天'], [whole.worst, '這一年最低的一天']] as const) put(x.date, { icon: null, name: `${Math.round(x.value)} 分`, what: w, links: [dayLink(x.date)], rank: 0 })
  items.forEach((l, m) => { more[m] = Math.max(0, l.length - PER_MONTH); const top = [...l].sort((a, b) => a.rank - b.rank || b.ix - a.ix).slice(0, PER_MONTH).sort((a, b) => b.ix - a.ix); items[m] = [...top, { ix: ixOf(`${year}-${String(m + 1).padStart(2, '0')}-01`), date: '', icon: null, name: `${m + 1} 月`, what: '', links: [], rank: 9 }] })
  // 最近的月份排第一個：往前翻就是往過去走
  const order = Array.from({ length: months }, (_, i) => months - 1 - i)
  const things: Thing[] = order.map((m) => ({ id: `m${m + 1}`, name: `${m + 1} 月`, shape: 'isle', land: (['mesa', 'harbour', 'peaks'] as const)[m % 3]!, cells: items[m]!.map((x): Cell => ({ icon: x.icon, text: x.rank === 9 ? '' : cut(x.name, 8), foot: x.date ? md(x.date) : '', strong: true })) }))
  const spread = (dim: string | null): [number, number] => { const l = order.map((m) => avg(m, dim, n)).filter((v): v is number => v !== null); return [Math.min(...l), Math.max(...l)] }
  const range = new Map<string | null, [number, number]>([null, ...DIMENSIONS.map((d) => d.key)].map((k) => [k, spread(k)]))
  /** 這個月在這一年裡的高低 0～1；差不到 6 分就別畫得差很多 */
  const rate = (v: number, dim: string | null) => { const [lo, hi] = range.get(dim)!; return 0.5 + (v - (lo + hi) / 2) / Math.max(6, hi - lo) }
  const spot = (m: number, narrow: boolean): [number, number] => {
    if (narrow) { const r = Math.floor((11 - m) / 2), right = (m % 2 === 1) === (r % 2 === 0), D = 4.7 + r * 2.1 + r * r * 0.34 + (m % 2 ? 0 : 1.1); return [seaX(right ? 0.42 : -0.42, D, true), 3 - D] }
    // 蛇形：右到左、再左到右，一條線走完一年不打結
    const r = Math.floor((11 - m) / 3), k = (11 - m) % 3, c = r % 2 ? k : 2 - k, D = 6.6 + r * 6.2 + r * r * 0.5 + k * 1.1
    return [seaX((c - 1) * 0.8 + (r % 2 ? 0.2 : -0.16), D, false), 3 - D]
  }
  const seen = (m: number, day: number) => items[m]!.filter((x) => x.ix <= day).length
  const size = (m: number, c: { day: number; narrow: boolean; chip: string | null }) => { const v = avg(m, c.chip, c.day); return (c.narrow ? 0.44 : 0.68) * (v === null ? 0.72 : mix(0.72, 1.36, rate(v, c.chip))) }
  const until = (day: number) => { const d = iso(day); return { d, h: hhiYear(history.filter((x) => x.date.slice(0, 10) <= d), year), t: tripsYear(trips.filter((x) => x.start.slice(0, 10) <= d).map((x) => (x.end.slice(0, 10) > d ? { ...x, end: d } : x)), year), p: placesYear(places.filter((x) => x.visitedAt!.slice(0, 10) <= d), year), dims: dimensionsYear(history.filter((x) => x.date.slice(0, 10) <= d), year).filter((x) => x.avg !== null) } }
  // 分數最多只讀得到近一年：往年開頭那段讀不到，不是沒有
  const first = (bag.history ?? []).reduce((a, h) => (h.date < a ? h.date : a), '9999').slice(0, 10), late = year < Number(today.slice(0, 4)) && inYear(first) && ixOf(first) > 0
  const gap = `${late ? `分數只讀得到 ${sayMd(first)}以後。` : ''}${whole.excluded > 0 ? `有 ${whole.excluded} 天是舊的算法，沒有混在一起。` : ''}`
  return room({
    things, flow: true, unit: `分，${year} 年平均`, wide: '看整年', hint: '點一個月，看那時候發生什麼', turnHint: '左右拖動，看這個月的下一件事', empty: `${year} 年還沒有紀錄。`,
    axis: { n, home: n - 1, label: (i) => (i === n - 1 && iso(i) === today ? '今天' : sayMd(iso(i))), end: iso(n - 1) === today ? '今天' : '12 月底', back: iso(n - 1) === today ? '回到今天' : '看到年底', play: '走一遍這一年', aria: '拖動時間，看這一年走到哪' },
    count: (day) => until(day).h.avg,
    chips: DIMENSIONS.filter((d) => rows.some((h) => valueOf(h, d.key) !== null)).map((d) => ({ key: d.key, label: d.label, icon: null })),
    inChip: (i, chip, day) => (avg(order[i]!, chip, day) === null ? -1 : 0),
    put: (i, c) => {
      const m = order[i]!, k = seen(m, c.day)
      if (k === 0) return null
      const v = avg(m, c.chip, c.day), s = size(m, c), [x, z] = spot(m, c.narrow)
      return { x, z, y: s * 0.95, s, lit: v === null ? 0.1 : mix(0.22, 1, rate(v, c.chip)), fog: v === null ? 0.55 : 0, first: items[m]!.length - k, n: k, sub: v === null ? '沒有分數' : `平均 ${Math.round(v)}`, top: 1, zoom: c.narrow ? 5.2 : 6.2 }
    },
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = []
      // 一條光把月份照順序串起來
      for (const m of order) { if (seen(m, c.day) === 0) continue; const [x, z] = spot(m, c.narrow), v = avg(m, c.chip, c.day); stars.push({ x, y: 0.12, z: z + size(m, c) * 1.05, size: c.narrow ? 9 : 14, lit: c.sel === null ? (v === null ? 0.2 : 0.7) : 0.15, cool: 0 }); if (stars.length > 1) lines.push([stars.length - 2, stars.length - 1]) }
      return { stars, lines, notes: [] }
    },
    say: (c) => {
      const u = until(c.day), dim = DIMENSIONS.find((d) => d.key === c.chip)
      const by = order.map((m) => ({ m, v: avg(m, c.chip, c.day) })).filter((x): x is { m: number; v: number } => x.v !== null).sort((a, b) => b.v - a.v), top = by[0], low = by[by.length - 1]
      if (dim) { const at = u.dims.findIndex((x) => x.key === dim.key), a = u.dims[at]; return a ? { h: `${dim.label}這一年平均 ${Math.round(a.avg!)}`, p: `${u.dims.length > 1 ? (at === 0 ? '六面裡最強的一面。' : at === u.dims.length - 1 ? '六面裡最弱的一面。' : `六面裡排第 ${at + 1}。`) : ''}${top && low && top.m !== low.m ? `${top.m + 1} 月最好，${low.m + 1} 月最低。` : ''}` } : { h: `${dim.label}那時還沒有分數`, p: '' } }
      const out = `${u.t.count > 0 ? `出門 ${u.t.count} 趟、共 ${u.t.days} 天` : ''}${u.p.visited > 0 ? `${u.t.count > 0 ? '，' : ''}去過 ${u.p.visited} 個地方${u.p.favorites > 0 && !c.narrow ? `，${u.p.favorites} 家成了愛店` : ''}` : ''}`
      return { h: top ? `${top.m + 1} 月過得最好` : bag.history === null ? '幸福指數暫時讀不到' : `${year} 年沒有幸福指數紀錄`, p: `${u.h.count > 1 && u.h.best && u.h.worst ? `最好的一天是 ${sayMd(u.h.best.date)}，${Math.round(u.h.best.value)} 分${c.narrow ? '' : `；最低 ${sayMd(u.h.worst.date)}，${Math.round(u.h.worst.value)} 分`}。` : ''}${out ? `${out}。` : ''}${bag.trips === null ? '遊記暫時讀不到。' : ''}${bag.places === null ? '地點暫時讀不到。' : ''}${c.day === n - 1 ? gap : ''}` }
    },
    card: (i, at, day) => {
      const m = order[i]!, l = items[m]!, x = l[l.length - seen(m, day) + at] ?? l[l.length - 1]!, v = avg(m, null, day), days = rows.filter((h) => h.m === m && h.ix <= day), k = l.length - 1 + more[m]!
      const dims = DIMENSIONS.map((d) => ({ d, v: avg(m, d.key, day) })).filter((q): q is { d: typeof q.d; v: number } => q.v !== null).sort((a, b) => b.v - a.v), best = [...days].sort((a, b) => b.displayedScore - a.displayedScore)[0], base = x.rank === 9
      return {
        title: `${m + 1} 月`, state: `${v === null ? '這個月沒有幸福指數紀錄' : `平均 ${Math.round(v)}，記了 ${days.length} 天`}${more[m]! > 0 && day === n - 1 ? `。還有 ${more[m]} 件沒放上來` : ''}。`,
        now: base ? (k > 0 ? '月初' : '這個月沒有記下出門或新去的地方') : x.name, ...(base ? {} : { nowSub: `${sayMd(x.date)}，${x.what}` }), ...(x.say ? { say: x.say } : {}), ...(x.photo ? { photo: x.photo } : {}),
        facts: [...(dims.length > 1 ? [{ text: '最強', foot: `${dims[0]!.d.label} ${Math.round(dims[0]!.v)}` }, { text: '最弱', foot: `${dims[dims.length - 1]!.d.label} ${Math.round(dims[dims.length - 1]!.v)}` }] : []), ...(best ? [{ text: '最好的一天', foot: `${md(best.date)}，${Math.round(best.displayedScore)} 分` }] : [])],
        rows: [], turn: ['更早', '更近'], links: x.links.length > 0 ? x.links : [dayLink(x.date || best?.date.slice(0, 10) || iso(x.ix))],
      }
    },
    note: (day) => { const l = items.flat().filter((x) => x.rank !== 9 && x.ix === day); return l[0] ? cut(l.map((x) => (/的一天$/.test(x.what) ? `${x.what}，${x.name}` : x.name)).join('、'), 34) : '' },
  })
}

export function yearStory(today: string, bag: YearBag, want: number | null): Story {
  const years = yearsOf(today, bag, want), views = years.map((y) => ({ key: String(y), label: String(y), story: oneYear(today, y, bag) }))
  return { ...views[0]!.story, views, viewAt: Math.max(0, years.indexOf(want ?? years[0]!)) }
}
