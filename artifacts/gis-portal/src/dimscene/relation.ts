// 關係：夜海走馬燈。每個人一盞燈，燈紙上是你們一起做的事；太久沒碰面就漂遠、轉紅，能拉回岸邊試算。
import type { QuietPerson } from '../companion'
import type { RelationData } from '../relationView'
import { isSelf } from '../selfModel'
import { iconFor, type IconKey } from './icons'
import { ago, clamp, cut, dayIx, isoAt, keep, LAST, md, sayMd, seaX, spread, type Cell, type Ctx, type Put, type Say, type Story, type Thing } from './types'

/** feed companion 的 relationDays 一列；what／with 是 6.3.0 起的推送端才有 */
export interface RelationDay { date: string; name: string; type: 'face_to_face' | 'call' | 'text'; quality: string; what?: string; with?: string[] }
export function parseRelationDays(companion: unknown): RelationDay[] {
  const raw = (companion as { relationDays?: unknown } | null)?.relationDays
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is RelationDay => !!r && typeof r.date === 'string' && typeof r.name === 'string' && ['face_to_face', 'call', 'text'].includes(r.type) && typeof r.quality === 'string' && !isSelf(r.name))
    .map((r) => (Array.isArray(r.with) && r.with.some(isSelf) ? { ...r, with: r.with.filter((n) => !isSelf(n)) } : r))
}

interface Meet { ix: number; what: string; cell: Cell; mates: string[] }
interface Person { name: string; home: boolean; core: boolean; casual: boolean; gap: number; meets: Meet[]; ang: number }

const KINDS: ReadonlyArray<{ key: string; label: string; icon: IconKey; has: readonly IconKey[] }> = [
  { key: 'eat', label: '吃飯', icon: 'meal', has: ['meal', 'pot', 'coffee', 'cake'] },
  { key: 'out', label: '出門', icon: 'ride', has: ['ride', 'bike', 'car', 'ball', 'tree', 'hill', 'wave', 'shop', 'film', 'show', 'lift'] },
  { key: 'in', label: '在家', icon: 'home', has: ['home', 'fix', 'care', 'paint', 'moon', 'tv', 'pad', 'book', 'gift', 'talk'] },
  { key: 'call', label: '電話訊息', icon: 'phone', has: ['phone', 'msg'] },
]
const MAX_PEOPLE = 20, MAX_CASUAL = 6

export function meetOf(r: RelationDay, today: string): Meet {
  const ix = dayIx(r.date, today), foot = md(r.date), strong = r.quality !== 'none'
  if (r.quality === 'intimate') return { ix, what: '好時光', cell: { icon: 'moon', text: '好時光', foot, strong: true }, mates: [] }
  const what = typeof r.what === 'string' ? r.what.trim() : '', mates = Array.isArray(r.with) ? r.with.filter((x) => typeof x === 'string') : []
  const got = iconFor(what)
  if (r.type !== 'face_to_face') {
    const word = r.type === 'call' ? '電話' : '訊息'
    return { ix, what: what || (r.type === 'call' ? '通了電話' : '傳了訊息'), cell: { icon: r.type === 'call' ? 'phone' : 'msg', text: got.icon ? got.text : word, foot, strong }, mates }
  }
  return what ? { ix, what, cell: { ...got, foot, strong }, mates } : { ix, what: '見了面', cell: { icon: 'meet', text: '見面', foot, strong }, mates }
}

/** 跟後端 relationScore.careOf 同一條：平常間隔的 1.5 倍內滿分，3.5 倍歸零，每人先取到小數兩位 */
export const careOf = (since: number, gap: number): number => Math.round(clamp(1 - (since - 1.5 * gap) / (2 * gap), 0, 1) * 100) / 100

export function relationStory(today: string, relation: RelationData | null, days: readonly RelationDay[], quiet: readonly QuietPerson[], hide: ReadonlySet<string> | null = new Set()): Story {
  const by = new Map<string, RelationDay[]>()
  for (const r of days) by.set(r.name, [...(by.get(r.name) ?? []), r])
  const people: Person[] = []
  const add = (name: string, home: boolean, core: boolean, gap: number, last: string, lastWhat: string | null) => {
    if (people.length >= MAX_PEOPLE || people.some((p) => p.name === name)) return
    const meets = (by.get(name) ?? []).map((r) => meetOf(r, today))
    // 後端知道的最後一次比逐日紀錄新（或根本沒有逐日紀錄）時補上那一次
    if (meets.every((m) => m.ix < dayIx(last, today)) && /^\d{4}-\d{2}-\d{2}$/.test(last)) meets.push({ ix: dayIx(last, today), what: lastWhat || '見了面', cell: lastWhat ? { ...iconFor(lastWhat), foot: md(last), strong: true } : { icon: 'meet', text: '見面', foot: md(last), strong: true }, mates: [] })
    people.push({ name, home, core, casual: false, gap: Math.max(1, gap), meets: meets.filter((m) => m.ix <= LAST).sort((a, b) => b.ix - a.ix || Number(b.cell.strong) - Number(a.cell.strong)), ang: 0 })
  }
  for (const c of [...(relation?.core ?? [])].sort((a, b) => Number(b.daily) - Number(a.daily) || b.score - a.score)) add(c.name, c.daily, true, c.gapDays, c.lastDate, null)
  for (const q of quiet.slice(0, 5)) add(q.name, false, false, q.usualGapDays ?? 30, q.lastDate, q.lastEvent ?? null)
  // 核心圈以外、九十天內碰過面的人也各有一盞燈；太多就把最久的幾位合成一盞
  const rest = [...by].filter(([n]) => hide !== null && !hide.has(n) && !people.some((p) => p.name === n)).map(([name, l]) => ({ name, meets: l.map((r) => meetOf(r, today)).filter((m) => m.ix >= 0 && m.ix <= LAST).sort((a, b) => b.ix - a.ix) })).filter((x) => x.meets.length > 0).sort((a, b) => b.meets[0]!.ix - a.meets[0]!.ix)
  const room = Math.max(1, Math.min(MAX_CASUAL, MAX_PEOPLE - people.length)), solo = rest.length > room ? room - 1 : rest.length
  for (const x of rest.slice(0, solo)) people.push({ name: x.name, home: false, core: false, casual: true, gap: 30, meets: x.meets, ang: 0 })
  const many = rest.slice(solo)
  if (many.length > 0) people.push({ name: `其他 ${many.length} 人`, home: false, core: false, casual: true, gap: 30, meets: many.flatMap((x) => x.meets.map((m) => ({ ...m, what: `${x.name}：${m.what}`, cell: { ...m.cell, text: cut(x.name, 5) } }))).sort((a, b) => b.ix - a.ix), ang: 0 })
  const away = people.filter((p) => !p.home), home = people.filter((p) => p.home)
  away.forEach((p, i) => { p.ang = spread(i, away.length) }); home.forEach((p, i) => { p.ang = home.length < 2 ? -0.05 : (i / (home.length - 1) - 0.5) * Math.min(0.62, 0.25 * (home.length - 1)) })
  // 圖集有上限：每人最多幾格，新的優先
  const cap = Math.max(6, Math.floor(340 / Math.max(1, people.length)))
  for (const p of people) p.meets = p.meets.slice(0, cap)
  const things: Thing[] = people.map((p) => ({ id: p.name, name: p.name, shape: 'lantern', cells: p.meets.map((m) => m.cell) }))

  const first = (p: Person, day: number) => { const i = p.meets.findIndex((m) => m.ix <= day); return i < 0 ? p.meets.length : i }
  const seen = (p: Person, day: number) => p.meets.slice(first(p, day))
  const since = (p: Person, day: number): number | null => { const m = p.meets[first(p, day)]; return m ? day - m.ix : null }
  const ratio = (p: Person, day: number) => { const s = since(p, day); return p.home ? 0 : s === null ? 2.6 : s / p.gap }
  const care = (day: number, pulled: number | null) => {
    const own = people.filter((p) => p.core && !p.home)
    return own.length === 0 ? null : Math.round(100 * own.reduce((s, p) => { const d = since(p, day); return s + (people[pulled ?? -1] === p ? 1 : d === null ? 0 : careOf(d, p.gap)) }, 0) / own.length)
  }
  const mates = (i: number, at: number, day: number): Array<[number, number]> => {
    const p = people[i]!, m = seen(p, day)[at]
    if (!m) return []
    return m.mates.flatMap((n) => { const k = people.findIndex((x) => x.name === n); return k < 0 || k === i ? [] : [[k, Math.max(0, seen(people[k]!, day).findIndex((x) => x.ix === m.ix))] as [number, number]] }).slice(0, 3)
  }
  const spot = (i: number, c: Ctx): [number, number, number] => {
    const p = people[i]!
    if (p.home) return [p.ang * (c.narrow ? 5.6 : 7) + (c.narrow ? 0 : 0.2), 0.42, c.narrow ? 2.5 : 2.35]
    const r = c.pull === i ? 0 : ratio(p, c.day), D = 5.2 + 7 * Math.min(r, 1) + 9.5 * clamp(r - 1, 0, 1) + 9 * clamp((r - 2) / 3, 0, 1)
    return [seaX(p.ang, D, c.narrow), 0.5, 3 - D]
  }
  const put = (i: number, c: Ctx): Put => {
    const p = people[i]!, f = first(p, c.day), d = since(p, c.day), r = c.pull === i ? 0 : ratio(p, c.day)
    let [x, y, z] = spot(i, c)
    if (c.sel !== null && c.sel !== i) {
      const a = spot(c.sel, c), k = mates(c.sel, c.at, c.day).findIndex(([m]) => m === i)
      if (k >= 0) { x = a[0] + (c.narrow ? -0.62 - k * 0.12 : -1.25 - k * 0.35); y = 0.5; z = a[2] - (c.narrow ? 1.5 : 0.9) - k * 1.5 }
    }
    return { x, y, z, s: p.home ? 0.38 : 0.47, lit: p.home ? 1 : clamp(1.12 - r * 0.25, 0.34, 1), ember: clamp((r - 1) / 1.4, 0, 1), first: f, n: p.meets.length - f, sub: p.home ? '在家' : d === null ? '還沒碰面' : ago(d), late: r > 2, top: (p.home ? 0.38 : 0.47) * 1.6 }
  }
  const say = (c: Ctx): Say => {
    const o = people.filter((p) => !p.home && !p.casual).map((p) => ({ p, r: ratio(p, c.day), d: since(p, c.day) })).sort((a, b) => b.r - a.r), far = o.filter((x) => x.r > 2 && x.d !== null), near = o.filter((x) => x.r <= 1.5)
    if (c.pull !== null) {
      const p = people[c.pull]!, m = seen(p, c.day)[0], a = care(c.day, null), b = care(c.day, c.pull)
      return { h: p.core && a !== null && b !== null && b !== a ? `跟${cut(p.name, 8)}見一面，照顧率 ${a} 變 ${b}` : `跟${cut(p.name, 8)}見一面`, p: m ? `上次是 ${Math.round(c.day - m.ix)} 天前：${cut(m.what, 26)}。` : '這段時間還沒有碰面。' }
    }
    const k = KINDS.find((x) => x.key === c.chip)
    if (k) {
      const n = people.map((p) => ({ p, n: seen(p, c.day).filter((m) => m.ix > c.day - LAST - 1 && m.cell.icon && k.has.includes(m.cell.icon)).length })).sort((a, b) => b.n - a.n), top = n.filter((x) => x.n > 0), none = n.filter((x) => x.n === 0 && !x.p.home)
      return top.length === 0 ? { h: `這段時間沒有${k.label}`, p: '' } : { h: `${k.label}，最常跟${cut(top[0]!.p.name, 8)}`, p: `九十天裡，${top.slice(0, 3).map((x) => `${cut(x.p.name, 8)} ${x.n} 次`).join('、')}。${none.length > 0 ? `${none.slice(0, 2).map((x) => cut(x.p.name, 8)).join('、')}${none.length > 2 ? `等 ${none.length} 人` : ''}沒有過。` : ''}` }
    }
    if (o.length === 0 && people.some((p) => p.casual)) return { h: '海上有幾盞朋友的燈', p: '' }
    if (o.length === 0) return { h: '岸上的燈都亮著', p: '海上還沒有別人的燈。' }
    if (far.length === 0) return { h: '大家都在近海', p: `${near.length} 個人都在平常的節奏裡。` }
    return { h: `${far.slice(0, 2).map((x) => keep(cut(x.p.name, 8))).join('和')}漂得最遠`, p: `${cut(far[0]!.p.name, 8)}上次是 ${Math.round(far[0]!.d!)} 天前${near.length > 0 ? `，${near.length} 個人還在平常的節奏裡` : ''}。` }
  }
  return {
    scene: 'sea', things, turn: 'cells', put, say, mates,
    chips: KINDS.filter((k) => people.some((p) => p.meets.some((m) => m.cell.icon && k.has.includes(m.cell.icon)))).map(({ key, label, icon }) => ({ key, label, icon })),
    inChip: (i, chip, day) => { const k = KINDS.find((x) => x.key === chip); return k ? seen(people[i]!, day).findIndex((m) => m.cell.icon !== null && k.has.includes(m.cell.icon)) : 0 },
    canPull: (i, day) => !people[i]!.home && ratio(people[i]!, day) > 0.3,
    card: (i, at, day) => {
      const p = people[i]!, l = seen(p, day), m = l[at], r = ratio(p, day), d = since(p, day)
      const state = p.home ? '天天在一起，燈一直在岸上。' : d === null ? '這段時間還沒有碰面。' : p.casual ? `${ago(d)}碰面，不在核心圈裡。` : `${ago(d)}碰面，平常約每 ${Math.round(p.gap)} 天。${r <= 1.5 ? '還在平常的節奏裡。' : r <= 2.5 ? '開始往外漂了。' : '已經漂進霧裡。'}`
      return { title: p.name, state, ...(m ? { now: m.what, nowSub: sayMd(isoAt(m.ix, today)) + (m.mates.length > 0 ? `，還有${m.mates.join('、')}` : '') } : {}), rows: l.map((x) => ({ text: cut(x.what, 24), foot: md(isoAt(x.ix, today)), dim: !x.cell.strong, ix: x.ix })) }
    },
    note: (day) => {
      const by2 = new Map<string, string[]>()
      for (const p of people) if (!p.home) for (const m of p.meets) if (m.ix === day) by2.set(m.what, [...(by2.get(m.what) ?? []), p.name])
      return [...by2].slice(0, 2).map(([w, n]) => `${n.join('、')}靠岸了：${cut(w, 20)}`).join('；')
    },
    rough: () => 0.4, hint: '把遠的燈拉回岸邊試試', turnHint: '左右拖動燈，翻你們的回憶',
    empty: '還沒有相處的紀錄。跟 HERMES 說今天和誰做了什麼，這裡就會亮起一盞燈。',
  }
}
