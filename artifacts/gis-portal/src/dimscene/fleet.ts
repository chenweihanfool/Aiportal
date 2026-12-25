// 案件桌：一件案子一艘船。最近有事的開到眼前，一陣子沒動就往外漂；結案的收起燈，泊在岸邊。人也在這片海上，提著燈：越久沒一起做事就越遠。
import type { GraphIndex } from '../graphInsights'
import { caseDomain, caseNowSentence, entityNowSentence, isClosed, topicsForCase, type StatusOverrides } from '../dossierDeskModel'
import { relatedRanked } from '../dossier'
import type { Topic } from '../knowledgeViewModel'
import { thingHash } from '../timeRulerModel'
import { crewHash } from './crew'
import { iconFor } from './icons'
import { isSelf } from '../selfModel'
import { ago, clamp, cut, dayIx, isoAt, md, room, sayMd, seaX, spread, type CardLink, type CardRow, type Story, type Thing } from './types'

const OPEN = 15, DONE = 5, FOLK = 18, SAILS = 16
const DOMAIN = { work: '公務', life: '生活', system: '系統' } as const
interface Hull { name: string; events: Array<{ id: string; title: string; ix: number }>; total: number; closed: boolean; domain: keyof typeof DOMAIN | null }

export function deskStory(today: string, g: GraphIndex | null, topics: readonly Topic[], states: StatusOverrides): Story {
  const pull = (ids: Iterable<string>) => [...new Set(ids)].flatMap((id) => { const e = g!.eventById.get(id), ix = e ? dayIx(e.date || 'x', today) : NaN; return e && Number.isFinite(ix) ? [{ id: e.id, title: e.title, ix }] : [] }).sort((a, b) => b.ix - a.ix)
  const last = (h: Hull) => h.events[0]?.ix ?? -9999
  const make = (kind: 'case' | 'person', hulls: readonly Hull[]): Story => {
    const boat = kind === 'case', most = Math.max(1, ...hulls.map((h) => h.total))
    const things: Thing[] = hulls.map((h) => ({ id: `${kind}:${h.name}`, name: cut(h.name, 12), shape: boat ? 'boat' : 'lantern', cells: h.events.slice(0, SAILS).map((e) => { const k = iconFor(e.title); return { icon: k.icon, text: k.icon ? k.text : cut(e.title, 14), foot: md(isoAt(e.ix, today)), strong: true } }) }))
    const seen = (h: Hull, day: number) => h.events.slice(0, SAILS).filter((e) => e.ix <= day), ashore = (h: Hull, day: number) => h.closed && day >= last(h)
    const chips = boat ? (['work', 'life', 'system'] as const).filter((d) => hulls.some((h) => h.domain === d)).map((d) => ({ key: d, label: DOMAIN[d], icon: null })) : []
    return room({
      things, chips: chips.length > 1 ? chips : [], wide: '看整片海', unit: boat ? '件還在跑' : '個人', rough: () => 0.3,
      inChip: (i, chip) => (hulls[i]!.domain === chip ? 0 : -1),
      count: (day) => (boat ? hulls.filter((h) => seen(h, day).length > 0 && !ashore(h, day) && day - seen(h, day)[0]!.ix <= 60).length : hulls.filter((h) => seen(h, day).length > 0).length),
      find: (id) => { const i = things.findIndex((t) => t.id === id); return i < 0 ? null : [i, 0] },
      put: (i, c) => {
        const h = hulls[i]!, l = seen(h, c.day)
        if (l.length === 0) return null
        const d = c.day - l[0]!.ix, a = spread(i, hulls.length), base = { first: Math.min(SAILS, h.events.length) - l.length, n: l.length, top: boat ? 0.95 : 0.75, zoom: boat ? 4.7 : 4 }
        if (boat && ashore(h, c.day)) return { ...base, x: seaX(0.95 - (hulls.filter((q) => ashore(q, c.day)).indexOf(h)) * (c.narrow ? 0.5 : 0.36), 2.3, c.narrow), y: 0.5, z: 0.7, s: c.narrow ? 0.2 : 0.24, lit: 0.12, ember: 0.3, tilt: 0.05, top: 0.62, sub: '結案，靠岸了' }
        const D = 5.4 + 17 * (1 - Math.exp(-d / 26)) + (i % (hulls.length > 9 ? 5 : 3)) * 1.1
        return { ...base, x: seaX(a, D, c.narrow), y: boat ? 0.98 : 1.05, z: 3 - D, s: (boat ? 0.5 + 0.28 * Math.sqrt(h.total / most) : 0.42) * (hulls.length > 9 ? 0.78 : 1), lit: 0.4 + 0.65 * 0.5 ** (d / 18), ember: clamp((d - 20) / 60, 0, 0.8), fog: d > 90 ? 0.4 : 0, sub: d < 1 ? '今天有事' : `${ago(d)}有事`, late: boat && d > 60 }
      },
      say: (c) => {
        const l = hulls.filter((h) => seen(h, c.day).length > 0 && !(boat && ashore(h, c.day)) && (!c.chip || h.domain === c.chip)).map((h) => ({ h, d: c.day - seen(h, c.day)[0]!.ix })).sort((a, b) => a.d - b.d), x = l[0], cold = l.filter((q) => q.d > 60)
        if (!x) return { h: '那時海上沒有船', p: '' }
        const near = l.filter((q) => q.d <= 7).length
        return boat ? { h: near > 0 ? `這一週有 ${near} 件案子在動` : `最近在動的是「${cut(x.h.name, 9)}」`, p: `最新：${cut(seen(x.h, c.day)[0]!.title, 24)}。${cold.length > 0 ? `${cold.length} 件超過兩個月沒動，漂遠了。` : ''}` } : { h: `最近一起做事的是${cut(x.h.name, 9)}`, p: `${cut(seen(x.h, c.day)[0]!.title, 26)}，${ago(x.d)}。` }
      },
      card: (i, at, day) => {
        const h = hulls[i]!, l = seen(h, day), e = l[at], folk = relatedRanked(g!, kind, h.name, 40).filter((r) => r.kind === (boat ? 'person' : 'case') && !isSelf(r.name)).slice(0, 3), know = boat ? topicsForCase([...topics], h.name, 2) : []
        const facts: CardRow[] = [...(folk.length > 0 ? [{ text: boat ? '一起做的人' : '一起的案子', foot: folk.map((r) => cut(r.name, 10)).join('、') }] : []), ...(know.length > 0 ? [{ text: '用得到的知識', foot: know.map((k) => cut(k.topic.name, 12)).join('、') }] : [])]
        const links: CardLink[] = [{ label: boat ? '看誰在船上' : '看常一起的人', hash: crewHash(kind, h.name) }, ...(e ? [{ label: '看這件事', hash: thingHash('event', e.id) }] : []), ...know.slice(0, 1).map((k) => ({ label: `翻「${cut(k.topic.name, 8)}」`, hash: `#knowledge/${encodeURIComponent(k.topic.id)}` })), ...(boat && !h.closed && day - (l[0]?.ix ?? day) > 30 ? [{ label: '跟 HERMES 說結案了', ask: `案件「${h.name}」已經結案，請更新。` }] : [])]
        return { title: h.name, state: cut(boat ? caseNowSentence(g!, h.name) : entityNowSentence(g!, 'person', h.name), 60), ...(e ? { now: e.title, nowSub: sayMd(isoAt(e.ix, today)) } : {}), facts, rows: l.map((q): CardRow => ({ text: cut(q.title, 24), foot: md(isoAt(q.ix, today)), ix: q.ix })), link: { label: boat ? '走進這件案子' : '走進跟他的事', hash: thingHash(kind, h.name) }, links }
      },
      note: (day) => { const l = hulls.flatMap((h) => h.events.filter((e) => e.ix === day)); return l[0] ? `${cut(l[0].title, 26)}${l.length > 1 ? `，還有 ${l.length - 1} 件` : ''}` : '' },
      hint: boat ? '點一艘船，看帆上寫的事' : '點一盞燈，看一起做過的事', turnHint: '左右拖動，看更早的事', empty: boat ? '海上沒有船：還沒有案件。' : '還沒有寫到誰。',
    })
  }
  const cases = g ? [...g.caseEvents.keys()].map((name): Hull => { const ev = pull(g.caseEvents.get(name) ?? []); return { name, events: ev, total: ev.length, closed: isClosed(g, name, states), domain: caseDomain(g, name) } }).filter((h) => h.events.length > 0).sort((a, b) => last(b) - last(a)) : []
  const folk = g ? [...g.personEvents.keys()].filter((n) => !isSelf(n)).map((name): Hull => { const ev = pull(g.personEvents.get(name) ?? []); return { name, events: ev, total: ev.length, closed: false, domain: null } }).filter((h) => h.events.length > 0).sort((a, b) => last(b) - last(a)).slice(0, FOLK) : []
  const main = make('case', [...cases.filter((h) => !h.closed).slice(0, OPEN), ...cases.filter((h) => h.closed).slice(0, DONE)]), people = make('person', folk)
  return folk.length > 0 ? { ...main, views: [{ key: 'case', label: '案件', story: main }, { key: 'person', label: '人', story: people }] } : main
}
