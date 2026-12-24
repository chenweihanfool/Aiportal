// 想法庫：放天燈。一個想法一盞燈，冒出來那天升空；一陣子沒提就越飄越高、越遠、越暗，再提起又飄回來。正在做的最大、離你最近。
// 做完的變成天上的暖星，收起來的是冷星。燈紙轉過來是「為什麼冒出來」，再轉是它接到哪個想法，那一盞會靠過來。
import type { IdeaItem } from '../boardApi'
import { isAccepted, isRetired, type Collision } from '../collide'
import { buildGraph, ideaHash, KIND_LABEL, type IdeaMapData, type LinkVerdict, type MapLink } from '../ideaMap'
import { categoryCounts, stageOf } from '../ideasView'
import { thingHash } from '../timeRulerModel'
import { iconFor } from './icons'
import { ago, clamp, cut, dayIx, hash, isoAt, keep, LAST, md, sayMd, spread, type CardRow, type Cell, type Ctx, type Put, type Say, type SkyNote, type Star, type Story, type Thing } from './types'

const EYE = [0, 1.7, 10] as const, R = 30, MAX_LAMPS = 12, MAX_PAST = 5, MAX_MAYBE = 2, MAX_STARS = 60, MAX_KIN = 4
const dome = (az: number, el: number, r: number): [number, number, number] => [EYE[0] + Math.sin(az) * Math.cos(el) * r, EYE[1] + Math.sin(el) * r, EYE[2] - Math.cos(az) * Math.cos(el) * r]
const KIN: Record<MapLink['kind'], readonly [string, string]> = { grow: ['接著長出', '從這裡長出來'], fork: ['分岔出', '從這裡分岔'], replace: ['改走', '取代了'], merge: ['併進', '吸收了'], echo: ['呼應', '呼應'] }

interface Kin { id: string; word: string; text: string }
interface Lamp { kind: 'lamp'; it: IdeaItem; born: number; hits: number[]; doing: number | null; /** 哪天做完或收起來；那天起它是星星，不是燈 */ shut: number | null; kin: Kin[] }
interface Maybe { kind: 'maybe'; c: Collision; born: number }
interface Group { kind: 'done' | 'far' | 'shut'; name: string; az: number; el: number; wide: number; list: Array<{ it: IdeaItem; ix: number; du: number; dv: number }> }
type One = Lamp | Maybe | Group

export function ideasStory(today: string, raw: readonly IdeaItem[], map: IdeaMapData | null, cards: readonly Collision[], links: ReadonlyMap<string, LinkVerdict>, accepts: ReadonlyMap<string, boolean>, want: string | null = null): Story {
  const ideas = raw.filter((x) => typeof x.title === 'string' && typeof x.bornAt === 'string' && dayIx(x.bornAt, today) <= LAST)
  const g = buildGraph(ideas, map, links)
  const ixOf = (d: string | undefined | null): number | null => { const n = d ? dayIx(d, today) : NaN; return Number.isFinite(n) ? n : null }
  const born = (x: IdeaItem) => dayIx(g.byId.get(x.id)?.day ?? x.bornAt, today)
  const last = (x: IdeaItem) => Math.max(born(x), ixOf(x.lastMentioned) ?? -9999)
  const turned = (x: IdeaItem, to: readonly string[]) => ixOf([...(x.history ?? [])].reverse().find((h) => to.includes(h.status))?.at) ?? last(x)
  const kinOf = (x: IdeaItem): Kin[] => {
    const n = g.byId.get(x.id)
    return !n ? [] : [...n.out.map((l) => ({ id: l.b, word: KIN[l.kind][0], text: l.text })), ...n.in.map((l) => ({ id: l.a, word: KIN[l.kind][1], text: l.text })), ...n.echo.map((l) => ({ id: l.a === x.id ? l.b : l.a, word: KIND_LABEL.echo, text: l.text }))].slice(0, MAX_KIN)
  }
  const open = ideas.filter((x) => stageOf(x.status) === 'candidate' && !x.mergedInto).sort((a, b) => Number(b.id === want) - Number(a.id === want) || Number(b.status === 'doing') - Number(a.status === 'doing') || last(b) - last(a) || a.id.localeCompare(b.id))
  const closed = (x: IdeaItem) => (stageOf(x.status) === 'candidate' ? null : turned(x, x.status === 'done' ? ['done'] : ['shelved', 'dropped', 'absorbed']))
  // 這九十天裡做完或收起來的，在那之前也是一盞燈：拖回過去看得到它還在天上
  const past = ideas.filter((x) => (closed(x) ?? -1) > 0 && born(x) < closed(x)!).sort((a, b) => Number(b.status === 'done') - Number(a.status === 'done') || (closed(b)! - born(b)) - (closed(a)! - born(a))).slice(0, MAX_PAST)
  const all: One[] = [...open.slice(0, MAX_LAMPS), ...past].map((it): Lamp => ({ kind: 'lamp', it, born: born(it), hits: [...new Set([born(it), last(it), ...(it.days ?? []).map((d) => ixOf(d) ?? -9999)])].filter((n) => n >= born(it) && n <= LAST).sort((a, b) => a - b), doing: it.status === 'doing' || (it.history ?? []).some((h) => h.status === 'doing') ? turned(it, ['doing']) : null, shut: closed(it), kin: kinOf(it) }))
  for (const c of cards.filter((x) => !isAccepted(accepts, x) && !isRetired(x, today)).sort((a, b) => b.since.localeCompare(a.since)).slice(0, MAX_MAYBE)) all.push({ kind: 'maybe', c, born: dayIx(c.since, today) })
  const group = (kind: Group['kind'], name: string, az: number, el: number, wide: number, list: readonly IdeaItem[], when: (x: IdeaItem) => number) => {
    if (list.length > 0) all.push({ kind, name, az, el, wide, list: list.map((it) => ({ it, ix: when(it), du: (hash(it.id) - 0.5) * wide, dv: (hash(`${it.id}v`) - 0.5) * wide * 0.2 })).sort((a, b) => b.ix - a.ix).slice(0, MAX_STARS) })
  }
  group('done', '做完的', 0.02, 0.5, 0.34, ideas.filter((x) => x.status === 'done'), (x) => turned(x, ['done']))
  group('far', '飄到天邊的', 0.2, 0.02, 0.6, open.slice(MAX_LAMPS), born)
  group('shut', '收起來的', 0.42, 0.5, 0.2, ideas.filter((x) => stageOf(x.status) === 'archived'), (x) => turned(x, ['shelved', 'dropped', 'absorbed']))

  const upNow = (x: Lamp, day: number) => x.born <= day && (x.shut === null || day < x.shut)
  const lamps = all.filter((x): x is Lamp => x.kind === 'lamp'), hung = all.filter((x) => (x.kind === 'lamp' && x.shut === null) || x.kind === 'maybe'), gone = lamps.filter((x) => x.shut !== null)
  const cellOf = (text: string, foot: string): Cell => { const k = iconFor(text); return { icon: k.icon, text: k.icon ? k.text : cut(text, 12), foot, strong: true } }
  const things: Thing[] = all.map((x) => {
    if (x.kind === 'maybe') return { id: x.c.id, name: cut(x.c.title, 12), shape: 'lantern', cells: [{ ...cellOf(x.c.title, '還沒點亮'), strong: false }] }
    if (x.kind !== 'lamp') return { id: x.kind, name: x.name, shape: 'star', cells: [] }
    return { id: x.it.id, name: cut(x.it.title, 12), shape: 'lantern', cells: [cellOf(x.it.title, md(isoAt(x.born, today))), ...(x.it.why ? [{ icon: null, text: cut(x.it.why, 16), strong: true }] : []), ...x.kin.map((k) => cellOf(g.byId.get(k.id)!.idea.title, k.word))] }
  })
  /** 燈紙第幾面：0 題目、有原因就是 1、後面是連到的想法 */
  const kinAt = (x: Lamp, at: number): Kin | undefined => x.kin[at - 1 - (x.it.why ? 1 : 0)]
  const since = (x: Lamp, day: number): number => day - (x.hits.filter((h) => h <= day).pop() ?? x.born)
  const near = (x: Lamp, day: number) => x.doing !== null && x.doing <= day
  const seen = (x: Group, day: number) => x.list.filter((q) => q.ix <= day)
  const catOk = (it: IdeaItem, chip: string | null) => chip === null || (it.category ?? '未分類') === chip

  const spot = (i: number, c: Ctx): { az: number; el: number; D: number; s: number } => {
    const x = all[i]!, row: readonly One[] = hung.includes(x) ? hung : gone, a = spread(row.indexOf(x), row.length) * (row === gone ? 0.82 : 1), az = c.narrow ? a * 0.17 : 0.17 + a * 0.33, slot = Math.round(((a + 1) / 2) * (row.length - 1)), wob = [-0.5, 0.4, 0, 0.5, -0.2][slot % 5]!
    if (x.kind === 'maybe') return { az, el: 0.03 + wob * 0.03, D: 13, s: 0.36 }
    const l = x as Lamp, focus = near(l, c.day), D = (focus ? 6.6 : 8.8) + (focus ? 3 : 15) * (1 - Math.exp(-since(l, c.day) / 26))
    return { az, el: (c.narrow ? (focus ? 0.2 : 0.17) : 0.13) + (c.narrow ? 0.17 : 0.25) * clamp((D - 6.6) / 17, 0, 1) + wob * (focus ? 0.06 : 0.19), D, s: focus ? 0.46 : 0.4 }
  }
  const mates = (i: number, at: number): Array<[number, number]> => {
    const x = all[i]!, k = x.kind === 'lamp' ? kinAt(x, at) : undefined, m = k ? all.findIndex((y) => y.kind === 'lamp' && y.it.id === k.id) : -1
    return m < 0 ? [] : [[m, 0]]
  }
  const put = (i: number, c: Ctx): Put | null => {
    const x = all[i]!
    if (x.kind !== 'lamp' && x.kind !== 'maybe') {
      const l = seen(x, c.day)
      if (l.length === 0) return null
      // 天邊的名字寫在左邊空的海面上，不壓到近的燈
      const [px, py, pz] = dome((x.kind === 'far' ? 0.02 : x.az) * (c.narrow ? 0.4 : 1), x.el * (c.narrow ? 0.9 : 1), R)
      return { x: px, y: py, z: pz, s: 2, lit: 0, first: x.list.length - l.length, n: l.length, sub: `${l.length} 個`, top: x.kind === 'far' ? 0.2 : 2.2 }
    }
    if (x.kind === 'lamp' ? !upNow(x, c.day) : x.born > c.day) return null
    const p = spot(i, c)
    if (c.sel !== null && c.sel !== i && ['lamp', 'maybe'].includes(all[c.sel]!.kind)) {
      const a = spot(c.sel, c), wide = (a.s * 1.75) / a.D
      if (mates(c.sel, c.at).some(([m]) => m === i)) { p.D = a.D * 1.12; p.az = a.az - wide * (c.narrow ? 0.62 : 1.25); p.el = a.el + wide * (c.narrow ? 1.15 : 0.25); p.s = a.s } else {
        // 其他的退到後面、往兩旁讓，不擋正在看的這盞
        p.D = Math.max(p.D, a.D * 1.6)
        if (Math.abs(p.az - a.az) < wide * 2.2) p.az = a.az + (p.az < a.az ? -1 : 1) * wide * 2.6
      }
    }
    const [px, py, pz] = dome(p.az, p.el, p.D), top = p.s * 1.45
    if (x.kind === 'maybe') return { x: px, y: py, z: pz, s: p.s, lit: 0.12, fog: 0.7, first: 0, n: 1, sub: '還沒點亮', top }
    const d = since(x, c.day), focus = near(x, c.day)
    return { x: px, y: py, z: pz, s: p.s, lit: focus ? 1.05 : 0.3 + 0.7 * 0.5 ** (d / 18), ember: focus ? 0 : clamp((d - 14) / 50, 0, 0.85), first: 0, n: things[i]!.cells.length, sub: focus ? '正在做' : d < 1 ? '今天提到' : `${ago(d)}提到`, late: d > 45, top }
  }
  const chips = categoryCounts(open.slice(0, MAX_LAMPS)).slice(0, 6).map(([k]) => ({ key: k, label: k, icon: null }))
  const alive = (day: number) => ideas.filter((x) => born(x) <= day && !x.mergedInto && (closed(x) ?? Infinity) > day).length
  const say = (c: Ctx): Say => {
    const l = lamps.filter((x) => upNow(x, c.day) && catOk(x.it, c.chip)).sort((a, b) => since(a, c.day) - since(b, c.day))
    const done = all.find((x): x is Group => x.kind === 'done'), stars = done ? seen(done, c.day).filter((x) => catOk(x.it, c.chip)).length : 0
    if (l.length === 0) return { h: c.chip ? `那時還沒有${c.chip}的燈` : alive(c.day) > 0 ? '那時的燈都飄遠了' : '天上還沒有燈', p: '' }
    if (c.chip) return { h: `${c.chip}有 ${l.length} 盞燈`, p: `最近提到「${cut(l[0]!.it.title, 18)}」。${stars > 0 ? `做完 ${stars} 個，已經變成星星。` : ''}` }
    const own = l.filter((x) => near(x, c.day)), far = l[l.length - 1]!, d = since(far, c.day)
    return { h: own.length > 0 ? `正在做的 ${own.length} 個離你最近` : `「${keep(cut(l[0]!.it.title, 10))}」離你最近`, p: `${d > 13 ? `「${cut(far.it.title, 14)}」${d} 天沒提，快飄出視線了。` : '每一盞最近都提過。'}${stars > 0 ? `做完 ${stars} 個，已經變成星星。` : ''}` }
  }
  return {
    scene: 'sky', things, chips, turn: 'cells', put, say, mates: (i, at) => mates(i, at), count: alive, unit: '個想法還亮著', wide: '看整片天空', nameOf: (id) => g.byId.get(id)?.idea.title,
    inChip: (i, chip, day) => { const x = all[i]!; return x.kind === 'maybe' ? -1 : x.kind === 'lamp' ? (catOk(x.it, chip) ? 0 : -1) : seen(x, day).findIndex((q) => catOk(q.it, chip)) },
    find: (id) => { for (const [i, x] of all.entries()) { if (x.kind === 'lamp' ? x.shut === null && x.it.id === id : x.kind === 'maybe' && x.c.id === id) return [i, 0]; if (x.kind !== 'lamp' && x.kind !== 'maybe') { const k = x.list.findIndex((q) => q.it.id === id); if (k >= 0) return [i, k] } } return null },
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = [], notes: SkyNote[] = [], at = new Map<string, number>()
      const dim = (own: boolean) => (c.sel === null ? 1 : own ? 1 : 0.3)
      all.forEach((x, i) => {
        if (x.kind === 'maybe') return
        if (x.kind === 'lamp') {
          const p = put(i, c)
          if (!p) return
          // 燈底下一點火光：有關聯的燈用光絲牽著
          at.set(x.it.id, stars.length); stars.push({ x: p.x, y: p.y - p.s * 1.25, z: p.z, size: 16, lit: 0.45 * p.lit * dim(c.sel === i) * (catOk(x.it, c.chip) ? 1 : 0.1), cool: 0 }); return
        }
        const l = seen(x, c.day), on = c.sel === i
        l.forEach((q, k) => {
          const [px, py, pz] = dome((x.az + q.du) * (c.narrow ? 0.4 : 1), (x.el + q.dv) * (c.narrow ? 0.9 : 1), R), hot = on && k === c.at, fresh = 0.5 ** (Math.max(0, c.day - q.ix) / 24)
          at.set(q.it.id, stars.length)
          stars.push({ x: px, y: py, z: pz, size: (x.kind === 'done' ? 58 + 34 * fresh : x.kind === 'far' ? 26 : 34) * (hot ? 1.5 : 1), lit: ((x.kind === 'done' ? 0.8 + 0.7 * fresh : 0.4) + (hot ? 0.9 : 0)) * dim(on) * (catOk(q.it, c.chip) ? 1 : 0.12), cool: x.kind === 'shut' ? 1 : 0, ...(catOk(q.it, c.chip) ? { of: [i, k] as const } : {}) })
          if (on && Math.abs(k - c.at) < 9) notes.push({ id: k, text: cut(q.it.title, hot ? 22 : 12), x: px, y: py, z: pz })
        })
      })
      for (const n of g.nodes) for (const l of [...n.out, ...n.echo.filter((e) => e.a === n.id)]) { const a = at.get(l.a), b = at.get(l.b); if (a !== undefined && b !== undefined) lines.push([a, b]) }
      notes.sort((a, b) => Math.abs(a.id - c.at) - Math.abs(b.id - c.at))
      return { stars, lines, notes }
    },
    card: (i, at, day) => {
      const x = all[i]!
      if (x.kind === 'maybe') return { title: x.c.title, state: '知識庫把兩件事湊在一起，看到的一個可能。', now: x.c.idea || x.c.why, ...(x.c.idea && x.c.why ? { say: x.c.why } : {}), rows: [], link: { label: '看這張卡', hash: `#ideas/maybe/${x.c.id}` } }
      if (x.kind !== 'lamp') {
        const l = seen(x, day), q = l[at], verb = x.kind === 'done' ? '做完' : x.kind === 'far' ? '冒出來' : '收起來'
        return {
          title: x.name, state: x.kind === 'done' ? `${l.length} 個想法做完了，每個是一顆星。` : x.kind === 'far' ? `${l.length} 個很久沒提的想法，只剩天邊的光點。` : `${l.length} 個收起來或併進別的想法。`,
          ...(q ? { now: q.it.title, nowSub: `${sayMd(isoAt(q.ix, today))}${verb}`, ...(q.it.why ? { say: cut(q.it.why, 90) } : {}), link: { label: '看它的來龍去脈', hash: thingHash('idea', q.it.id) } } : {}),
          rows: l.map((y): CardRow => ({ text: cut(y.it.title, 24), foot: md(isoAt(y.ix, today)), ix: y.ix })), turn: ['更早', '更近'],
        }
      }
      const d = since(x, day), k = kinAt(x, at), other = k ? g.byId.get(k.id)!.idea : null, n = x.hits.filter((h) => h <= day).length
      const state = `${near(x, day) ? '正在做。' : ''}${sayMd(isoAt(x.born, today))}冒出來，${d < 1 ? '今天又提到' : `${d} 天沒再提`}${n > 1 ? `，前後提過 ${Math.max(n, day === LAST ? x.it.mentions || 0 : 0)} 次` : ''}。`
      if (k && other) return { title: x.it.title, state, now: `${k.word}「${other.title}」`, ...(k.text ? { nowSub: k.text } : {}), rows: [], turn: ['下一面', '上一面'], link: { label: '去看那一個', hash: ideaHash(other.id) } }
      const facts: CardRow[] = [...(x.it.category ? [{ text: '類別', foot: x.it.category }] : []), ...(x.it.value ? [{ text: '價值', foot: `${x.it.value} / 5` }] : []), ...(x.it.effort ? [{ text: '要花的力氣', foot: `${x.it.effort} / 5` }] : []), ...(x.kin.length > 0 ? [{ text: '牽著', foot: `${x.kin.length} 個想法` }] : [])]
      return { title: x.it.title, state, ...(x.it.why ? { now: x.it.why } : {}), facts, rows: [], turn: x.kin.length > 0 && ['下一面', '上一面'], link: { label: '看它的來龍去脈', hash: thingHash('idea', x.it.id) } }
    },
    note: (day) => {
      const up = ideas.filter((x) => born(x) === day), done = ideas.filter((x) => x.status === 'done' && turned(x, ['done']) === day)
      return [...(done.length > 0 ? [`做完，變成星星：${cut(done[0]!.title, 18)}`] : []), ...(up.length > 0 ? [`放上天：${cut(up[0]!.title, 18)}${up.length > 1 ? `，還有 ${up.length - 1} 個` : ''}`] : [])].join('；')
    },
    rough: () => 0.12, hint: '左右拖著環顧，點一盞燈看它為什麼冒出來', turnHint: '左右拖動，把燈紙轉過來看',
    empty: '還沒有想法。跟 HERMES 說你想到什麼，天上就會多一盞燈。',
  }
}
