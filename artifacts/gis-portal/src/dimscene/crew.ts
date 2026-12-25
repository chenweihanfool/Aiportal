// 誰在一起（6.5.0）：中間是這件案子（船）或這個人（燈），越常一起的靠得越近，繩子上一顆珠就是一起做過的一件事。
// 水面前那道起伏是每週的節奏；拖到哪一週，那一週有來的就亮。後面亮著的島是用得到的知識。
import { eventIdsOf, entityExists, relatedRanked, type DossierKind } from '../dossier'
import { caseNowSentence, entityNowSentence, topicsForCase, topicsForPerson } from '../dossierDeskModel'
import type { GraphIndex } from '../graphInsights'
import type { Topic } from '../knowledgeViewModel'
import { thingHash } from '../timeRulerModel'
import { iconFor } from './icons'
import { isSelf } from '../selfModel'
import { clamp, cut, dayIx, hash, isoAt, LAST, md, mix, room, sayYmd, seaX, settle, ymd, type Star, type Story, type Thing } from './types'

const CELLS = 16, BEADS = 12
export const crewHash = (kind: string, name: string): string => `#crew/${kind}/${encodeURIComponent(name)}`
const WORD = { case: '件案子', person: '個人', object: '樣東西' } as const

/** 場景與文字版共用：這件事、連到誰、用得到什麼 */
export function crewOf(today: string, g: GraphIndex | null, topics: readonly Topic[] | null, who: string | null) {
  const cutAt = who?.indexOf('/') ?? -1, kind = (who?.slice(0, cutAt) ?? 'case') as DossierKind, name = who?.slice(cutAt + 1) ?? '', known = g !== null && name !== '' && entityExists(g, kind, name)
  const evs = (k: DossierKind, n: string) => (known ? eventIdsOf(g, k, n) : []).flatMap((id) => { const e = g!.eventById.get(id)!, ix = dayIx(e.date || 'x', today); return Number.isFinite(ix) && ix <= LAST ? [{ id, title: e.title, ix }] : [] }).sort((a, b) => b.ix - a.ix)
  const all = evs(kind, name), ids = new Set(all.map((e) => e.id)), oldest = all[all.length - 1]?.ix ?? LAST
  const W = clamp(Math.ceil((LAST - oldest + 1) / 7), 12, 52), week = (ix: number) => W - 1 - Math.floor((LAST - ix) / 7), start = (w: number) => LAST - (W - 1 - w) * 7 - 6
  const kin = (known ? relatedRanked(g, kind, name, 400) : []).filter((r) => !(r.kind === 'person' && isSelf(r.name))).map((r) => ({ ...r, l: evs(r.kind, r.name).filter((e) => ids.has(e.id)) })).filter((r) => r.l.length > 0).map((r) => ({ ...r, shared: r.l.length })).sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name))
  const know = !known ? [] : kind === 'case' ? topicsForCase([...(topics ?? [])], name, 3) : kind === 'person' ? topicsForPerson(g, [...(topics ?? [])], name, 3) : []
  const beat = Array.from({ length: W }, (_, w) => all.filter((e) => week(e.ix) === w).length), span = (w: number) => `${md(isoAt(start(w), today))} 到 ${md(isoAt(Math.min(LAST, start(w) + 6), today))}`
  // 只看得到最近五十二週：更早的不拿來比忙，也不編一個日期
  const peak = Math.max(0, ...beat), early = all.some((e) => week(e.ix) < 0), busiest = peak === 0 ? (all[0] ? `最近一年沒有動靜，上一次是 ${sayYmd(isoAt(all[0].ix, today), today)}。` : '') : `${early ? '最近一年' : ''}最忙的是 ${span(beat.indexOf(peak))}，${peak} 件。`
  return { kind, name, known, all, kin, know, W, week, beat, span, peak, busiest }
}

export function crewStory(today: string, g: GraphIndex | null, topics: readonly Topic[] | null, who: string | null): Story {
  const { kind, name, known, all, kin, know, W, week, beat, span, peak, busiest } = crewOf(today, g, topics, who)
  const quota: Record<DossierKind, number> = kind === 'case' ? { person: 9, case: 4, object: 3 } : { person: 6, case: 7, object: 3 }
  const mates = kin.filter((r) => quota[r.kind]-- > 0), most = Math.max(1, ...mates.map((r) => r.shared))
  const K = mates.length
  // 事情太多時放不下每一件：最近的八件，再往前平均挑，最早那件一定在；拖到哪一週都有當時的事可看
  const few = (l: typeof all) => (l.length <= CELLS ? l : [...l.slice(0, 8), ...Array.from({ length: CELLS - 8 }, (_, k) => l[8 + Math.round((k / (CELLS - 9)) * (l.length - 9))]!)])
  const cells = (l: typeof all) => few(l).map((e) => { const k = iconFor(e.title); return { icon: k.icon, text: k.icon ? k.text : cut(e.title, 14), foot: ymd(isoAt(e.ix, today), today), strong: true } })
  const SHAPE = { case: 'boat', person: 'lantern', object: 'bottle' } as const
  const things: Thing[] = all.length === 0 ? [] : [
    { id: 'me', name: cut(name, 14), shape: SHAPE[kind], cells: cells(all) },
    ...mates.map((r): Thing => ({ id: `${r.kind}:${r.name}`, name: cut(r.name, 12), shape: SHAPE[r.kind], cells: cells(r.l) })),
    ...know.map((k): Thing => ({ id: `topic:${k.topic.id}`, name: cut(k.topic.name, 12), shape: 'isle', land: 'harbour', cells: [{ icon: null, text: '', strong: true }] })),
  ]
  const lay = (w: boolean) => {
    const cx = w ? 0 : 2.5, cz = w ? -8.4 : -8.6, rx = w ? 3 : 8.6, rz = w ? 7.4 : 7, turn0 = 0.35 + hash(name) * 0.3
    const all: Array<[number, number]> = [[cx, cz], ...mates.map((r, i): [number, number] => { /* 左右輪流排，讓開正前方和正後方 */ const side = i % 2 ? -1 : 1, a = side * (0.5 + ((turn0 + Math.floor(i / 2) * 0.618 + (i % 2) * 0.31) % 1) * 1.95), d = mix(1, 0.36, Math.sqrt(r.shared / most)); return [cx + Math.sin(a) * d * rx, cz - Math.cos(a) * d * rz] })]
    settle(all, w ? 1.6 : 2.5)
    for (const q of all.slice(1)) { q[1] = clamp(q[1], cz - rz * 1.3, w ? -2.6 : -3.4); const m = w ? 0.165 * (9.2 - q[1]) : 0; q[0] = w ? clamp(q[0], -m, m) : clamp(q[0], cx - rx * 1.05, cx + rx * 1.05) }
    return all
  }
  const wide = lay(false), slim = lay(true), upto = (l: typeof all, w: number) => l.filter((e) => week(e.ix) <= w), inWeek = (l: typeof all, w: number) => l.filter((e) => week(e.ix) === w)
  const isMe = (i: number) => i === 0
  const listed = (day: number) => mates.filter((r) => inWeek(r.l, day).length > 0), call = (k: DossierKind) => kin.filter((r) => r.kind === k).length
  return room({
    things, unit: '件一起做過的事', wide: '看所有人', rough: () => 0.2, empty: g === null ? '關係暫時讀不到，晚點再來看。' : known ? '知道有它，還沒有寫到發生過的事。' : '找不到這個名字。', hint: '繩子上一顆珠，就是一起做過的一件事', turnHint: '左右拖動，看更早的事',
    axis: { n: W, home: W - 1, label: (w) => (w === W - 1 ? '這一週' : span(w)), end: '這週', back: '回到這週', play: '從頭看一遍', aria: '拖動，看那一週有誰' },
    count: (day) => upto(all, day).length,
    chips: (['person', 'case', 'object'] as const).filter((k) => mates.some((r) => r.kind === k)).map((k) => ({ key: k, label: { person: '人', case: '案子', object: '東西' }[k], icon: null })),
    inChip: (i, chip) => (isMe(i) || mates[i - 1]?.kind === chip ? 0 : -1),
    put: (i, c) => {
      const now = c.day === W - 1
      if (i > K) { const j = i - K - 1, D = 27; return { x: seaX(know.length < 2 ? 0.62 : (j / (know.length - 1)) * 1.5 - 0.7, D, c.narrow), y: 1.2, z: 3 - D - j, s: c.narrow ? 1.25 : 1.6, lit: 0.75, first: 0, n: 1, sub: '用得到的知識', top: 2.5, zoom: 8 } }
      const [x, z] = (c.narrow ? slim : wide)[i]!, me = isMe(i), src = me ? all : mates[i - 1]!.l, l = upto(src, c.day)
      if (l.length === 0) return null
      const shown = few(src), n = Math.max(1, shown.filter((e) => week(e.ix) <= c.day).length), hot = inWeek(src, c.day).length > 0, kd = me ? kind : mates[i - 1]!.kind, lit = me ? 1.1 : now ? 0.42 + 0.65 * 0.5 ** ((LAST - l[0]!.ix) / 30) : hot ? 1.15 : 0.2
      const s = (kd === 'person' ? 0.4 : kd === 'case' ? 0.5 : 0.44) * (me ? 1.5 : 1) * (c.narrow ? 0.82 : 1)
      return { x, y: kd === 'person' ? (me ? 1.35 : 1) : kd === 'case' ? (me ? 1.35 : 0.9) : 0.42, z, s, lit, tilt: kd === 'object' ? -0.15 : 0, first: Math.max(0, shown.length - n), n, sub: me ? (now ? `${all.length} 件事` : `那週 ${beat[c.day]} 件`) : `一起 ${l.length} 件`, top: kd === 'person' ? 0.72 : 0.92, zoom: kd === 'person' ? 4 : 4.8 }
    },
    sky: (c) => {
      const L = c.narrow ? slim : wide, stars: Star[] = [], lines: Array<[number, number]> = [], [cx, cz] = L[0]!, now = c.day === W - 1
      mates.forEach((r, i) => {
        const l = upto(r.l, c.day).slice(0, BEADS), [x, z] = L[i + 1]!
        if (l.length === 0) return
        const off = (c.chip && c.chip !== r.kind) || (c.sel !== null && c.sel !== 0 && c.sel !== i + 1), pt = (k: number, size: number, lit: number, cool = 0) => stars.push({ x: mix(cx, x, k), y: 0.95 - 0.62 * 4 * k * (1 - k) * 0.9, z: mix(cz, z, k), size, lit: lit * (off ? 0.12 : 1), cool })
        // 繩子：垂到水面附近再拉起來；珠子平均串在上面，最近的靠近中間
        for (let k = 0; k <= 10; k++) { pt(k / 10, 2, 0.34 + 0.5 * (r.shared / most)); if (k > 0) lines.push([stars.length - 2, stars.length - 1]) }
        l.forEach((e, k) => pt(0.16 + ((k + 0.5) / l.length) * 0.68, 9, now || week(e.ix) === c.day ? 1 : 0.25))
      })
      // 每週的節奏：一件事一顆光，疊起來；跟底下那條線同一個方向
      const D = c.narrow ? 4.4 : 4.6, X = (w: number) => ((w / (W - 1)) * 2 - 1) * (c.narrow ? 0.2 : 0.56) * (D + 6.2)
      const gap = Math.min(0.17, (c.narrow ? 0.7 : 0.95) / Math.max(1, peak)), soft = c.sel === null ? 1 : 0.4
      beat.forEach((_, w) => { stars.push({ x: X(w), y: 0.05, z: 3 - D, size: 3, lit: (w > c.day ? 0.12 : 0.5) * soft, cool: 0.6 }); if (w > 0) lines.push([stars.length - 2, stars.length - 1]) })
      beat.forEach((n, w) => { for (let k = 0; k < Math.min(n, 24); k++) stars.push({ x: X(w), y: 0.14 + k * gap, z: 3 - D, size: w === c.day ? 18 : 13, lit: (w > c.day ? 0.1 : w === c.day ? 1.4 : 0.85) * soft, cool: w > c.day ? 1 : 0.1 }) })
      return { stars, lines, notes: [] }
    },
    find: (id) => { const i = things.findIndex((t) => t.id === id); return i < 0 ? null : [i, 0] },
    say: (c) => {
      if (c.day < W - 1) { const l = inWeek(all, c.day), f = listed(c.day); return l.length === 0 ? { h: '那一週沒有動靜', p: '' } : { h: `那一週有 ${l.length} 件事`, p: `${f.length > 0 ? `${f.slice(0, 4).map((r) => cut(r.name, 8)).join('、')}也在。` : ''}${cut(l[0]!.title, 26)}。` } }
      const first = mates.find((r) => r.kind === (c.chip ?? (kind === 'case' ? 'person' : 'case'))) ?? mates[0], left = (['person', 'case', 'object'] as const).filter((k) => call(k) > 0).map((k) => `${call(k)} ${WORD[k]}`).join('、')
      return { h: first ? `最常一起的是${cut(first.name, 10)}` : '目前只有自己', p: `${first ? `一起 ${first.shared} 件。` : ''}${left ? `連到 ${left}。` : ''}${busiest}${topics === null ? '知識暫時讀不到。' : ''}${kin.length > K ? `離得更遠的 ${kin.length - K} 個沒畫上來。` : ''}` }
    },
    card: (i, at, day) => {
      if (i > K) { const k = know[i - K - 1]!; return { title: k.topic.name, state: `有 ${k.hits} 份紀錄來自${kind === 'case' ? '這件案子' : '一起的案子'}。`, now: cut(k.topic.why, 80), rows: [], turn: false, link: { label: '走進這一題', hash: `#knowledge/${encodeURIComponent(k.topic.id)}` } } }
      const r = mates[i - 1], src = r ? r.l : all, l = upto(few(src), day), e = l[Math.min(at, l.length - 1)], kd = r?.kind ?? kind, nm = r?.name ?? name
      return {
        title: nm, state: r ? `一起 ${r.shared} 件事。` : cut(kd === 'case' ? caseNowSentence(g!, nm) : entityNowSentence(g!, kd, nm), 60), ...(e ? { now: e.title, nowSub: sayYmd(isoAt(e.ix, today), today) } : {}),
        rows: l.map((q) => ({ text: cut(q.title, 24), foot: ymd(isoAt(q.ix, today), today), ix: week(q.ix) })),
        link: { label: kd === 'case' ? '沿著這件案子走' : kd === 'person' ? '沿著一起做過的事走' : '沿著它的事走', hash: thingHash(kd, nm) }, links: [...(r ? [{ label: '換它在中間', hash: crewHash(kd, nm) }] : []), ...(e ? [{ label: '看這件事', hash: thingHash('event', e.id) }] : [])],
      }
    },
    note: (day) => (beat[day] ? `${beat[day]} 件事` : ''),
  })
}
