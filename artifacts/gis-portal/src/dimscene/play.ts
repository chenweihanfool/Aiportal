// 玩樂：群島。旅行、新店、玩過看過的作品各是一座島，島上立著那件事的剪影。島不會漂：位置固定，前排是吃的港口、中間是作品的崖、後面是旅行的山，左右錯開不互相擋。
// 時間看燈火：剛玩回來整座島都亮，餘味退一分就熄幾盞；還沒去的罩在霧裡，日子越近霧越薄。
import type { FoodPlace } from '../foodMap'
import type { Wish } from '../hhiV4Api'
import { groupEvents, starsText, WORK_KINDS, type PlayData, type WorkKind } from '../playView'
import type { Trip } from '../tripsApi'
import { tripStops } from '../tripStopsModel'
import { mapStory } from './atlasmap'
import { iconFor, type IconKey } from './icons'
import { ago, clamp, cut, dayIx, isoAt, LAST, md, sayMd, seaX, spread, type CardLink, type CardRow, type CardView, type Cell, type Ctx, type Say, type Story, type Thing } from './types'

const WORK_ICON: Record<WorkKind, IconKey | null> = { game: 'pad', movie: 'film', series: 'tv', book: 'book', show: 'show', other: null }
const kindLabel = (k: WorkKind | undefined): string => WORK_KINDS.find((x) => x.value === k)?.label ?? '作品'
type Kind = 'trip' | 'food' | 'work' | 'want'
interface Isle { /** 一站一站走的遊記 */ walk?: boolean; kind: Kind; name: string; ix: number | null; /** 起點分數與半衰期：餘味 */ points: number; half: number; cells: Cell[]; card: (at: number, day: number) => { state: string; now: string; nowSub?: string; rows: CardRow[]; link?: { label: string; hash: string }; links?: CardLink[]; trip?: CardView['trip'] }; future: boolean }
const CHIPS: ReadonlyArray<{ key: Kind; label: string; icon: IconKey }> = [{ key: 'trip', label: '旅行', icon: 'hill' }, { key: 'food', label: '吃的', icon: 'meal' }, { key: 'work', label: '作品', icon: 'pad' }, { key: 'want', label: '還沒玩到', icon: 'star' }]
/** 旅行＝山、吃的＝有港口燈火的矮島、作品＝一面平崖 */
const LAND = { trip: 'peaks', food: 'harbour', work: 'mesa' } as const
const pts = (n: number) => String(Math.round(n * 10) / 10)

export function playStory(today: string, play: PlayData | null, trips: readonly Trip[], places: readonly FoodPlace[], wishes: readonly Wish[]): Story {
  const isles: Isle[] = []
  const tripName = new Set<string>()
  for (const t of [...trips].filter((x) => dayIx(x.start, today) > -60).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 6)) {
    tripName.add(t.name)
    const from = dayIx(t.start, today), to = dayIx(t.end, today), future = from > LAST, got = iconFor(t.name)
    // 島上每一站一格剪影：走到哪一站，島就轉到那一面
    const stops = tripStops(t).slice(0, 60), span = `${sayMd(t.start)}${t.end === t.start ? '' : `到 ${sayMd(t.end)}`}`
    // 第一面是整趟的封面，遠看認得出是哪一趟；認不出圖的那一站刻時間，名字旁邊就有
    const cover: Cell = { icon: got.icon, text: cut(t.name, 10), foot: md(t.start), strong: true }
    const cells: Cell[] = stops.length > 0 ? [cover, ...stops.map((x) => { const g = iconFor(x.title); return { icon: g.icon, text: g.icon ? g.text : x.time || cut(x.title, 6), foot: g.icon && x.time ? x.time : md(x.date), strong: true } })] : [cover]
    isles.push({
      kind: future ? 'want' : 'trip', name: t.name, ix: future ? from : Math.min(to, LAST), points: 4 * Math.max(1, to - from + 1), half: 10, cells, future, walk: stops.length > 0,
      card: (at) => ({ state: `${span}${t.area ? `，${t.area}` : ''}`, ...(stops.length > 0 ? { trip: { stops, at: Math.min(at, stops.length) }, links: [{ label: '看完整紀錄', hash: `trips/${encodeURIComponent(t.id)}` }] } : {}), now: stops.length > 0 ? at > 0 && stops[at - 1] ? cut(stops[at - 1]!.title, 60) : t.name : t.summary ? cut(t.summary, 60) : future ? '已經排好，等著出發' : t.name, rows: [], link: { label: '看它在哪裡', hash: 'map' } }),
    })
  }
  const events = groupEvents(play?.events ?? []).filter((e) => e.kind !== 'trip' || !tripName.has(e.title))
  for (const e of events.slice(0, 12)) {
    const p = e.kind === 'food' ? places.find((x) => x.name === e.title) : undefined, ix = dayIx(e.date, today), half = e.halfLife || 5
    const icon: IconKey | null = e.kind === 'work' ? WORK_ICON[e.workKind ?? 'other'] : e.kind === 'food' ? iconFor(`${p?.cuisine ?? ''}${e.title}`).icon ?? (p && p.kind !== 'food' ? null : 'meal') : iconFor(e.title).icon
    const rows: CardRow[] = [{ text: '玩樂點數', foot: `+${pts(e.points)}` }, { text: '餘味每退一半', foot: `${half} 天` }, ...(p?.mustTry.length ? [{ text: '必點', foot: cut(p.mustTry.join('、'), 18) }] : []), ...(p?.why ? [{ text: cut(p.why, 40) }] : [])]
    isles.push({
      kind: e.kind, name: cut(e.title, 12), ix, points: e.points, half, future: false,
      cells: [{ icon, text: cut(e.title, 10), foot: e.kind === 'work' && e.stars ? '★'.repeat(Math.round(e.stars)) : md(e.date), strong: true }],
      card: () => ({ state: `${sayMd(e.date)}，${e.kind === 'work' ? kindLabel(e.workKind) : e.kind === 'food' ? p?.area ?? '新店' : '旅行'}`, now: e.kind === 'work' && e.stars ? starsText(e.stars) : e.kind === 'food' ? (p?.status === 'favorite' ? '已經是愛店' : '去過了') : e.title, rows, ...(e.kind === 'food' ? { link: { label: '看它在哪裡', hash: 'map' } } : e.kind === 'trip' ? { link: { label: '看它在哪裡', hash: 'map' } } : {}) }),
    })
  }
  for (const w of [...wishes].sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999')).slice(0, 5)) {
    const rel = w.releaseDate ? dayIx(w.releaseDate, today) : null
    isles.push({
      kind: 'want', name: cut(w.title, 12), ix: rel, points: 4, half: 5, future: true, cells: [{ icon: WORK_ICON[w.kind], text: cut(w.title, 10), ...(w.releaseDate && rel! > LAST ? { foot: `${md(w.releaseDate)} 上市` } : {}), strong: true }],
      card: (_at, day) => ({ state: `想玩的${kindLabel(w.kind)}`, now: rel === null ? '隨時可以開始' : rel > day ? `還有 ${rel - day} 天上市` : '已經上市了', rows: [...(w.releaseDate ? [{ text: '上市', foot: sayMd(w.releaseDate) }] : []), ...(w.since ? [{ text: '開始想玩', foot: sayMd(w.since) }] : [])] }),
    })
  }
  for (const p of places.filter((x) => x.status === 'want').sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, Math.max(0, Math.min(4, 21 - isles.length)))) {
    const icon = iconFor(`${p.cuisine ?? ''}${p.name}`).icon ?? (p.kind === 'food' ? 'meal' : null)
    isles.push({ kind: 'want', name: cut(p.name, 12), ix: null, points: p.kind === 'food' ? 1 : 0, half: 5, future: true, cells: [{ icon, text: cut(p.name, 10), strong: true }], card: () => ({ state: `${p.kind === 'food' ? '想吃' : '想去'}${p.area ? `，${p.area}` : ''}`, now: p.why ? cut(p.why, 60) : '記下來了，還沒去', rows: p.mustTry.length > 0 ? [{ text: '必點', foot: cut(p.mustTry.join('、'), 18) }] : [], link: { label: '看它在哪裡', hash: 'map' } }) })
  }
  isles.splice(22)
  const wants = isles.filter((x) => x.future)
  // 每座島的固定位置：只看種類與排序，跟今天拖到哪一天無關
  const rows: Record<Kind, { D: number; s: number }> = { food: { D: 8.2, s: 0.8 }, work: { D: 12, s: 0.9 }, trip: { D: 16.5, s: 1.2 }, want: { D: 23, s: 1.05 } }
  const spot = new Map<Isle, { ang: number; D: number; s: number }>()
  const past = isles.filter((x) => !x.future).length
  let been = 0
  ;(Object.keys(rows) as Kind[]).forEach((k, r) => {
    const l = isles.filter((x) => x.kind === k)
    // 去過的三排共用一組左右位置，每座各佔一格；還沒去的在最後面自己一排
    l.forEach((x, i) => { spot.set(x, { ang: k === 'want' ? spread(i, l.length) : spread(been++, past), D: rows[k].D + (i % 2) * (r === 3 && l.length > 4 ? 3.4 : 1), s: rows[k].s }) })
  })
  const things: Thing[] = isles.map((x) => ({ id: `${x.kind}:${x.name}`, name: x.name, shape: 'isle', cells: x.cells, land: LAND[x.kind === 'want' ? x.cells[0]?.icon && ['pad', 'film', 'tv', 'book', 'show'].includes(x.cells[0].icon) ? 'work' : x.points <= 1 ? 'food' : 'trip' : x.kind] }))
  const on = (x: Isle, day: number) => x.future || (x.ix !== null && x.ix <= day)
  const remain = (x: Isle, day: number) => (x.future || x.ix === null ? 0 : x.points * 0.5 ** ((day - x.ix) / x.half))
  const say = (c: Ctx): Say => {
    if (c.pull !== null) {
      const x = isles[c.pull]!
      return { h: x.points >= 4 && !x.name.includes('…') && x.cells[0]!.icon && ['pad', 'film', 'tv', 'book', 'show'].includes(x.cells[0]!.icon) ? `玩過「${cut(x.name, 8)}」，喜歡就多 2 到 4 點餘味` : x.points > 0 ? `去「${cut(x.name, 10)}」，多 ${pts(x.points)} 點餘味` : `去「${cut(x.name, 14)}」`, p: x.points === 1 ? '新店算 1 點，成了愛店算 2 點。' : '玩樂分看的就是這些餘味還剩多少。' }
    }
    const list = isles.filter((x) => on(x, c.day)), chip = CHIPS.find((x) => x.key === c.chip)
    if (chip) {
      const l = list.filter((x) => x.kind === chip.key)
      return { h: l.length === 0 ? `這時候還沒有${chip.label}` : chip.key === 'want' ? `霧裡還有 ${l.length} 座島` : `${chip.label}，${l.length} 座島`, p: l.length > 0 ? `${l.slice(0, 3).map((x) => cut(x.name, 10)).join('、')}${l.length > 3 ? '…' : ''}` : '' }
    }
    const best = list.filter((x) => !x.future).map((x) => ({ x, r: remain(x, c.day) })).sort((a, b) => b.r - a.r), lit = best.filter((x) => x.r >= 0.3), next = wants.filter((x) => x.ix !== null && x.ix > c.day).sort((a, b) => a.ix! - b.ix!)[0]
    const tail = next ? `最近能等的是${cut(next.name, 12)}，還有 ${next.ix! - c.day} 天。` : wants.length > 0 ? `霧裡還有 ${wants.length} 座沒去過的島。` : ''
    return lit.length === 0 ? { h: '島都暗下來了', p: `這陣子沒有留下餘味的體驗。${tail}` } : { h: `「${cut(lit[0]!.x.name, 14)}」的餘味最亮`, p: `還有 ${lit.length} 座島亮著。${tail}` }
  }
  return {
    scene: 'sea', things, turn: 'cells', say, map: mapStory(today, places, trips),
    put: (i, c) => {
      const x = isles[i]!
      if (!on(x, c.day)) return null
      const pulled = c.pull === i, at = spot.get(x)!, base = { x: seaX(at.ang, at.D, c.narrow), y: at.s * 1.05, z: 3 - at.D, s: at.s, first: 0, n: x.cells.length, top: 1.0, zoom: 6.5 * at.s, ...(x.walk ? { aside: 0.34 } : {}) }
      if (x.future) {
        const wait = x.ix === null ? null : x.ix - c.day
        return { ...base, lit: pulled ? 1 : 0.6, fog: pulled ? 0 : wait === null ? 0.9 : 0.35 + 0.55 * clamp(wait / 60, 0, 1), sub: wait === null ? '還沒去' : wait > 0 ? `還有 ${wait} 天` : '可以玩了' }
      }
      const age = c.day - x.ix!, r = remain(x, c.day)
      return { ...base, lit: 0.1 + 0.99 * (1 - 0.5 ** (r / 1.2)), ember: clamp((age - 8) / 40, 0, 0.4), sub: ago(age) }
    },
    chips: CHIPS.filter((k) => isles.some((x) => x.kind === k.key)),
    inChip: (i, chip, day) => (isles[i]!.kind === chip && on(isles[i]!, day) ? 0 : -1),
    canPull: (i) => isles[i]!.future,
    card: (i, at, day) => { const x = isles[i]!, k = x.card(at, day), r = remain(x, day); return { title: x.name, ...k, rows: k.trip ? [] : [...k.rows, ...(x.future ? [] : [{ text: '這天還剩', foot: `${pts(r)} 點餘味` }])] } },
    note: (day) => { const l = isles.filter((x) => !x.future && x.ix === day).map((x) => x.name); return l.length > 0 ? `島上亮起了燈：${cut(l.join('、'), 30)}` : '' },
    rough: () => 0.3, hint: '島上的燈是還剩的餘味，點一座靠近看', turnHint: '左右拖動，一站一站走',
    empty: '海上還沒有島。跟 HERMES 說玩了什麼、去了哪裡，那座島就會亮起燈。',
  }
}
