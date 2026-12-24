// 思想之海（#thought，6.6.0）的純邏輯：每個想法站在海上的哪裡、哪些是同一個念頭、字怎麼說。
// 不碰 DOM、不畫圖；引擎在 dimscene/thoughtSea.ts，頁面在 ThoughtStage.tsx。
import type { OriginKey, Outcome, ThoughtIdea, ThoughtPayload } from './thoughtModel'

export type SeaMode = 'all' | 'back' | 'open' | 'drop'
export const SEA_MODES: readonly SeaMode[] = ['all', 'back', 'open', 'drop']
export const MODE_LABEL: Record<SeaMode, string> = { all: '整片海', back: '回來過的', open: '還在漂的', drop: '沉下去的' }

const SAY: Record<string, string> = { done: '做成了', dropped: '放下了', shelved: '先擱著', absorbed: '併進別的想法', doing: '在做', evaluating: '在評估', new: '還沒動手' }
const SAY_B: Record<Outcome, string> = { land: '做成了', drop: '放下了', open: '還在想' }
export const sayStatus = (x: Pick<ThoughtIdea, 's' | 'b'>): string => SAY[x.s] ?? SAY_B[x.b]

export interface SeaWord {
  id: string; t: string; w: string; o: OriginKey; b: Outcome; s: string; born: string
  /** 幾天前想到的 */
  age: number
  /** 第幾道洋流（來源）；沒歸類是 -1 */
  lane: number
  /** 固定的亂數 0～1：漂的節奏、沒歸類時的左右 */
  h: number
  /** 屬於第幾條念頭；沒有是 -1 */
  thread: number
  /** 標題底下的小字 */
  foot: string
}
/** 同一個念頭的每一次，舊到新（words 的索引） */
export interface SeaThread { name: string; note: string; words: number[] }
export interface Sea { words: SeaWord[]; threads: SeaThread[]; lanes: { k: OriginKey; name: string; n: number }[] }

const DAY = 864e5
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
const hash = (t: string): number => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296 }
export const seaDate = (iso: string): string => `${Number(iso.slice(5, 7))} 月 ${Number(iso.slice(8, 10))} 日`
export const seaAgo = (d: number): string => (d < 1 ? '今天' : `${d} 天前`)

/** 哪些想法是同一個念頭：人工整理的 returns，加上每個想法自己記的「接著哪個想法」。兩條整理過的不會被接成一條。 */
export function threadsOf(p: Pick<ThoughtPayload, 'ideas' | 'returns'>): { name: string; note: string; ids: string[] }[] {
  const have = new Set(p.ideas.map((x) => x.id)), of = new Map<string, number>()
  const all: { name: string; note: string; ids: string[] }[] = []
  for (const r of p.returns) {
    const ids = [...new Set(r.chain)].filter((id) => have.has(id) && !of.has(id))
    if (ids.length < 2) continue
    ids.forEach((id) => of.set(id, all.length)); all.push({ name: r.name, note: r.note, ids })
  }
  for (const x of p.ideas) for (const f of x.f) {
    if (!have.has(f) || f === x.id) continue
    const a = of.get(f), b = of.get(x.id)
    if (a === undefined && b === undefined) { of.set(f, all.length); of.set(x.id, all.length); all.push({ name: '', note: '', ids: [f, x.id] }); continue }
    if (a === undefined || b === undefined) { const i = (a ?? b)!, id = a === undefined ? f : x.id; of.set(id, i); all[i]!.ids.push(id); continue }
    if (a === b || (all[a]!.name && all[b]!.name)) continue
    const [to, gone] = all[b]!.name ? [b, a] : [a, b]
    all[gone]!.ids.forEach((id) => of.set(id, to)); all[to]!.ids.push(...all[gone]!.ids); all[gone]!.ids = []
  }
  return all.filter((t) => t.ids.length > 1)
}

export function buildSea(p: ThoughtPayload, todayIso: string): Sea {
  const now = ms(todayIso), seen = new Set<string>()
  const lanes = p.sources.filter((s) => s.k !== '?').map((s) => ({ k: s.k, name: s.name, n: p.ideas.filter((x) => x.o === s.k).length })).filter((s) => s.n > 0)
  const words = p.ideas.filter((x) => !Number.isNaN(ms(x.born)) && !seen.has(x.id) && seen.add(x.id)).map((x): SeaWord => ({
    id: x.id, t: x.t, w: x.w, o: x.o, b: x.b, s: x.s, born: x.born.slice(0, 10), age: Math.max(0, Math.round((now - ms(x.born)) / DAY)), lane: lanes.findIndex((l) => l.k === x.o), h: hash(x.id), thread: -1, foot: '',
  })).sort((a, b) => a.age - b.age || (a.id < b.id ? 1 : -1))
  const at = new Map(words.map((w, i) => [w.id, i]))
  const threads = threadsOf(p).map((t): SeaThread => ({ name: t.name, note: t.note, words: t.ids.flatMap((id) => at.get(id) ?? []).sort((a, b) => b - a) })).filter((t) => t.words.length > 1)
    .sort((a, b) => a.words.at(-1)! - b.words.at(-1)!)
  threads.forEach((t, i) => { t.words.forEach((w) => { words[w]!.thread = i }); t.name ||= words[t.words.at(-1)!]!.t })
  words.forEach((w, i) => {
    const t = threads[w.thread], say = sayStatus(w)
    w.foot = t && t.words.at(-1) === i ? `想了 ${t.words.length} 次，${say}`
      : w.b !== 'open' ? `${Number(w.born.slice(5, 7))}/${Number(w.born.slice(8, 10))} ${say}`
        : w.age < 1 ? '今天才想到' : fresh(w) ? `漂了 ${w.age} 天` : `${say}，${w.age} 天`
  })
  return { words, threads, lanes }
}

/** 還沒動手的才會越漂越紅；在做、在評估的不催 */
export const fresh = (w: Pick<SeaWord, 'b' | 's'>): boolean => w.b === 'open' && w.s !== 'doing' && w.s !== 'evaluating'

export const inMode = (w: SeaWord, mode: SeaMode, from: OriginKey | null): boolean => (mode === 'all' || (mode === 'back' ? w.thread >= 0 : w.b === mode)) && (!from || w.o === from)

export interface SeaSpots { /** 每個字的 [左右, 遠近]；不在這種看法裡是 null */ at: ([number, number] | null)[]; /** 字多寬 */ size: number; /** 最遠的字在哪（負的） */ depth: number }
/** 越外海越久以前，左右大致是從哪個方向來的；靠太近的互相讓開 */
export function seaSpots(sea: Sea, mode: SeaMode, from: OriginKey | null, aspect: number): SeaSpots {
  const narrow = aspect < 0.8, wide = narrow ? 0.85 : Math.min(5.6, Math.max(2.7, 2.25 * aspect)), size = narrow ? 2.3 : 2.7 * Math.min(1, Math.max(0.8, aspect / 1.65))
  const at: ([number, number] | null)[] = sea.words.map(() => null)
  if (mode === 'back') {
    let z = -0.4
    if (narrow) sea.threads.forEach((t, j) => { [...t.words].reverse().forEach((w, k) => { at[w] = [(j % 2 ? 0.5 : -0.5) + (k % 2 ? 0.25 : 0), z]; z -= 2.9 }); z -= 1.2 })
    else for (let r = 0; r < sea.threads.length; r += 4) {
      const row = sea.threads.slice(r, r + 4), long = Math.max(...row.map((t) => t.words.length))
      row.forEach((t, j) => [...t.words].reverse().forEach((w, k) => { at[w] = [(((j + 0.5) / row.length) * 2 - 1) * wide * (1.02 + k * 0.16), z - (j % 2) * 2.3 - k * 4.7] }))
      z -= (long - 1) * 4.7 + 6.4
    }
  } else {
    const list = sea.words.flatMap((w, i) => (inMode(w, mode, from) ? [i] : [])), gap = (mode === 'all' && !from ? 1.45 : narrow ? 1.9 : 1.6) * (narrow && mode === 'all' ? 1.35 : 1), far = size * 1.07, edge = wide * 1.04
    const put = list.map((i, n): [number, number] => { const w = sea.words[i]!; return [(w.lane < 0 ? w.h * 2 - 1 : ((w.lane + 0.5) / sea.lanes.length) * 2 - 1) * wide, -n * gap] })
    for (let r = 0; r < 40; r++) for (let i = 0; i < put.length; i++) for (let j = i + 1; j < Math.min(put.length, i + 5); j++) {
      const a = put[i]!, b = put[j]!, dz = Math.abs(a[1] - b[1])
      if (dz > 4.2) break
      const dx = b[0] - a[0] || 0.01 * (sea.words[list[j]!]!.h - 0.5), need = far * (1.04 - dz * 0.09) - Math.abs(dx)
      if (need > 0) { const s = Math.sign(dx) * need * 0.5; a[0] = Math.min(edge, Math.max(-edge, a[0] - s)); b[0] = Math.min(edge, Math.max(-edge, b[0] + s)) }
    }
    list.forEach((i, n) => { at[i] = put[n]! })
  }
  return { at, size, depth: Math.min(0, ...at.map((x) => x?.[1] ?? 0)) }
}

export const modeCount = (sea: Sea, mode: SeaMode): number => (mode === 'back' ? sea.threads.length : sea.words.filter((w) => inMode(w, mode, null)).length)
export function seaTitle(sea: Sea, mode: SeaMode, from: OriginKey | null): string {
  const n = modeCount(sea, mode)
  if (from) return `從「${sea.lanes.find((l) => l.k === from)?.name ?? ''}」來的，${sea.words.filter((w) => w.o === from).length} 個`
  if (mode === 'all') return `${n} 個想法，${modeCount(sea, 'open')} 個還在漂`
  if (mode === 'back') return n ? `${n} 個念頭，後來又回來找你` : '還沒有念頭回來過'
  if (mode === 'drop') return n ? `${n} 個沉下去了，手划過去會浮上來` : '沒有想法沉下去'
  const old = sea.words.filter(fresh).at(-1)
  return n === 0 ? '每個想法都有了結果' : old && old.age > 0 ? `漂最久的放了 ${old.age} 天` : `${n} 個還在漂`
}
export const SEA_HINT: Record<SeaMode, string> = {
  all: '往上滾或往下拉，開向過去。點一個字靠過去；有光連著的，浪會帶你走到現在',
  back: '點其中一個，浪從第一次想到的地方推過來', open: '越外海漂越久、越紅。點一個，看當初為什麼想做', drop: '滑過水面，沉下去的會浮上來',
}
