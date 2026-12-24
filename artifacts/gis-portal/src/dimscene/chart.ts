// 一題知識＝一張航線圖。步驟是一根根浮出水面的石柱、從腳邊排到遠方；判斷點是燈塔，踩過的坑是暗礁，常見誤解是霧裡的船，還不知道的是霧裡的島，走過的案例跟在旁邊，出處是瓶中信。
import { bulletId, cleanGrowthText, displayOf, matchClaims, parseBodyWithMarkers, type Bullet, type Topic } from '../knowledgeViewModel'
import { thingHash } from '../timeRulerModel'
import { diagramStory } from './diagram'
import { docFacts, docLinks, sourceLinks } from './papers'
import { cut, dayIx, LAST, md, room, seaX, type CardLink, type CardRow, type Put, type Star, type Story, type Thing } from './types'

type Role = 'step' | 'tower' | 'reef' | 'mist' | 'goal' | 'unknown' | 'case' | 'source' | 'doc'
interface Line { text: string; more?: string; sub?: string; foot?: string; ix: number; facts?: CardRow[]; links?: CardLink[] }
interface Mark { id: string; role: Role; name: string; what: string; lines: Line[]; k: number; of: number; docs?: boolean }
const MAX_STEPS = 9, MAX_REEFS = 4

export function topicStory(today: string, t: Topic | null): Story {
  const p = t?.body ? parseBodyWithMarkers(t.body) : null, claims = p && t?.claims ? matchClaims(p, t.claims) : new Map<string, never>()
  const say1 = (key: Parameters<typeof bulletId>[0], b: Bullet, i = 0): Line => {
    const c = claims.get(bulletId(key, i)), shown = displayOf(b, c), ix = c ? dayIx((c as { firstSeen: string }).firstSeen, today) : -9999, src = b.refs.map((n) => t!.sources[n - 1]?.title).filter(Boolean)
    const half = b.when && b.then ? [b.when, b.then] : b.trap && b.avoid ? [b.trap, b.avoid] : b.myth && b.truth ? [b.myth, b.truth] : null
    return { text: half ? half[0]! : shown.text, ...(half ? { more: half[1]! } : {}), sub: [shown.mark === 'disputed' ? '你說過這句有誤' : shown.mark === 'added' ? '你補充的' : '', b.single ? '只有一個例子' : '', src[0] ? `出自「${cut(src[0], 18)}」${src.length > 1 ? `等 ${src.length} 份` : ''}` : ''].filter(Boolean).join('，'), ix: ix > LAST ? LAST : ix, links: sourceLinks(t!, b.refs) }
  }
  const marks: Mark[] = []
  const add = (id: string, role: Role, name: string, what: string, lines: Line[], k = 0, of = 1) => { if (lines.length > 0) marks.push({ id, role, name, what, lines, k, of }) }
  if (t && p) {
    const all = (key: 'steps' | 'how' | 'prep' | 'decisions' | 'pitfalls' | 'caution' | 'myths' | 'what' | 'why' | 'unknown' | 'examples') => p[key].map((b, i) => say1(key, b, i))
    const steps = p.steps.length > 0 ? all('steps') : all('how')
    const near = p.prep.length > 0 ? [{ name: '出發前', lines: all('prep') }] : []
    // 太多步就把後面的併進最後一根
    const cutAt = MAX_STEPS - near.length, route = steps.length > cutAt ? [...steps.slice(0, cutAt - 1).map((x) => [x]), steps.slice(cutAt - 1)] : steps.map((x) => [x]), n = route.length + near.length
    near.forEach((x) => add('prep', 'step', x.name, '開工前先準備好', x.lines, 0, n))
    route.forEach((l, i) => {
      const s = p.steps.length > 0 ? t.steps?.[i] : undefined, no = i + 1
      if (s && l.length === 1) l[0] = { ...l[0]!, facts: [...docFacts(s.docs), ...s.why.rules.slice(0, 2).map((r) => ({ text: r.article, foot: cut(r.text, 40) })), ...s.why.pitfalls.slice(0, 1).map((r) => ({ text: '小心', foot: cut(r.text, 40) })), ...(s.cases[0] ? [{ text: '做過', foot: s.cases.slice(0, 2).map((c) => cut(c.case, 12)).join('、') }] : [])], links: [...docLinks(s.docs), ...s.why.insights.slice(0, 1).map((r) => ({ label: '看那則心得', hash: thingHash('insight', r.insightId) })), ...(l[0]!.links ?? [])] }
      add(`s${no}`, 'step', cut((s?.title ?? l[0]!.text).split(/[：:，,。（(]/)[0]!, 10), `第 ${no} 步${l.length > 1 ? `到第 ${no + l.length - 1} 步` : ''}，共 ${steps.length} 步`, l, i + near.length, n)
      if (l.length === 1 && s && s.docs.length > 0) marks[marks.length - 1]!.docs = true
    })
    add('goal', 'goal', p.format === 'concept' ? '這是什麼' : '為什麼要做', '航線的目的地', [...(p.summary ? [say1('summary', p.summary)] : []), ...all('why'), ...all('what')])
    add('tower', 'tower', '判斷點', '走到這裡要選一邊', all('decisions'))
    const traps = [...all('pitfalls'), ...all('caution')], reefs = traps.length > MAX_REEFS ? [...traps.slice(0, MAX_REEFS - 1).map((x) => [x]), traps.slice(MAX_REEFS - 1)] : traps.map((x) => [x])
    reefs.forEach((l, i) => add(`r${i}`, 'reef', cut(l[0]!.text, 9), '這裡觸過礁', l, i, reefs.length))
    add('mist', 'mist', '常見誤解', '霧裡看起來像真的', all('myths'))
    add('unknown', 'unknown', '還不知道的', '還沒有人走到那裡', all('unknown'))
    add('case', 'case', '走過的例子', '真的照這條路走過', all('examples'))
    if (marks.length === 1 && p.other) add('other', 'step', '內容', '', p.other.split(/\n+/).filter((x) => x.trim()).slice(0, 12).map((x) => ({ text: x.replace(/^[#\-*\s]+/, ''), ix: -9999 })))
    add('source', 'source', '出處', '這一題從這些紀錄長出來', t.sources.slice(0, 24).map((s) => { const d = s.date ?? (s.month ? `${s.month}-01` : null); return { text: s.title, ...(s.case ? { sub: s.case, } : {}), links: [{ label: '看原文', hash: thingHash('source', s.id) }, ...(s.case ? [{ label: '看那件案子', hash: thingHash('case', s.case) }] : [])], foot: d ? md(d) : '', ix: d ? dayIx(d, today) : -9999 } }).sort((a, b) => b.ix - a.ix))
  }
  // 範本裝在瓶子裡，漂在用得到它的那一步旁邊；放不下的在那一步的字裡一樣拿得到
  const withDocs = marks.filter((m) => m.docs)
  for (const m of withDocs.slice(0, Math.max(0, 22 - marks.length))) { const docs = t!.steps![Number(m.id.slice(1)) - 1]!.docs; marks.push({ id: `d-${m.id}`, role: 'doc', name: '範本', what: `第 ${m.id.slice(1)} 步「${m.name}」用得到`, k: m.k, of: m.of, lines: docs.map((x) => ({ text: x.family, foot: x.docType, sub: x.others > 0 ? `另有 ${x.others} 個舊版` : '', ix: -9999, links: docLinks([x]) })) }) }
  // 較晚寫上去的排前面，拖回過去時先消失
  for (const m of marks) if (m.lines.length > 1 && m.role !== 'step') m.lines.sort((a, b) => b.ix - a.ix)
  const SHAPE = { step: 'stone', tower: 'tower', reef: 'stone', mist: 'boat', goal: 'isle', unknown: 'isle', case: 'boat', source: 'bottle', doc: 'bottle' } as const
  const things: Thing[] = marks.map((m) => ({ id: m.id, name: m.name, shape: SHAPE[m.role], ...(m.role === 'goal' ? { land: 'peaks' as const } : m.role === 'unknown' ? { land: 'mesa' as const } : {}), cells: m.lines.map((l) => ({ icon: null, text: SHAPE[m.role] === 'isle' ? '' : cut(m.role === 'step' && m.lines.length === 1 && m.id !== 'prep' ? m.name : l.text, m.role === 'step' ? 12 : 16), foot: m.role === 'step' && /^s\d/.test(m.id) ? `第 ${m.id.slice(1)} 步` : l.foot ?? '', strong: true })) }))
  const stand = (x: number, z: number, s: number, top: number): Pick<Put, 'x' | 'y' | 'z' | 's' | 'tall'> => ({ x, y: top - 3.2, z, s, tall: 3.2 })
  const spot = (m: Mark, w: boolean): Pick<Put, 'x' | 'y' | 'z' | 's' | 'tall' | 'top' | 'zoom'> => {
    const q = m.of < 2 ? 0.5 : m.k / (m.of - 1), at = (a: number, D: number): [number, number] => [seaX(a, D, w), 3 - D]
    switch (m.role) {
      case 'step': { const D = 4.9 + q * (w ? 15 : 13.5), [x, z] = at(Math.sin(q * 6 + 0.9) * (w ? 0.62 : 0.52) - (w ? 0 : 0.2), D); return { ...stand(x, z, w ? 0.5 : 0.56, 0.95), top: 3.32, zoom: 4.8 } }
      case 'tower': { const [x, z] = at(w ? 0.95 : 0.98, 17); return { ...stand(x, z, 0.98, 2.9), top: 3.7, zoom: 8.5 } }
      case 'reef': { const [x, z] = at([0.6, -0.95, 0.72, -0.98][m.k % 4]!, 6 + m.k * 3.6); return { ...stand(x, z, 0.6, 0.72), top: 3.3, zoom: 4.8 } }
      case 'mist': { const [x, z] = at(-0.95, 21); return { x, y: 0.98, z, s: 0.8, top: 0.95, zoom: 5 } }
      case 'case': { const [x, z] = at(w ? 0.85 : 0.52, w ? 18 : 20); return { x, y: 0.98, z, s: 0.58, top: 0.95, zoom: 4.7 } }
      case 'goal': { const [x, z] = at(0.16, 27); return { x, y: 1.3, z, s: 1.9, top: 3.1, zoom: 9 } }
      case 'unknown': { const [x, z] = at(-0.66, 29); return { x, y: 1.1, z, s: 1.5, top: 2.5, zoom: 8 } }
      case 'doc': { const D = 4.9 + q * (w ? 15 : 13.5), [x, z] = at(Math.sin(q * 6 + 0.9) * (w ? 0.62 : 0.52) - (w ? 0 : 0.2), D); return { x: x + (w ? 0.95 : 1.25) * (m.k % 2 ? -1 : 1), y: 0.4, z: z + 0.5, s: 0.42, top: 0.8, zoom: 3.4 } }
      default: { const [x, z] = at(w ? -0.7 : 0.98, 4.7); return { x, y: 0.5, z, s: 0.66, top: 1.2, zoom: 4.2 } }
    }
  }
  const seen = (m: Mark, day: number) => m.lines.filter((l) => l.ix <= day).length, grown = (t?.growth ?? []).map((g) => ({ ix: dayIx(g.date, today), text: cleanGrowthText(g.text) }))
  const LOOK: Record<Role, { lit: number; ember?: number; fog?: number }> = { step: { lit: 1 }, tower: { lit: 1 }, reef: { lit: 0.95, ember: 1 }, mist: { lit: 0.6, fog: 0.75 }, goal: { lit: 0.75 }, unknown: { lit: 0.3, fog: 0.85 }, case: { lit: 0.8 }, source: { lit: 0.8 }, doc: { lit: 1 } }
  const steps = marks.filter((m) => m.role === 'step' && m.id !== 'prep').length, traps = marks.filter((m) => m.role === 'reef').reduce((n, m) => n + m.lines.length, 0)
  const only = (r: Role) => (r === 'step' || r === 'goal' ? 'route' : r === 'reef' || r === 'mist' ? 'care' : r === 'tower' ? 'choose' : r === 'case' || r === 'source' ? 'proof' : r === 'doc' ? 'docs' : 'dark')
  const story = room({
    things, flow: true, wide: '看整張航線圖', unit: '份紀錄', rough: () => 0.24, count: () => t?.docs ?? 0,
    put: (i, c) => { const m = marks[i]!, n = seen(m, c.day); return n === 0 ? null : { ...spot(m, c.narrow), ...LOOK[m.role], ...(m.role === 'mist' ? { tilt: 0.1 } : m.role === 'source' || m.role === 'doc' ? { tilt: -0.18 } : {}), first: m.role === 'step' ? 0 : m.lines.length - n, n, sub: m.role === 'step' ? (m.id === 'prep' ? '先備好' : `第 ${m.id.slice(1)} 步`) : m.role === 'reef' ? '踩過的坑' : `${n} ${m.role === 'source' || m.role === 'doc' ? '份' : '條'}` } },
    chips: [{ key: 'route', label: '怎麼走', icon: null }, { key: 'choose', label: '怎麼選', icon: null }, { key: 'care', label: '要避開', icon: null }, { key: 'docs', label: '拿範本', icon: null }, { key: 'proof', label: '憑什麼', icon: null }].filter((k) => marks.some((m) => only(m.role) === k.key)),
    inChip: (i, chip) => (only(marks[i]!.role) === chip || (chip === 'docs' && marks[i]!.docs) ? 0 : -1),
    ...(marks.some((m) => m.role === 'tower') ? { beam: () => 0.5 } : {}),
    say: (c) => {
      const l = (k: string) => marks.filter((m) => only(m.role) === k)
      if (c.chip === 'care') return { h: `有 ${l('care').reduce((n, m) => n + m.lines.length, 0)} 個地方要避開`, p: cut(l('care')[0]?.lines[0]?.text ?? '', 44) }
      if (c.chip === 'choose') return { h: `有 ${l('choose')[0]?.lines.length ?? 0} 個地方要選邊`, p: cut(l('choose')[0]?.lines[0]?.text ?? '', 44) }
      if (c.chip === 'docs') { const l = withDocs.flatMap((m) => t!.steps![Number(m.id.slice(1)) - 1]!.docs); return { h: `有 ${l.length} 份範本拿得走`, p: `${[...new Set(l.map((x) => x.family))].slice(0, 4).join('、')}。` } }
      if (c.chip === 'proof') return { h: `出自 ${t!.docs} 份紀錄`, p: t!.firstMonth && t!.lastMonth ? `從 ${t!.firstMonth} 到 ${t!.lastMonth}。` : '' }
      return { h: t?.name ?? '', p: `${p?.summary ? `${cut(p.summary.text, 70).replace(/[。…]$/, '')}。` : ''}${steps > 0 ? `${steps} 步走到${traps > 0 ? `，沿路 ${traps} 處暗礁` : ''}。` : ''}` }
    },
    // 航線：一根接一根的光，最後連到目的地
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = []
      marks.forEach((m) => { if ((m.role !== 'step' && m.role !== 'goal') || seen(m, c.day) === 0) return; const q = spot(m, c.narrow); stars.push({ x: q.x, y: m.role === 'goal' ? q.s * 0.9 : q.y + 3.24, z: q.z, size: 16, lit: (c.sel === null ? 0.9 : 0.35) * (c.chip && c.chip !== 'route' ? 0.2 : 1), cool: 0 }); if (stars.length > 1) lines.push([stars.length - 2, stars.length - 1]) })
      return { stars, lines, notes: [] }
    },
    find: (id) => { const i = marks.findIndex((m) => m.id === id); return i < 0 ? null : [i, 0] },
    card: (i, at, day) => {
      const m = marks[i]!, l = (m.role === 'step' ? m.lines : m.lines.filter((x) => x.ix <= day))[at] ?? m.lines[0]!, word = { tower: ['如果', '就'], reef: ['坑', '避開的辦法'], mist: ['以為', '其實'] } as Partial<Record<Role, [string, string]>>, w = word[m.role]
      return { title: m.name, state: `${m.what}。`, now: l.more && w ? `${w[0]}${m.role === 'reef' ? '：' : ''}${l.text}` : l.text, ...(l.more && w ? { say: `${w[1]}${m.role === 'reef' ? '：' : ''}${l.more}` } : {}), ...(l.sub ? { nowSub: l.sub } : {}), ...(l.facts ? { facts: l.facts } : {}), rows: [], turn: ['往下走', '往回走'], links: [...(l.links ?? []), ...(m.role === 'source' || m.role === 'doc' ? [] : [{ label: '跟 HERMES 說這句不對', ask: `知識「${t!.name}」裡這句不對：「${l.text}」。應該是：` }])] }
    },
    note: (day) => { const x = grown.find((g) => g.ix === day); return x ? cut(x.text, 34) : '' },
    hint: '沿著光走就是步驟，點石柱看怎麼做', turnHint: '左右拖動，沿著航線走', empty: t ? '這一題還沒有寫成頁面。' : '找不到這一題。',
  })
  const view = t ? diagramStory(today, t) : null
  if (!view) return story
  // 還沒寫成頁面但已經有圖的，直接看圖
  return story.things.length === 0 ? view.story : { ...story, views: [{ key: 'walk', label: '走一遍', story }, { key: 'whole', label: view.label, story: view.story }] }
}
