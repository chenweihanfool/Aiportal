// 人生觀＝燈塔、判準＝石柱。兩者都不會動：撐著它的心得越多、改過越多次就越高；最近還在想的比較亮。往回拖時間，就看它一層層蓋起來。
import type { LifeViewsPayload } from '../lifeViewModel'
import type { PrinciplePayload } from '../principleModel'
import { thingHash } from '../timeRulerModel'
import { cut, dayIx, idDay, isoAt, room, sayMd, seaX, type CardLink, type Cell, type Put, type Star, type Story, type Thing } from './types'

/** 塔或石柱的一面 */
interface Side { label: string; text: string; sub?: string; ev?: readonly string[]; /** 哪天寫上去的 */ ix: number; ask?: string }
interface Guide { id: string; name: string; note: string; born: number; ev: string[]; evAt: number[]; rounds: number[]; sides: Side[]; /** 還不成形：矮、在霧裡 */ thin?: boolean }
interface Words { shape: 'tower' | 'stone'; one: string; many: string; empty: string; hint: string; wide: string; unit: string }

const when = (ev: readonly string[], today: string, or: number): number[] => ev.map((e) => idDay(e, today) ?? or)

function guideStory(today: string, all: readonly Guide[], w: Words): Story {
  const real = all.filter((g) => !g.thin), most = Math.max(1, ...real.map((g) => g.ev.length))
  const things: Thing[] = all.map((g) => ({ id: g.id, name: cut(g.name, 12), shape: g.thin ? 'stone' : w.shape, cells: g.sides.map((s, i): Cell => ({ icon: null, text: i === 0 ? cut(g.name, 8) : cut(s.text, 14), foot: i === 0 ? '' : s.label, strong: true })) }))
  const known = (g: Guide, day: number) => g.evAt.filter((d) => d <= day).length
  const last = (g: Guide, day: number) => Math.max(g.born, ...g.evAt.filter((d) => d <= day), ...g.rounds.filter((d) => d <= day))
  const up = (g: Guide, day: number) => (g.thin ? 0.5 : 1.1 + (w.shape === 'tower' ? 2.1 : 1.5) * Math.sqrt(known(g, day) / most) + 0.22 * Math.min(4, g.rounds.filter((d) => d <= day).length - 1))
  const spot = (i: number, narrow: boolean): { x: number; z: number; s: number } => {
    const g = all[i]!, own = g.thin ? all.filter((x) => x.thin) : real, n = own.indexOf(g), row = narrow ? n % 3 : n % 2, D = g.thin ? (narrow ? 7 : 5.4) : (narrow ? 11 : 9.5) + row * (narrow ? 5.5 : 4.8)
    return { x: seaX(g.thin ? (narrow ? -0.9 + n * 0.6 : (2 * n + 1) / Math.max(1, real.length - 1) - 1) : own.length < 2 ? 0 : (n / (own.length - 1)) * 2 - 1, D, narrow) * (narrow ? 0.92 : 1), z: 3 - D, s: g.thin ? 0.42 : w.shape === 'tower' ? 1.02 : 0.86 }
  }
  const put = (i: number, c: { day: number; narrow: boolean }): Put | null => {
    const g = all[i]!
    if (g.born > c.day) return null
    const { x, z, s } = spot(i, c.narrow), top = up(g, c.day), d = c.day - last(g, c.day), n = known(g, c.day), shown = g.sides.filter((q) => q.ix <= c.day).length
    return { x, y: top - 3.2, z, s, tall: 3.2, lit: g.thin ? 0.3 : 0.45 + 0.65 * 0.5 ** (d / 30), fog: g.thin ? 0.6 : 0, first: 0, n: Math.max(1, shown), sub: g.thin ? '還沒成形' : `${n} 則心得撐著`, top: 3.2 + (w.shape === 'tower' && !g.thin ? 0.5 : 0.12), zoom: w.shape === 'tower' && !g.thin ? 8.5 : 5.6 }
  }
  const tip = (i: number, c: { day: number; narrow: boolean }) => { const p = put(i, c); return p && { x: p.x, y: p.y + 3.2 + (w.shape === 'tower' ? 0.24 : 0.05), z: p.z } }
  return room({
    things, put, rough: () => 0.2, ...(w.shape === 'tower' ? { beam: () => 0.6 } : {}), hint: w.hint, turnHint: '左右拖動，轉到另一面', empty: w.empty, wide: w.wide, unit: w.unit,
    count: (day) => real.filter((g) => g.born <= day).length,
    find: (id) => { const i = all.findIndex((g) => g.id === id); return i < 0 ? null : [i, 0] },
    say: (c) => {
      const l = real.filter((g) => g.born <= c.day)
      if (l.length === 0) return { h: `那時還沒有${w.one}`, p: '' }
      const tall = [...l].sort((a, b) => known(b, c.day) - known(a, c.day))[0]!, fresh = [...l].sort((a, b) => last(b, c.day) - last(a, c.day))[0]!, d = c.day - last(fresh, c.day)
      return { h: `「${cut(tall.name, 10)}」${w.many}`, p: `有 ${known(tall, c.day)} 則心得撐著它。${fresh === tall ? '' : `最近還在想的是「${cut(fresh.name, 10)}」${d > 0 ? `，${d} 天前` : ''}。`}` }
    },
    // 共用同一則心得的，塔頂之間牽一條光
    sky: (c) => {
      const stars: Star[] = [], at = new Map<number, number>(), lines: Array<[number, number]> = []
      all.forEach((g, i) => { const t = g.thin ? null : tip(i, c); if (!t) return; const p = put(i, c)!; at.set(i, stars.length); stars.push({ ...t, size: w.shape === 'tower' ? 54 : 20, lit: p.lit * (c.sel === null || c.sel === i ? 0.8 : 0.25), cool: 0 }) })
      if (c.sel === null) for (const [i, a] of at) for (const [j, b] of at) if (i < j && all[i]!.ev.some((e) => all[j]!.ev.includes(e))) lines.push([a, b])
      return { stars, lines, notes: [] }
    },
    card: (i, at, day) => {
      const g = all[i]!, s = g.sides[at] ?? g.sides[0]!, kin = real.filter((x) => x !== g && x.born <= day).map((x) => ({ x, n: x.ev.filter((e) => g.ev.includes(e)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]
      const links: CardLink[] = [...(s.ev?.[0] ? [{ label: '看是哪則心得', hash: thingHash('insight', s.ev[s.ev.length - 1]!) }] : []), { label: '跟 HERMES 聊這句', ask: s.ask ?? `關於我的${w.one}「${g.name}」寫著「${s.text}」，我想說：` }]
      return { title: g.name, state: `${g.note ? `${g.note}。` : ''}${g.born > 0 ? `${sayMd(isoAt(g.born, today))}立下，` : ''}${known(g, day)} 則心得撐著它。`, now: s.text, nowSub: [s.label, s.sub].filter(Boolean).join('：'), ...(kin && at === 0 ? { say: `跟「${kin.x.name}」有 ${kin.n} 則心得是共用的。` } : {}), rows: [], turn: ['下一面', '上一面'], links }
    },
    note: (day) => { const g = real.find((x) => x.rounds.includes(day)); return !g ? '' : `${g.born === day ? '立下' : '修過'}「${cut(g.name, 14)}」` },
  })
}

export function viewsStory(today: string, p: LifeViewsPayload | null): Story {
  const all: Guide[] = (p?.faces ?? []).slice(0, 12).map((f) => {
    const rounds = f.rounds.map((r) => dayIx(r.date, today)), born = Math.min(...rounds), past = f.rounds.filter((r) => r.text && r.text !== f.claim).reverse()
    return { id: f.id, name: f.name, note: f.sub, born, ev: [...new Set(f.ev)], evAt: when([...new Set(f.ev)], today, born), rounds, sides: [
      { label: '現在這樣想', text: f.claim, ev: f.ev, ix: -9999 },
      ...(f.tension.text ? [{ label: '拉扯', text: f.tension.text, sub: f.tension.title, ev: f.tension.ev, ix: -9999 }] : []),
      ...(f.proposal ? [{ label: 'HERMES 想改成', text: f.proposal.text, sub: f.proposal.why, ev: f.proposal.ev, ix: dayIx(f.proposal.date, today), ask: `你提議把我的人生觀「${f.name}」改成「${f.proposal.text}」。我覺得：` }] : []),
      ...f.principles.slice(0, 4).map((q) => ({ label: '平常這樣判斷', text: q.text, sub: q.name, ix: -9999 })),
      ...past.slice(0, 4).map((r) => ({ label: `${sayMd(r.date)}以前這樣想`, text: r.text, sub: r.why, ev: r.ev, ix: dayIx(r.date, today) })),
    ] }
  })
  for (const t of (p?.thin ?? []).slice(0, 4)) all.push({ id: `thin:${t.name}`, name: t.name, note: '', born: -9999, ev: t.ev, evAt: when(t.ev, today, 0), rounds: [], thin: true, sides: [{ label: '線索還太少', text: t.note || '還沒有足夠的心得。', ev: t.ev, ix: -9999 }] })
  return guideStory(today, all, { shape: 'tower', one: '人生觀', many: '這座燈塔最高', empty: '還沒有整理出人生觀。', hint: '點一座燈塔，看你怎麼想', wide: '看整片海', unit: '座燈塔' })
}

export function rulesStory(today: string, p: PrinciplePayload | null): Story {
  const all: Guide[] = (p?.items ?? []).slice(0, 16).map((x) => {
    const rounds = x.rounds.map((r) => dayIx(r.date, today)), born = Math.min(...rounds), ev = [...new Set([...x.rounds.flatMap((r) => r.ev), ...x.bridge.ev, ...x.tension.ev])], past = x.rounds.filter((r) => r.text && r.text !== x.text).reverse()
    return { id: x.id, name: x.name, note: x.rounds.length > 1 ? `改過 ${x.rounds.length - 1} 次` : '', born, ev, evAt: when(ev, today, born), rounds, sides: [
      { label: '判準', text: x.text, ev, ix: -9999 }, ...(x.use ? [{ label: '怎麼用', text: x.use, ix: -9999 }] : []),
      ...(x.bridge.text ? [{ label: '還用在別處', text: x.bridge.text, ev: x.bridge.ev, ix: -9999 }] : []), ...(x.tension.text ? [{ label: '兩難的時候', text: x.tension.text, ev: x.tension.ev, ix: -9999 }] : []),
      ...past.slice(0, 5).map((r) => ({ label: `${sayMd(r.date)}的說法`, text: r.text, sub: r.why, ev: r.ev, ix: dayIx(r.date, today) })),
    ] }
  })
  for (const d of (p?.dormant ?? []).slice(0, 4)) all.push({ id: d.id, name: d.name, note: '很久沒用到', born: -9999, ev: [], evAt: [], rounds: [], thin: true, sides: [{ label: '沉下去的判準', text: d.text, ix: -9999 }] })
  return guideStory(today, all, { shape: 'stone', one: '判準', many: '這根石柱最高', empty: '還沒有整理出判準。', hint: '點一根石柱，看上面刻了什麼', wide: '看整片海', unit: '根石柱' })
}
