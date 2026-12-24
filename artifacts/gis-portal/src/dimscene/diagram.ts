// 知識圖解（6.5.0）：同一題換一種看法。流程＝每個人一條水道，步驟是石柱、要選邊的是燈塔，光線是交接；
// 年表＝每一軌一艘船，走過的每一次是水道上的光點，前方霧裡的浮標是推估的下一次；關係圖＝看到的在水面、怎麼想在半空、結論最高。
import { dayNum, dateOfDayNum, forecastTracks, STRENGTH_TEXT, strengthOf } from '../knowledgeDiagramLayout'
import type { DiagramNodeBase, FlowDiagram, MapDiagram, TimelineDiagram, Topic } from '../knowledgeViewModel'
import { docFacts, docLinks, sourceLinks } from './papers'
import { clamp, cut, mix, room, sayMd, seaX, type CardRow, type CardView, type Ctx, type Put, type SkyNote, type Star, type Story, type Thing } from './types'

/** 看法的名字、那張圖 */
export function diagramStory(today: string, t: Topic): { label: string; story: Story } | null {
  const d = t.diagram
  if (!d) return null
  return d.type === 'flow' ? { label: '誰做哪一段', story: flowStory(t, d) } : d.type === 'timeline' ? { label: '一路的時間', story: trackStory(today, t, d) } : { label: '怎麼想到的', story: thinkStory(t, d) }
}

type V = [number, number, number]
const LIT = { multi: 1.05, one: 0.72, ai: 0.42 } as const
/** 證據越多越亮 */
const trust = (n: { ai?: boolean; src: readonly number[] }) => LIT[strengthOf(n)]
const proof = (t: Topic, n: { ai?: boolean; src: readonly number[] }): CardRow[] => [{ text: '憑什麼', foot: STRENGTH_TEXT[strengthOf(n)] }, { text: '出自', foot: n.src.map((k) => t.sources[k - 1]?.title).filter(Boolean).slice(0, 3).map((x) => cut(x!, 16)).join('、') || `${n.src.length} 份紀錄` }]
const wrong = (t: Topic, l: string) => ({ label: '跟 HERMES 說這裡不對', ask: `知識「${t.name}」圖上的「${l}」不對。應該是：` })
const nodeCard = (t: Topic, n: DiagramNodeBase, state: string, extra: CardRow[] = []): CardView => {
  const step = t.steps?.find((s) => s.node === n.id)
  return { title: n.label, state, now: n.note ?? n.sub ?? (n.unknown ? '這裡還沒有人知道。' : n.label), ...(n.note && n.sub ? { nowSub: n.sub } : {}), facts: [...extra, ...docFacts(step?.docs), ...proof(t, n)], rows: [], turn: ['往下走', '往回走'], links: [...docLinks(step?.docs), ...sourceLinks(t, n.src), wrong(t, n.label)] }
}

/** 一條線：兩端亮度不同，光往終點走；bow＝往上拱多高（退回的線） */
function wire(stars: Star[], lines: Array<[number, number]>, a: V, b: V, lit: number, bow = 0, cool = 0): void {
  const N = bow ? 18 : 12
  for (let i = 0; i <= N; i++) { const k = i / N; stars.push({ x: mix(a[0], b[0], k), y: mix(a[1], b[1], k) + bow * 4 * k * (1 - k), z: mix(a[2], b[2], k), size: i === N ? 12 : 4 + 3 * k, lit: lit * (0.3 + 0.7 * k), cool }); if (i > 0) lines.push([stars.length - 2, stars.length - 1]) }
}

function flowStory(t: Topic, d: FlowDiagram): Story {
  const nodes = [...d.nodes].sort((a, b) => a.phase - b.phase || a.lane - b.lane), P = d.phases.length, L = d.lanes.length, ix = new Map(nodes.map((n, i) => [n.id, i])), last = P - 1
  const depth = (p: number) => 6 + (p / Math.max(1, last)) * Math.min(18, 3.6 * last), across = (l: number, w: boolean) => (L < 2 ? 0 : (l / (L - 1)) * 2 - 1) * (w ? 0.86 : 0.9)
  // 越後面的段落越高、整排往右斜，像一段往遠處上去的石階，前後不會疊在一起
  const at = (i: number, w: boolean) => { const n = nodes[i]!, D = depth(n.phase) + (L > 2 ? (n.lane % 2) * 0.9 : 0), p = n.phase / Math.max(1, last), lean = (p - 0.5) * (w ? 0.5 : 0.42); return { x: seaX(across(n.lane, w) * (w ? 0.74 : 0.76) + lean, D, w), z: 3 - D, top: 0.85 + p * (w ? 1.5 : 3.2) + (n.shape === 'decision' ? 0.55 : 0) } }
  const tip = (i: number, w: boolean): V => { const q = at(i, w); return [q.x, q.top + 0.16, q.z] }
  const things: Thing[] = nodes.map((n) => ({ id: n.id, name: n.label, shape: n.shape === 'decision' ? 'tower' : 'stone', cells: [{ icon: null, text: cut(n.label, 12), foot: '', strong: true }] }))
  const own = (l: number) => nodes.filter((n) => n.lane === l), ends = nodes.filter((n) => n.shape === 'decision').length, holes = nodes.filter((n) => n.pitfall).length, backs = d.edges.filter((e) => e.back)
  return room({
    things, flow: true, unit: '個步驟', wide: '看整張圖', rough: () => 0.16, count: () => nodes.length,
    axis: { n: P, home: last, label: (i) => d.phases[i] ?? '', end: '走完', back: '看整張圖', play: '從頭走一遍', aria: '拖動，看走到哪一段' },
    chips: d.lanes.map((label, i) => ({ key: `l${i}`, label, icon: null })).filter((_, i) => own(i).length > 0),
    inChip: (i, chip) => (`l${nodes[i]!.lane}` === chip ? 0 : -1),
    put: (i, c) => {
      const n = nodes[i]!, q = at(i, c.narrow), now = c.day === last ? 1 : n.phase === c.day ? 1.1 : n.phase < c.day ? 0.55 : 0.16, s = n.shape === 'decision' ? 0.62 : c.narrow ? 0.46 : 0.6
      return { x: q.x, y: q.top - 5, z: q.z, s, tall: 5, lit: n.unknown ? 0.3 : trust(n) * now, ember: n.pitfall ? 1 : 0, fog: n.unknown ? 0.85 : c.day < last && n.phase > c.day ? 0.5 : 0, first: 0, n: 1, sub: [n.unknown ? '還不知道' : n.pitfall ? '踩過坑' : '', c.narrow ? d.lanes[n.lane]! : '', n.ai ? 'AI 推的' : ''].filter(Boolean)[0] ?? d.lanes[n.lane]!, top: 5.22, zoom: n.shape === 'decision' ? 6 : 4.8 }
    },
    mates: (i) => d.edges.flatMap((e) => (e.from === nodes[i]!.id ? [ix.get(e.to)!] : e.to === nodes[i]!.id ? [ix.get(e.from)!] : [])).map((j) => [j, 0] as [number, number]),
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = [], notes: SkyNote[] = []
      for (const e of d.edges) {
        const a = ix.get(e.from)!, b = ix.get(e.to)!, off = c.chip && `l${nodes[a]!.lane}` !== c.chip && `l${nodes[b]!.lane}` !== c.chip, mine = c.sel === a || c.sel === b, late = nodes[a]!.phase > c.day || (!e.back && nodes[b]!.phase > c.day)
        wire(stars, lines, tip(a, c.narrow), tip(b, c.narrow), (off || late ? 0.1 : 1) * (c.sel === null ? 0.95 : mine ? 1.1 : 0.12), e.back ? 1.8 : 0, e.back ? 0.9 : 0)
        if (e.label && !off && !late && (c.sel === null || mine)) { const p = tip(a, c.narrow), q = tip(b, c.narrow); notes.push({ id: 0, text: e.label, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 + (e.back ? 1.8 : 0.05), z: (p[2] + q[2]) / 2, cold: e.back === true }) }
      }
      return { stars, lines, notes }
    },
    find: (id) => { const i = ix.get(id); return i === undefined ? null : [i, 0] },
    say: (c) => {
      if (c.chip) { const l = Number(c.chip.slice(1)), m = own(l); return { h: `${d.lanes[l]}要做 ${m.length} 件`, p: m.map((n) => n.label).slice(0, 5).join('、') + '。' } }
      if (c.day < last) { const m = nodes.filter((n) => n.phase === c.day); return { h: d.phases[c.day]!, p: m.length > 0 ? m.map((n) => `${d.lanes[n.lane]}：${n.label}`).join('；') + '。' : '這一段沒有寫到要做什麼。' } }
      if (c.narrow) return { h: t.name, p: `${L} 邊一起完成${holes > 0 ? `，紅的 ${holes} 個踩過坑` : ''}。` }
      return { h: t.name, p: `從「${d.phases[0]}」走到「${d.phases[last]}」，${L} 邊一起完成。${ends > 0 ? `有 ${ends} 個地方要選邊` : ''}${backs.length > 0 ? `${ends > 0 ? `，${backs.length}` : `有 ${backs.length}`} 條路會退回來` : ''}${ends + backs.length > 0 ? '。' : ''}${holes > 0 ? `紅的 ${holes} 個踩過坑。` : ''}` }
    },
    card: (i) => {
      const n = nodes[i]!, to = d.edges.filter((e) => e.from === n.id), name = (id: string) => nodes[ix.get(id)!]!.label
      return nodeCard(t, n, `${d.lanes[n.lane]}，${d.phases[n.phase]}${n.shape === 'decision' ? '。要在這裡選邊' : ''}。`, to.length > 0 ? [{ text: '接著', foot: to.map((e) => `${e.label ? `${e.label}：` : ''}${e.back ? '退回' : ''}${name(e.to)}`).join('；') }] : [])
    },
    hint: '近的先做，光線往哪走就交給誰', turnHint: '左右拖動，沿著光往下走', empty: '這張圖還是空的。',
  })
}

function thinkStory(t: Topic, d: MapDiagram): Story {
  type Kind = 'o' | 'f' | 'j'
  const pack = (kind: Kind, l: readonly DiagramNodeBase[], max: number) => (l.length <= max ? l.map((n) => ({ kind, l: [n] })) : [...l.slice(0, max - 1).map((n) => ({ kind, l: [n] })), { kind, l: l.slice(max - 1) }]).map((x, k, a) => ({ ...x, k, of: a.length }))
  const marks = [...pack('o', d.observations, 8), ...pack('f', d.frameworks, 5), ...pack('j', d.judgments, 8)], home = new Map(marks.flatMap((m, i) => m.l.map((n) => [n.id, i] as const))), LEVEL = { o: 0, f: 1, j: 2 } as const
  const things: Thing[] = [...marks.map((m): Thing => ({ id: m.l[0]!.id, name: m.l.length > 1 ? `還有 ${m.l.length} 個` : m.l[0]!.label, shape: m.kind === 'o' ? 'stone' : 'lantern', cells: m.l.map((n) => ({ icon: null, text: cut(n.label, 12), strong: true })) })), { id: 'core', name: cut(d.core, 12), shape: 'isle', land: 'peaks', cells: [{ icon: null, text: '', strong: true }] }]
  const pos = (i: number, w: boolean): V => {
    const m = marks[i]
    if (!m) return [seaX(0.1, 27, w), 1.3, -24]
    const a = m.of < 2 ? 0 : (m.k / (m.of - 1)) * 2 - 1, zig = m.k % 2, D = m.kind === 'o' ? 7.4 + zig * (w ? 2.6 : 1.8) : m.kind === 'f' ? 13 + zig : 18.5 + zig * 1.5
    return [seaX(a * 0.95, D, w), m.kind === 'o' ? 0.85 : m.kind === 'f' ? (w ? 1.75 : 2.7) + zig * 0.3 : (w ? 3.1 : 4.7) + zig * (w ? 0.6 : 0.7), 3 - D]
  }
  const near = (i: number) => [...new Set(d.links.flatMap((l) => (home.get(l.from) === i ? [home.get(l.to)!] : home.get(l.to) === i ? [home.get(l.from)!] : [])))], NAME = ['看到的', '怎麼想', '所以']
  /** 從一個結論往下追到看到的 */
  const chain = (i: number) => { const s = new Set([i]); for (const k of near(i)) { s.add(k); if (marks[i]?.kind !== 'f') for (const j of near(k)) if (marks[j]!.kind !== marks[i]!.kind) s.add(j) } return s }
  return room({
    things, flow: true, unit: '個結論', wide: '看整片', rough: () => 0.14, count: () => d.judgments.length,
    axis: { n: 3, home: 2, label: (i) => NAME[i]!, end: '所以', back: '看整張圖', play: '從頭想一遍', aria: '拖動，從看到的一路想到結論' },
    chips: [], put: (i, c) => {
      const m = marks[i], [x, y, z] = pos(i, c.narrow)
      if (!m) return { x, y, z, s: 1.8, lit: 0.7, first: 0, n: 1, sub: '這一題', top: 2.9, zoom: 9 }
      const lv = LEVEL[m.kind]
      if (lv > c.day) return null
      const n = m.l[c.sel === i ? c.at : 0] ?? m.l[0]!, on = c.sel === null || chain(c.sel).has(i) ? 1 : 0.3, base = { lit: trust(n) * on, fog: n.unknown ? 0.8 : 0, first: 0, n: m.l.length, sub: n.ai ? 'AI 推的，待驗證' : NAME[lv]! }
      return m.kind === 'o' ? { ...base, x, y: y - 3.2, z, s: c.narrow ? 0.42 : 0.56, tall: 3.2, top: 3.4, zoom: 4.8 } : { ...base, x, y, z, s: (m.kind === 'j' ? 0.56 : 0.46) * (c.narrow ? 0.85 : 1), top: c.sel === null ? -1.75 : 1.15, zoom: 4.6 }
    },
    mates: (i) => (i < marks.length ? [...chain(i)].filter((j) => j !== i).map((j) => [j, 0] as [number, number]) : []),
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = [], hot = c.sel !== null && c.sel < marks.length ? chain(c.sel) : null
      for (const l of d.links) { const a = home.get(l.from)!, b = home.get(l.to)!; if (LEVEL[marks[b]!.kind] > c.day) continue; const p = pos(a, c.narrow), q = pos(b, c.narrow); wire(stars, lines, [p[0], p[1] + 0.3, p[2]], [q[0], q[1] - 1, q[2]], hot ? (hot.has(a) && hot.has(b) ? 1.2 : 0.06) : 0.7) }
      return { stars, lines, notes: [] }
    },
    find: (id) => { const i = id === 'core' ? marks.length : home.get(id); return i === undefined ? null : [i, 0] },
    say: (c) => c.day === 0 ? { h: `先看到 ${d.observations.length} 件事`, p: `${d.observations.slice(0, 4).map((n) => n.label).join('、')}。` } : c.day === 1 ? { h: `用 ${d.frameworks.length} 種想法串起來`, p: `${d.frameworks.map((n) => n.label).join('、')}。` } : { h: d.core, p: c.narrow ? '水面上是看到的，最高的是結論。' : `水面上是看到的，半空是怎麼想的，最高的是結論：${d.judgments.slice(0, 3).map((n) => n.label).join('、')}。` },
    card: (i, at) => {
      const m = marks[i]
      if (!m) return { title: d.core, state: '這一題在想的事。', now: cut(t.why, 80), rows: [], turn: ['往下走', '往回走'] }
      const n = m.l[at] ?? m.l[0]!, up = d.links.filter((l) => l.from === n.id), down = d.links.filter((l) => l.to === n.id), name = (id: string) => { const k = home.get(id)!; return marks[k]!.l.find((x) => x.id === id)!.label }
      return nodeCard(t, n, { o: '親眼看到的。', f: '用這個角度去想。', j: '所以這樣判斷。' }[m.kind], [...(down.length > 0 ? [{ text: '因為', foot: down.map((l) => name(l.from)).join('、') }] : []), ...(up.length > 0 ? [{ text: m.kind === 'o' ? '讓人想到' : '所以', foot: up.map((l) => name(l.to)).join('、') }] : [])])
    },
    hint: '點一盞燈，看它是從哪些事想出來的', turnHint: '左右拖動，換下一個', empty: '這張圖還是空的。',
  })
}

function trackStory(today: string, t: Topic, d: TimelineDiagram): Story {
  const now = new Date(`${today}T04:00:00Z`), next = forecastTracks(d, now).filter((f) => !f.overdue || f.inDays > -60), num = dayNum(today)
  const days = [...d.items.flatMap((i) => [dayNum(i.date), ...(i.end ? [dayNum(i.end)] : [])]), ...d.metrics.flatMap((m) => m.points.map((p) => dayNum(p.date))), ...next.map((f) => dayNum(f.date)), num], lo = Math.min(...days), hi = Math.max(...days), span = Math.max(1, hi - lo)
  // 一格是一天、一週或一個月，看這一題走了多久
  const unit = span <= 120 ? 1 : span <= 900 ? 7 : 30, n = Math.ceil(span / unit) + 1, ix = (date: string) => (dayNum(date) - lo) / unit, home = Math.min(n - 1, Math.ceil((num - lo) / unit)), year = dateOfDayNum(lo).slice(0, 4) !== dateOfDayNum(hi).slice(0, 4)
  const when = (iso: string) => (year ? `${iso.slice(0, 4)} 年 ${sayMd(iso)}` : sayMd(iso)), dateAt = (i: number) => dateOfDayNum(Math.min(hi, lo + Math.round(i * unit)))
  const tracks = d.tracks.map((k) => ({ ...k, l: d.items.filter((i) => i.track === k.id).sort((a, b) => b.date.localeCompare(a.date)) })).filter((k) => k.l.length > 0), curves = d.metrics.map((m) => { const p = [...m.points].sort((a, b) => b.date.localeCompare(a.date)), v = p.map((x) => x.value); return { ...m, p, lo: Math.min(...v), hi: Math.max(...v) } })
  const T = tracks.length, C = curves.length, things: Thing[] = [
    ...tracks.map((k): Thing => ({ id: k.id, name: k.label, shape: 'boat', cells: k.l.map((i) => ({ icon: null, text: cut(i.label, 12), foot: `${Number(i.date.slice(5, 7))}/${Number(i.date.slice(8))}`, strong: true })) })),
    ...curves.map((m, i): Thing => ({ id: `m${i}`, name: m.label, shape: 'lantern', cells: m.p.map((p) => ({ icon: null, text: `${p.value}${m.unit ?? ''}`, strong: true })) })),
    ...next.map((f): Thing => ({ id: `n:${f.trackId}`, name: `下次${f.label}`, shape: 'lantern', cells: [{ icon: null, text: '下次', strong: true }] })),
  ]
  /** 橫的是時間、越後面的水道越遠；手機一次看一段，拖動時整片海跟著漂 */
  const D = (row: number) => 7.4 + row * Math.min(3.4, 13 / Math.max(1, T)), back = D(T) + 3
  const X = (i: number, deep: number, c: Ctx) => { const a = c.narrow ? ((i - c.day) / Math.max(6, n * 0.42)) * 2 + 0.35 : (i / Math.max(1, n - 1)) * 1.9 - 0.95; return c.narrow ? a * 0.185 * (deep + 6.2) : seaX(a, deep, false) }
  const past = <A extends { date: string }>(l: readonly A[], c: { day: number }) => l.filter((x) => ix(x.date) <= c.day + (c.day === home ? 0.99 : 0)), rise = (m: (typeof curves)[number], v: number) => 1.6 + (m.hi === m.lo ? 0.5 : (v - m.lo) / (m.hi - m.lo)) * 3.2
  return room({
    things, unit: '次', wide: '看整條時間', rough: () => 0.22, turn: 'cells', count: (day) => tracks.reduce((s, k) => s + past(k.l, { day }).length, 0),
    axis: { n, home, label: (i) => (i === home ? '今天' : when(dateAt(i))), end: hi > num ? '之後' : '今天', back: '回到今天', play: '從頭走一遍', aria: '拖動時間，看那時走到哪' },
    put: (i, c): Put | null => {
      if (i < T) { const k = tracks[i]!, l = past(k.l, c); if (l.length === 0) return null; const it = l[c.sel === i ? c.at : 0] ?? l[0]!, z = D(i); return { x: X(ix(it.date), z, c), y: 0.98, z: 3 - z, s: 0.62, lit: trust(it), fog: it.unknown ? 0.6 : 0, first: k.l.length - l.length, n: l.length, sub: it.label, top: 0.95, zoom: 5 } }
      if (i < T + C) { const m = curves[i - T]!, l = past(m.p, c); if (l.length === 0) return null; const p = l[c.sel === i ? c.at : 0] ?? l[0]!; return { x: X(ix(p.date), back, c), y: rise(m, p.value) + 0.9, z: 3 - back, s: 0.5, lit: 1, first: m.p.length - l.length, n: l.length, sub: `${p.value}${m.unit ?? ''}`, top: 1.1, zoom: 5.4 } }
      const f = next[i - T - C]!, row = tracks.findIndex((k) => k.id === f.trackId), z = D(row)
      return c.day < home ? null : { x: X(ix(f.date), z, c), y: 0.95, z: 3 - z, s: 0.4, lit: 0.4, fog: 0.7, first: 0, n: 1, sub: `大約 ${sayMd(f.date)}`, late: f.overdue, top: 0.8, zoom: 4.6 }
    },
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = [], dim = c.sel === null ? 1 : 0.35
      tracks.forEach((k, r) => {
        const z = D(r), hot = c.sel === r ? 1 : dim, base = stars.length
        stars.push({ x: X(0, z, c), y: 0.07, z: 3 - z, size: 2, lit: 0.5 * hot, cool: 0.8 }, { x: X(n - 1, z, c), y: 0.07, z: 3 - z, size: 2, lit: 0.5 * hot, cool: 0.8 }); lines.push([base, base + 1])
        for (const it of k.l) { const on = ix(it.date) <= c.day + 0.99, a = stars.length; stars.push({ x: X(ix(it.date), z, c), y: 0.12, z: 3 - z, size: 13, lit: (on ? trust(it) : 0.12) * hot, cool: on ? 0 : 1 }); if (it.end) { stars.push({ x: X(ix(it.end), z, c), y: 0.12, z: 3 - z, size: 9, lit: (on ? 0.9 : 0.1) * hot, cool: 0 }); lines.push([a, a + 1]) } }
        const f = next.find((q) => q.trackId === k.id); if (f && c.day >= home) stars.push({ x: X(ix(f.date), z, c), y: 0.1, z: 3 - z, size: 11, lit: 0.45 * hot, cool: 1 })
      })
      curves.forEach((m, j) => { const l = [...m.p].reverse(); l.forEach((p, q) => { const on = ix(p.date) <= c.day + 0.99; stars.push({ x: X(ix(p.date), back, c), y: rise(m, p.value), z: 3 - back, size: 12, lit: (on ? 1 : 0.1) * (c.sel === T + j ? 1.2 : dim), cool: j ? 0.9 : 0.1 }); if (q > 0) lines.push([stars.length - 2, stars.length - 1]) }) })
      return { stars, lines, notes: [] }
    },
    find: (id) => { const i = things.findIndex((x) => x.id === id); return i < 0 ? null : [i, 0] },
    say: (c) => {
      const l = tracks.flatMap((k) => past(k.l, c).map((i) => ({ k, i }))).sort((a, b) => b.i.date.localeCompare(a.i.date)), f = next[0]
      if (l.length === 0) return { h: '那時還沒開始', p: '' }
      const m = curves[0], v = m ? past(m.p, c) : [], tail = m && v.length > 1 ? `${m.label}從 ${v[v.length - 1]!.value} 走到 ${v[0]!.value}${m.unit ?? ''}。` : ''
      return c.day >= home && f ? { h: f.overdue ? `${f.label}該來了` : `下次${f.label}大約在 ${sayMd(f.date)}`, p: `過去 ${f.basedOn} 次，平均隔 ${Math.round(f.intervalDays)} 天。${tail}` } : { h: `${l[0]!.k.label}：${l[0]!.i.label}`, p: `${when(l[0]!.i.date)}。${tail}` }
    },
    card: (i, at, day) => {
      if (i < T) { const k = tracks[i]!, l = past(k.l, { day }), it = l[at] ?? l[0]!, prev = l[at + 1]; return { title: k.label, state: `走過 ${l.length} 次。`, now: it.label, nowSub: `${when(it.date)}${it.end ? `到${sayMd(it.end)}` : ''}`, ...(it.note ?? it.sub ? { say: it.note ?? it.sub! } : {}), facts: [...(prev ? [{ text: '離上次', foot: `${dayNum(it.date) - dayNum(prev.date)} 天` }] : []), ...proof(t, it)], rows: l.map((x) => ({ text: x.label, foot: when(x.date), ix: ix(x.date) })), links: [...sourceLinks(t, it.src), wrong(t, it.label)] } }
      if (i < T + C) { const m = curves[i - T]!, l = past(m.p, { day }), p = l[at] ?? l[0]!, prev = l[at + 1], dv = prev ? Math.round((p.value - prev.value) * 100) / 100 : 0; return { title: m.label, state: `最低 ${m.lo}，最高 ${m.hi}${m.unit ?? ''}。`, now: `${p.value}${m.unit ?? ''}`, nowSub: when(p.date), facts: [...(prev ? [{ text: '跟前一次比', foot: dv === 0 ? '一樣' : `${dv > 0 ? '多' : '少'} ${Math.abs(dv)}${m.unit ?? ''}` }] : []), ...proof(t, p)], rows: l.map((x) => ({ text: `${x.value}${m.unit ?? ''}`, foot: when(x.date), ix: ix(x.date) })), links: sourceLinks(t, p.src) } }
      const f = next[i - T - C]!
      return { title: `下次${f.label}`, state: f.overdue ? '照過去的間隔，應該已經來了。' : `大約還有 ${f.inDays} 天。`, now: `大約 ${sayMd(f.date)}`, nowSub: `看過去 ${f.basedOn} 次，平均隔 ${clamp(Math.round(f.intervalDays), 1, 9999)} 天推的，不是真的排定。`, rows: [], turn: false }
    },
    note: (day) => { const x = tracks.flatMap((k) => k.l).find((i) => Math.floor(ix(i.date)) === day); return x && day !== home ? x.label : '' },
    hint: '一軌一艘船，光點是每一次；霧裡的是推估的下一次', turnHint: '左右拖動，看前一次', empty: '這張圖還是空的。',
  })
}
