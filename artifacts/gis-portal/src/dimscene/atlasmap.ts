// 玩樂的另一面：在哪裡（6.4.0）。台灣浮在海上，去過、想去的地方是島上的燈；靠近一個縣市，店名就浮在它真正的位置上。取代原本另開的美食地圖。
import { coverPhoto, type FoodPlace } from '../foodMap'
import type { Trip } from '../tripsApi'
import { iconFor } from './icons'
import { COUNTIES, inTaiwan, toScene, twAt } from './taiwan'
import { cut, dayIx, LAST, md, sayMd, type CardRow, type Ctx, type Say, type Story, type Thing } from './types'

export interface Spot { key: string; name: string; ix: number | null; want: boolean; love: boolean; food: boolean; at: readonly [number, number] | null; area: string; line: string; rows: CardRow[]; href: string | null; photo?: string }
const tidy = (s: string) => s.replace(/臺/g, '台')
const countyOf = (area: string | null, ll: readonly [number, number] | null): string | null => {
  const hit = area ? Object.keys(COUNTIES).find((c) => tidy(area).includes(c)) : undefined
  if (hit) return hit
  if (!ll || !inTaiwan(ll[0], ll[1])) return null
  return Object.entries(COUNTIES).sort((a, b) => Math.hypot(a[1][0] - ll[0], a[1][1] - ll[1]) - Math.hypot(b[1][0] - ll[0], b[1][1] - ll[1]))[0]![0]
}
const FAR = '島外'

export function mapStory(today: string, places: readonly FoodPlace[], trips: readonly Trip[]): Story {
  const spots: Array<Spot & { county: string }> = []
  for (const p of places) {
    if (p.status === 'skip') continue
    const ll = p.lat !== null && p.lng !== null ? ([p.lng, p.lat] as const) : null, county = countyOf(p.area, ll) ?? FAR, want = p.status === 'want', date = p.visitedAt ?? p.addedAt
    spots.push({
      key: p.id, name: p.name, county, want, love: p.status === 'favorite', food: p.kind === 'food', at: ll && inTaiwan(ll[0], ll[1]) ? ll : null, area: p.area ?? '', ix: want ? dayIx(p.addedAt, today) : dayIx(date, today),
      line: p.why ? cut(p.why, 60) : want ? (p.kind === 'food' ? '想吃，還沒去' : '想去，還沒去') : p.status === 'favorite' ? '愛店' : '去過了',
      rows: [...(p.mustTry.length > 0 ? [{ text: '必點', foot: cut(p.mustTry.join('、'), 20) }] : []), ...(p.rating !== null ? [{ text: '給它', foot: '★'.repeat(Math.round(p.rating)) }] : []), ...(p.source ? [{ text: '誰說的', foot: cut(p.source, 14) }] : [])],
      href: p.mapUrl && /^https:\/\//.test(p.mapUrl) ? p.mapUrl : ll ? `https://www.google.com/maps/search/?api=1&query=${ll[1]},${ll[0]}` : null, ...(coverPhoto(p) ? { photo: coverPhoto(p)! } : {}),
    })
  }
  for (const t of trips) {
    const said = t.days.flatMap((d) => [d.title, ...d.entries.map((e) => e.text)]).filter((x): x is string => !!x), ix = dayIx(t.start, today)
    spots.push({ key: t.id, name: t.name, county: countyOf(`${t.area ?? ''}${t.name}`, null) ?? FAR, want: ix > LAST, love: false, food: false, at: null, area: t.area ?? '', ix: ix > LAST ? null : ix, line: said[0] ? cut(said[0], 60) : t.summary ? cut(t.summary, 60) : ix > LAST ? '已經排好' : '去過了', rows: [{ text: '日期', foot: `${md(t.start)}${t.end === t.start ? '' : `到 ${md(t.end)}`}` }, ...said.slice(1, 5).map((x) => ({ text: cut(x, 24) }))], href: null })
  }
  const by = new Map<string, Array<Spot & { county: string }>>()
  spots.sort((a, b) => Number(a.want) - Number(b.want) || (b.ix ?? 999) - (a.ix ?? 999)).forEach((s) => by.set(s.county, [...(by.get(s.county) ?? []), s]))
  const areas = [...by].sort((a, b) => b[1].length - a[1].length)
  const things: Thing[] = areas.map(([name, l]) => ({ id: name, name, shape: 'spot', cells: l.map((s) => ({ icon: iconFor(s.name).icon, text: cut(s.name, 10), strong: true })) }))
  const seen = (i: number, day: number) => areas[i]![1].filter((s) => s.ix === null || s.ix <= day)
  const home = (name: string): [number, number] => (COUNTIES[name] ? toScene(...COUNTIES[name]!) : [-6.2, -9])
  /** 店在場景裡的位置；沒有坐標的排在縣市燈旁邊 */
  const placeOf = (s: Spot & { county: string }, n: number): [number, number, number] => {
    const c = home(s.county), [x, z] = s.at ? toScene(...s.at) : [c[0] + Math.cos(n * 2.4) * (0.1 + n * 0.035), c[1] + Math.sin(n * 2.4) * (0.1 + n * 0.035)]
    return [x, (s.at ? Math.max(0, twAt(...s.at)) : 0.05) + 0.03, z]
  }
  const say = (c: Ctx): Say => {
    const all = areas.map(([name], i) => ({ name, l: seen(i, c.day).filter((s) => (c.chip === 'want' ? s.want : c.chip === 'love' ? s.love : c.chip === 'been' ? !s.want : true)) })).filter((x) => x.l.length > 0).sort((a, b) => b.l.length - a.l.length)
    const n = all.reduce((s, x) => s + x.l.length, 0), top = all[0]
    if (!top) return { h: '島上還沒有這種燈', p: '' }
    if (c.chip) return { h: `${c.chip === 'want' ? '還想去' : c.chip === 'love' ? '愛店' : '去過'} ${n} 個地方`, p: `最多在${top.name}，${top.l.length} 個。` }
    const want = all.reduce((s, x) => s + x.l.filter((y) => y.want).length, 0), dark = Object.keys(COUNTIES).filter((k) => !by.get(k)?.some((s) => !s.want))
    return { h: `${top.name}最亮`, p: `島上 ${n} 盞燈，${want} 盞還沒去。${dark.length > 0 && dark.length < 12 ? `${dark.slice(0, 4).join('、')}還是暗的。` : ''}` }
  }
  return {
    scene: 'map', things, turn: 'cells', say,
    put: (i, c) => {
      const l = seen(i, c.day), name = areas[i]![0]
      if (l.length === 0) return null
      const [x, z] = home(name), been = l.filter((s) => !s.want), new_ = Math.min(...been.map((s) => c.day - (s.ix ?? -99)), 90)
      return { x, z, y: name === FAR ? 0.04 : Math.max(0.05, twAt(...COUNTIES[name]!)) + 0.05, s: 0.2 + 0.07 * Math.sqrt(l.length), lit: been.length === 0 ? 0.55 : 0.6 + 0.5 * Math.exp(-new_ / 20), fog: been.length === 0 ? 0.9 : 0, first: areas[i]![1].length - l.length, n: l.length, sub: `${l.length} 個${l.length > been.length ? `，想去 ${l.length - been.length}` : ''}`, top: 0.32, zoom: 2.1 }
    },
    chips: ([['been', '去過', 'hill'], ['love', '愛店', 'star'], ['want', '想去', 'boat']] as const).filter(([k]) => spots.some((s) => (k === 'want' ? s.want : k === 'love' ? s.love : !s.want))).map(([key, label]) => ({ key, label, icon: null })),
    inChip: (i, chip, day) => seen(i, day).findIndex((s) => (chip === 'want' ? s.want : chip === 'love' ? s.love : !s.want)),
    card: (i, at, day) => { const l = seen(i, day), s = l[at] ?? l[0]!; return { title: areas[i]![0], state: `${l.length} 個地方`, now: s.name, nowSub: [s.area, s.ix !== null && !s.want ? sayMd(new Date(Date.parse(`${today}T00:00:00Z`) + (s.ix - LAST) * 864e5).toISOString()) : s.want ? '還沒去' : ''].filter(Boolean).join('，'), say: s.line, ...(s.photo ? { photo: s.photo } : {}), facts: s.rows, rows: [], ...(s.href ? { link: { label: '帶我去', href: s.href } } : {}) } },
    note: (day) => { const l = spots.filter((s) => s.ix === day).map((s) => (s.want ? `想去${s.name}` : `去了${s.name}`)); return l.length > 0 ? cut(l.join('、'), 30) : '' },
    sky: (c) => {
      if (c.sel === null) return { stars: [], lines: [], notes: [] }
      return { stars: [], lines: [], notes: seen(c.sel, c.day).map((s, n) => { const [x, y, z] = placeOf(s, n); return { id: n, text: s.name, x, y, z, cold: s.want } }) }
    },
    find: (name) => { for (let i = 0; i < areas.length; i++) { const k = areas[i]![1].findIndex((s) => s.name === name); if (k >= 0) return [i, k] } return null },
    rough: () => 0.25, hint: '點一盞燈，看那裡有什麼', turnHint: '左右拖動，換下一個地方', empty: '還沒有記下任何地方。跟 HERMES 說去了哪裡、想吃什麼，燈就會亮。',
  }
}
