// 心智：星空。一則心得一顆星，同一群連成星座；越新越亮，修正與推翻是冷光。想法是靠近海面的一群小星，做完的變暖。
import type { IdeaItem } from '../boardApi'
import { RELATION_LABEL, type Insight, type InsightData, type InsightRelation } from '../insightModel'
import { thingHash } from '../timeRulerModel'
import type { IconKey } from './icons'
import { ago, cut, dayIx, hash, isoAt, LAST, md, sayMd, spread, type CardRow, type Ctx, type Say, type Spot, type Star, type Story, type Thing } from './types'

const EYE: [number, number, number] = [0, 1.7, 10], R = 30, MAX_GROUPS = 9, MAX_STARS = 60, MAX_IDEAS = 30
const dome = (az: number, el: number, r = R): [number, number, number] => [EYE[0] + Math.sin(az) * Math.cos(el) * r, EYE[1] + Math.sin(el) * r, EYE[2] - Math.cos(az) * Math.cos(el) * r]
interface One { ix: number; text: string; rel: InsightRelation | null; done: number | null; ref: Insight | IdeaItem; du: number; dv: number; up: number | null }
interface Group { id: string; name: string; idea: boolean; az: number; el: number; list: One[] }
const REL: ReadonlyArray<{ key: InsightRelation; icon: IconKey | null }> = [{ key: 'new', icon: 'star' }, { key: 'reinforce', icon: null }, { key: 'refine', icon: null }, { key: 'overturn', icon: null }]

export function mindStory(today: string, data: InsightData | null, ideas: readonly IdeaItem[], want: string | null = null): Story {
  const groups: Group[] = []
  const names = new Map((data?.clusters ?? []).map((c) => [c.id, c.name]))
  const by = new Map<string, Insight[]>()
  for (const x of data?.insights ?? []) if (dayIx(x.date, today) <= LAST) by.set(x.cluster, [...(by.get(x.cluster) ?? []), x])
  const top = [...by].sort((a, b) => b[1].length - a[1].length).slice(0, MAX_GROUPS)
  top.forEach(([id, raw], g) => {
    const list = [...raw].sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '')).filter((x, n) => n < MAX_STARS || x.id === want), threads = [...new Set(list.map((x) => x.thread))]
    // 一條脈絡一根枝：從中心往外，越新越外面
    const ones = list.map((x): One => {
      const t = threads.indexOf(x.thread), own = list.filter((y) => y.thread === x.thread), k = own.length - 1 - own.indexOf(x)
      const a = (t / threads.length) * Math.PI * 2 + hash(id) * 6 + (hash(x.id) - 0.5) * 0.7, r = 0.04 + (k + (hash(`${x.id}r`) * 0.6)) * 0.045 + (threads.length > 5 ? (t % 3) * 0.02 : 0), rr = 0.19 * (1 - Math.exp(-r / 0.13))
      const parent = x.parent ? list.findIndex((y) => y.id === x.parent) : -1, prev = own[own.indexOf(x) + 1]
      return { ix: dayIx(x.date, today), text: x.text, rel: x.relation, done: null, ref: x, du: Math.cos(a) * rr * 1.25, dv: Math.sin(a) * rr, up: parent >= 0 ? parent : prev ? list.indexOf(prev) : null }
    })
    const az = 0.25 + spread(g, top.length) * Math.min(0.95, 0.2 + top.length * 0.07)
    groups.push({ id, name: names.get(id) ?? '其他心得', idea: false, az, el: az < -0.05 ? 0.2 + (g % 2) * 0.05 : 0.27 + (g % 3) * 0.11, list: ones })
  })
  const fresh = ideas.filter((x) => !x.backfill && !x.mergedInto && dayIx(x.bornAt, today) <= LAST).sort((a, b) => b.bornAt.localeCompare(a.bornAt)).slice(0, MAX_IDEAS)
  if (fresh.length > 0) {
    groups.push({
      id: 'ideas', name: '想法', idea: true, az: 0.1, el: 0.115, list: fresh.map((x): One => {
        const d = (x.history ?? []).find((h) => h.status === 'done')?.at
        return { ix: dayIx(x.bornAt, today), text: x.title, rel: null, done: x.status === 'done' ? dayIx(d ?? x.lastMentioned, today) : null, ref: x, du: (hash(x.id) - 0.5) * 1.1, dv: (hash(`${x.id}v`) - 0.5) * 0.09, up: null }
      }),
    })
  }
  const things: Thing[] = groups.map((g) => ({ id: g.id, name: g.name, shape: 'star', cells: [] }))
  const first = (g: Group, day: number) => { const i = g.list.findIndex((x) => x.ix <= day); return i < 0 ? g.list.length : i }
  const seen = (g: Group, day: number) => g.list.slice(first(g, day))
  const spot = (g: Group, x: One, narrow: boolean): [number, number, number] => dome(g.az * (narrow ? 0.8 : 1) + x.du, g.el + x.dv)
  const relOk = (x: One, chip: string | null) => chip === null || x.rel === chip
  /** 這一則在哪一群、那天看得到的第幾格 */
  const spotOf = (x: One, day: number): Spot => { const i = groups.findIndex((g) => g.list.includes(x)); return [i, groups[i]!.list.indexOf(x) - first(groups[i]!, day)] }
  const state = (x: One, day: number) => (x.rel ? RELATION_LABEL[x.rel] : x.done !== null && x.done <= day ? '做完了' : '還在想')
  const told = (links: NonNullable<Say['links']>) => ({ p: links.map((x) => x.text).join(''), links })
  const say = (c: Ctx): Say => {
    const own = groups.filter((g) => !g.idea), all = own.flatMap((g) => seen(g, c.day)), chip = REL.find((r) => r.key === c.chip)
    if (chip) {
      const l = all.filter((x) => x.rel === chip.key).sort((a, b) => b.ix - a.ix)
      return { h: l.length > 0 ? `${RELATION_LABEL[chip.key]}過 ${l.length} 則心得` : `還沒有${RELATION_LABEL[chip.key]}的心得`, ...told(l[0] ? [{ text: `最近一則：${cut(l[0].text, 34)}`, to: spotOf(l[0], c.day) }] : []) }
    }
    const month = own.map((g) => ({ g, n: seen(g, c.day).filter((x) => x.ix > c.day - 30).length })).sort((a, b) => b.n - a.n)[0], last = [...all].sort((a, b) => b.ix - a.ix)[0], idea = groups.find((g) => g.idea), born = idea ? seen(idea, c.day).filter((x) => x.ix > c.day - 7) : []
    if (!last) return { h: '天上還沒有星', p: '' }
    return {
      ...(month && month.n > 0 ? { h: `最近想得最多的是「${cut(month.g.name, 12)}」`, hTo: [groups.indexOf(month.g), 0] as const } : { h: '這個月的天空很安靜' }),
      ...told([{ text: `最新一顆：${cut(last.text, 30)}${/[。！？]$/.test(last.text) ? '' : '。'}`, to: spotOf(last, c.day) }, ...(born[0] ? [{ text: `這七天冒出 ${born.length} 個新想法。`, to: spotOf(born[0], c.day) }] : [])]),
    }
  }
  return {
    scene: 'sky', things, turn: 'cells', say, unit: '則心得', wide: '看整片天空',
    count: (day) => groups.filter((g) => !g.idea).reduce((n, g) => n + seen(g, day).length, 0),
    find: (id) => { for (const [i, g] of groups.entries()) { const k = g.list.findIndex((x) => x.ref.id === id); if (k >= 0) return [i, k] } return null },
    put: (i, c) => {
      const g = groups[i]!, f = first(g, c.day), n = g.list.length - f
      if (n === 0) return null
      const [x, y, z] = dome(g.az * (c.narrow ? 0.8 : 1), g.el), d = c.day - g.list[f]!.ix
      return { x, y, z, s: g.idea ? 2 : 3, lit: 0, first: f, n, sub: g.idea ? `${n} 個` : `${n} 則，${ago(d)}`, top: g.idea ? 1.2 : 0.6 + 26 * Math.max(...seen(g, c.day).map((q) => q.dv), 0.02) }
    },
    chips: REL.filter((r) => groups.some((g) => g.list.some((x) => x.rel === r.key))).map((r) => ({ key: r.key, label: RELATION_LABEL[r.key], icon: null })),
    inChip: (i, chip, day) => seen(groups[i]!, day).findIndex((x) => x.rel === chip),
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = [], notes: Array<{ id: number; text: string; x: number; y: number; z: number }> = []
      groups.forEach((g, i) => {
        const f = first(g, c.day), ids = new Map<number, number>(), on = c.sel === i
        g.list.forEach((x, k) => {
          if (k < f) return
          const [px, py, pz] = spot(g, x, c.narrow), age = c.day - x.ix, hot = on && k - f === c.at, warm = x.done !== null && x.done <= c.day
          const lit = (0.5 + 1 * 0.5 ** (Math.max(0, age) / 24) + (hot ? 0.9 : 0)) * (c.sel !== null && !on ? 0.3 : 1) * (relOk(x, c.chip) ? 1 : 0.12)
          ids.set(k, stars.length)
          stars.push({ x: px, y: py, z: pz, size: (g.idea ? 34 : 64 + 34 * 0.5 ** (Math.max(0, age) / 20)) * (hot ? 1.5 : 1), lit: g.idea ? lit * 0.75 : lit, cool: x.rel === 'refine' ? 0.8 : x.rel === 'overturn' ? 1 : g.idea ? (warm ? 0 : 0.6) : 0.1, ...(relOk(x, c.chip) ? { of: [i, k - f] as const } : {}) })
          if (on && Math.abs(k - f - c.at) < 9) notes.push({ id: k - f, text: cut(x.text, hot ? 22 : 12), x: px, y: py, z: pz })
        })
        g.list.forEach((x, k) => { const a = ids.get(k), b = x.up === null ? undefined : ids.get(x.up); if (a !== undefined && b !== undefined) lines.push([a, b]) })
      })
      // 選中的那顆排第一個，字不會被別顆擠掉
      notes.sort((a, b) => Math.abs(a.id - c.at) - Math.abs(b.id - c.at))
      return { stars, lines, notes }
    },
    card: (i, at, day) => {
      const g = groups[i]!, l = seen(g, day), x = l[at], more = l.length
      const rows = l.map((y): CardRow => ({ text: cut(y.text, 26), foot: `${md(isoAt(y.ix, today))}　${state(y, day)}`, dim: g.idea && !(y.done !== null && y.done <= day) }))
      const thread = x && !g.idea ? (x.ref as Insight).thread : ''
      return {
        title: g.name, state: g.idea ? `${more} 個想法，做完 ${l.filter((y) => y.done !== null && y.done <= day).length} 個。` : `${more} 則心得，最近一則在 ${ago(day - (l[0]?.ix ?? day))}。`,
        ...(x ? { now: x.text, nowSub: `${sayMd(isoAt(x.ix, today))}，${state(x, day)}${thread ? `，脈絡「${thread}」` : ''}`, link: { label: '看它的來龍去脈', hash: thingHash(g.idea ? 'idea' : 'insight', x.ref.id) } } : {}), rows,
      }
    },
    note: (day) => { const l = groups.flatMap((g) => g.list.filter((x) => x.ix === day).map((x) => x.text)); return l.length > 0 ? `這天亮起：${cut(l[0]!, 26)}${l.length > 1 ? `，還有 ${l.length - 1} 顆` : ''}` : '' },
    noteTo: (day) => { const x = groups.flatMap((g) => g.list.filter((y) => y.ix === day))[0]; return x ? spotOf(x, day) : null },
    rough: () => 0.12, hint: '左右拖著環顧，點一顆星靠近看', turnHint: '左右拖動，換下一顆星',
    empty: '還沒有心得。跟 HERMES 說你想通了什麼，天上就會多一顆星。',
  }
}
