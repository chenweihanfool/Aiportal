// 可能的想法：還沒點亮的燈。知識庫把你的一個想法和一則心得湊在一起，兩點火光各牽一條線到燈底；你跟 HERMES 說要做，它就點亮升空。
import type { IdeaItem } from '../boardApi'
import { isAccepted, isRetired, type Collision } from '../collide'
import { ideaHash } from '../ideaMap'
import { thingHash } from '../timeRulerModel'
import { ago, cut, dayIx, isoAt, LAST, room, sayMd, spread, type CardLink, type Cell, type Put, type Star, type Story, type Thing } from './types'

const EYE = [0, 1.7, 10] as const, MAX = 14
const dome = (az: number, el: number, r: number) => ({ x: EYE[0] + Math.sin(az) * Math.cos(el) * r, y: EYE[1] + Math.sin(el) * r, z: EYE[2] - Math.cos(az) * Math.cos(el) * r })

export function maybeStory(today: string, cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, ideas: readonly IdeaItem[], want: string | null = null): Story {
  const nameOf = new Map(ideas.map((x) => [x.id, x.title]))
  const all = cards.map((c) => ({ c, born: dayIx(c.resurfaced && c.resurfaced.at > c.since ? c.resurfaced.at : c.since, today), first: dayIx(c.since, today), yes: isAccepted(accepts, c), old: isRetired(c, today) }))
  const rank = (x: (typeof all)[number]) => (x.c.id === want ? -1 : x.yes ? 1 : x.old ? 2 : 0)
  const own = [...all].sort((a, b) => rank(a) - rank(b) || b.born - a.born).slice(0, MAX), wait = own.filter((x) => !x.yes && !x.old)
  const sides = (c: Collision): Array<{ label: string; text: string }> => [
    { label: '可以這樣做', text: c.idea }, { label: '為什麼湊在一起', text: c.why }, { label: '第一步', text: c.step }, { label: '要小心', text: c.risk },
    { label: c.insight.verbatim ? `${c.insight.date ? sayMd(c.insight.date) : ''}你說過` : '你的心得', text: c.insight.quote }, { label: c.kb.name ? `知識庫：${c.kb.name}` : '知識庫', text: c.kb.quote || (c.kb.gap ? '這一塊知識庫還沒有紀錄。' : '') },
  ].filter((s) => s.text)
  const things: Thing[] = own.map(({ c }) => ({ id: c.id, name: cut(c.title, 12), shape: 'lantern', cells: sides(c).map((s, i): Cell => ({ icon: null, text: i === 0 ? cut(c.title, 14) : cut(s.text, 18), foot: i === 0 ? '' : cut(s.label, 7), strong: true })) }))
  const tight = Math.min(1, Math.sqrt(6 / Math.max(1, wait.length)))
  const spot = (i: number, narrow: boolean) => { const x = own[i]!, group = own.filter((y) => rank(y) === rank(x)), a = spread(group.indexOf(x), group.length), az = narrow ? a * 0.19 : 0.17 + a * 0.31, wob = [0, 0.05, -0.02, 0.03][i % 4]!; return x.yes ? { az, el: (narrow ? 0.46 : 0.3) + wob, D: 13, s: 0.42 } : x.old ? { az, el: 0.06 + wob * 0.5, D: 21, s: 0.4 } : { az, el: narrow ? 0.13 + (i % 4) * 0.075 : 0.05 + wob * 1.6 + (tight < 1 ? (i % 3) * 0.1 : 0), D: 8.2 + (i % 3) * 1.6, s: (narrow ? 0.36 : 0.48) * tight } }
  const put = (i: number, c: { day: number; narrow: boolean; sel: number | null }): Put | null => {
    const x = own[i]!
    if (x.first > c.day) return null
    const p = spot(i, c.narrow), d = c.day - x.born
    if (c.sel !== null && c.sel !== i) { const a = spot(c.sel, c.narrow); p.D = Math.max(p.D, a.D * 1.7); if (Math.abs(p.az - a.az) < 0.14) p.az = a.az + (p.az < a.az ? -1 : 1) * 0.17 }
    return { ...dome(p.az, p.el, p.D), s: p.s, lit: x.yes ? 1.05 : x.old ? 0.1 : 0.26, fog: x.old ? 0.6 : 0, ember: x.yes ? 0 : 0.4, first: 0, n: things[i]!.cells.length, sub: x.yes ? '你收下了' : x.old ? '放很久了' : x.c.resurfaced && d < 14 && d >= 0 ? '又想起來' : d < 1 ? '今天湊出來' : `${ago(Math.max(0, d))}湊出來`, top: p.s * 1.45 }
  }
  return room({
    scene: 'sky', things, unit: '盞還沒點亮', wide: '看整片天空', rough: () => 0.12, put,
    count: (day) => wait.filter((x) => x.first <= day).length,
    chips: [{ key: 'wait', label: '還沒點亮', icon: null }, { key: 'yes', label: '收下的', icon: null }, { key: 'old', label: '放很久的', icon: null }].filter((k) => own.some((x) => (x.yes ? 'yes' : x.old ? 'old' : 'wait') === k.key)),
    inChip: (i, chip) => ((own[i]!.yes ? 'yes' : own[i]!.old ? 'old' : 'wait') === chip ? 0 : -1),
    find: (id) => { const i = own.findIndex((x) => x.c.id === id); return i < 0 ? null : [i, 0] },
    say: (c) => { const l = wait.filter((x) => x.first <= c.day), x = l[0]; return x ? { h: `「${cut(x.c.title, 14)}」等著被點亮`, p: cut(x.c.why || x.c.idea, 50) } : { h: '沒有等著點亮的燈', p: own.some((x) => x.yes) ? '湊出來的都收下了。' : '' } },
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = []
      own.forEach((x, i) => {
        const p = put(i, c)
        if (!p) return
        const k = (c.sel === null || c.sel === i ? 1 : 0.2) * (x.old ? 0.35 : 1) * (c.chip && (x.yes ? 'yes' : x.old ? 'old' : 'wait') !== c.chip ? 0.15 : 1), n = stars.length, w = p.s * 1.3
        // 左邊是你的想法、右邊是那則心得，一起牽著這盞燈
        stars.push({ x: p.x, y: p.y - p.s * 1.25, z: p.z, size: 14, lit: 0.6 * k, cool: 0 }, { x: p.x - w, y: p.y - p.s * 2.5, z: p.z, size: 34, lit: 0.95 * k, cool: 0 }, { x: p.x + w, y: p.y - p.s * 2.3, z: p.z, size: 34, lit: 0.95 * k, cool: 0.9 })
        lines.push([n, n + 1], [n, n + 2])
      })
      return { stars, lines, notes: [] }
    },
    card: (i, at, day) => {
      const x = own[i]!, s = sides(x.c)[at] ?? sides(x.c)[0]!, src = nameOf.get(x.c.source)
      const links: CardLink[] = [...(x.yes ? [] : [{ label: '跟 HERMES 說要做', ask: `可能的想法「${x.c.title}」（${x.c.id}）我想收下來做。` }]), { label: '看你的想法', hash: ideaHash(x.c.ideaId ?? x.c.source) }, ...(x.c.insight.id ? [{ label: '看那則心得', hash: thingHash('insight', x.c.insight.id) }] : [])]
      return { title: x.c.title, state: `${sayMd(isoAt(x.first, today))}湊出來的。${src ? `一頭是你的想法「${cut(src, 16)}」，一頭是你的心得。` : ''}`, now: s.text, nowSub: s.label, rows: [], turn: ['下一面', '上一面'], links, ...(day < LAST && x.yes ? { say: '後來你收下了。' } : {}) }
    },
    note: (day) => { const x = own.find((y) => y.first === day); return x ? `湊出來：${cut(x.c.title, 22)}` : '' },
    hint: '點一盞燈，看是哪兩件事湊在一起', turnHint: '左右拖動，把燈紙轉過來看', empty: '現在沒有可能的想法。',
  })
}
