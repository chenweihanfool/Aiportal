// 群島：知識手冊與倉庫。一個領域一座島（島不會動），一題知識或一個倉庫是島上的一盞燈；那陣子有更新的亮，很久沒動的暗。連在一起的牽一條光。
import type { GraphIndex } from '../graphInsights'
import { casesUsing } from '../knowledgeHandbookModel'
import { buildTree as topicTree, type TopicsData } from '../knowledgeViewModel'
import type { RepoItem } from '../repoApi'
import { buildTree, DEP_TYPE_LABEL, relationsOf, totalOf, type TreeAiPick, type TreeFeed, type TreeOverride } from '../repoTreeModel'
import { landAt, type Land } from './land'
import { ago, clamp, cut, dayIx, hash, isoAt, LAST, room, sayMd, seaX, type CardLink, type CardRow, type SkyNote, type Star, type Story, type Thing } from './types'

const MAX_ISLES = 10, MAX_LAMPS = 24
interface Lamp { id: string; name: string; /** 哪天出現；-9999＝一直都在 */ born: number; /** 那天有多亮 0～1 */ glow: (day: number) => number; sub: (day: number) => string; cold?: boolean; kin: readonly string[]; card: (day: number) => { now: string; nowSub?: string; say?: string; facts?: CardRow[]; link?: CardLink; links?: CardLink[] } }
interface Isle { id: string; name: string; note: string; land: Land; lamps: Lamp[]; more: number }
interface Words { unit: string; thing: string; hint: string; empty: string; say: (day: number, lamps: readonly Lamp[]) => { h: string; p: string }; note: (day: number) => string }

function islesStory(isles: readonly Isle[], w: Words): Story {
  const most = Math.max(1, ...isles.map((x) => x.lamps.length))
  const things: Thing[] = isles.map((x) => ({ id: x.id, name: cut(x.name, 12), shape: 'isle', land: x.land, cells: x.lamps.map((l) => ({ icon: null, text: '', strong: true })) }))
  const seen = (x: Isle, day: number) => x.lamps.filter((l) => l.born <= day)
  const size = (x: Isle, narrow: boolean) => (narrow ? (isles.length > 6 ? 0.44 : 0.52) : isles.length > 7 ? 0.8 : 1) * (0.95 + 0.6 * Math.sqrt(x.lamps.length / most))
  const spot = (i: number, narrow: boolean) => {
    // 左右平均攤開、前後交錯，後排從前排的縫裡露出來
    const n = isles.length
    if (narrow) { const r = Math.floor(i / 2), D = 4.8 + r * 2.7 + r * r * 0.55 + (i % 2) * 1.5; return { x: seaX(n < 2 ? 0 : (i % 2 ? 1 : -1) * (n > 4 ? 0.38 : 0.62), D, true), z: 3 - D } }
    const rows = n > 7 ? 3 : 2, D = 8 + (i % rows) * (n > 7 ? 7 : 8)
    return { x: seaX((n < 2 ? 0 : (i / (n - 1)) * 2 - 1) * 0.92, D, false), z: 3 - D }
  }
  /** 燈在島的哪裡：面向你的坡上，彼此盡量分開 */
  const places = isles.map((x) => {
    const got: Array<[number, number, number]> = [], seed = hash(x.id)
    for (const l of x.lamps) {
      let best: [number, number, number] | null = null, far = -1
      for (let t = 0; t < 26; t++) {
        const px = (hash(`${l.id}x${t}`) - 0.5) * 3, pz = -0.15 + hash(`${l.id}z${t}`) * 1.15, h = landAt(x.land, seed, px, pz)
        if (h < 0.05) continue
        // 前面的坡更高就會擋住
        if (landAt(x.land, seed, px, pz + 0.25) > h + 0.12) continue
        const d = Math.min(9, ...got.map((g) => Math.hypot((g[0] - px) * 1, (g[1] - h) * 2.2, (g[2] - pz) * 0.5)))
        if (d > far) { far = d; best = [px, h + 0.06, pz] }
      }
      got.push(best ?? [(hash(l.id) - 0.5) * 1.6, 0.3, 0.7])
    }
    return got
  })
  const where = new Map(isles.flatMap((x, i) => x.lamps.map((l, k) => [l.id, [i, k] as const])))
  const chipOk = (i: number, chip: string | null) => chip === null || isles[i]!.id === chip
  return room({
    things, unit: w.unit, wide: '看整片海', empty: w.empty, hint: w.hint, turnHint: '左右拖動，換下一盞燈',
    count: (day) => isles.reduce((n, x) => n + seen(x, day).length + (day === LAST ? x.more : 0), 0),
    put: (i, c) => {
      const x = isles[i]!, l = seen(x, c.day)
      if (l.length === 0) return null
      const p = spot(i, c.narrow), s = size(x, c.narrow), on = l.filter((q) => q.glow(c.day) > 0.5).length
      return { ...p, y: s * 0.75, s, lit: clamp(0.12 + (0.6 * on) / Math.max(4, l.length), 0, 0.7), first: x.lamps.length - l.length, n: l.length, sub: `${l.length + (c.day === LAST ? x.more : 0)} ${w.thing}${on > 0 ? `，${on} ${w.thing.slice(0, 1)}最近有動` : ''}`, top: s * 1.75, zoom: c.narrow ? 6.4 : 7.2 }
    },
    say: (c) => w.say(c.day, isles.filter((_, i) => chipOk(i, c.chip)).flatMap((x) => seen(x, c.day))),
    find: (id) => { const p = where.get(id); return p ? [p[0], p[1]] : null },
    nameOf: (id) => { const p = where.get(id); return p && isles[p[0]]!.lamps[p[1]]!.name },
    sky: (c) => {
      const stars: Star[] = [], notes: SkyNote[] = [], lines: Array<[number, number]> = [], at = new Map<string, number>()
      isles.forEach((x, i) => {
        const own = c.sel === i, p = spot(i, c.narrow), s = size(x, c.narrow), first = x.lamps.length - seen(x, c.day).length
        // 靠近看一座島時，其他島的燈先熄掉
        if (first >= x.lamps.length || (c.sel !== null && !own)) return
        x.lamps.forEach((l, k) => {
          if (l.born > c.day) return
          const [px, py, pz] = places[i]![k]!, hot = own && k - first === c.at, g = l.glow(c.day), q = { x: p.x + px * s, y: py * s, z: p.z + pz * s }
          at.set(l.id, stars.length); stars.push({ ...q, size: (own ? 26 : c.narrow ? 11 : 20) + (own ? 26 : c.narrow ? 11 : 22) * g + (hot ? 34 : 0), lit: 0.5 + g * 0.9 + (hot ? 0.8 : 0), cool: l.cold ? 0.9 : 0 })
          if (own) notes.push({ id: k - first, text: cut(l.name, hot ? 18 : 10), ...q })
        })
      })
      for (const [id, a] of at) { const [i, k] = where.get(id)!; for (const o of isles[i]!.lamps[k]!.kin) { const b = at.get(o); if (b !== undefined && id < o) lines.push([a, b]) } }
      notes.sort((a, b) => Number(b.id === c.at) - Number(a.id === c.at) || Math.abs(a.id - c.at) - Math.abs(b.id - c.at))
      return { stars, lines, notes }
    },
    card: (i, at, day) => { const x = isles[i]!, l = seen(x, day), q = l[at]; return { title: x.name, state: `${x.note ? `${x.note.replace(/。$/, '')}。` : ''}島上有 ${l.length} ${w.thing}${x.more > 0 && day === LAST ? `，另外 ${x.more} ${w.thing}很久沒動，沒有點燈` : ''}。`, ...(q ? q.card(day) : {}), rows: [], turn: ['下一盞', '上一盞'] } },
    note: w.note,
  })
}

export function handbookStory(today: string, d: TopicsData | null, graph: GraphIndex | null): Story {
  const ix = (s: string | null) => (s ? dayIx(s, today) : null), tree = d ? topicTree(d) : { domains: [], unassigned: [] }, id2 = new Map((d?.topics ?? []).map((t) => [t.id, t]))
  const uses = graph && d ? casesUsing(graph, d.topics, today) : []
  const groups = [...tree.domains.map((x) => ({ id: x.id, name: x.name, topics: x.branches.flatMap((b) => b.topics) })), ...(tree.unassigned.length > 0 ? [{ id: 'loose', name: '還沒歸到哪座島', topics: tree.unassigned }] : [])].filter((x) => x.topics.length > 0).sort((a, b) => b.topics.length - a.topics.length).slice(0, MAX_ISLES)
  const touched = (t: TopicsData['topics'][number], day: number): number | null => { const l = [ix(t.updated), ix(t.lastSeen), ix(t.firstSeen), ...t.growth.map((g) => ix(g.date))].filter((n): n is number => n !== null && n <= day); return l.length > 0 ? Math.max(...l) : null }
  const isles = groups.map((x, i): Isle => {
    // 最近長大的先點燈；再照出現先後排，拖回過去時還沒出現的才會先消失
    const top = [...x.topics].sort((a, b) => Number(b.revision > 0) - Number(a.revision > 0) || (touched(b, LAST) ?? -9999) - (touched(a, LAST) ?? -9999)).slice(0, MAX_LAMPS).sort((a, b) => (ix(b.firstSeen) ?? -9999) - (ix(a.firstSeen) ?? -9999))
    return {
      id: `isle:${x.id}`, name: x.name, note: '', land: (['peaks', 'mesa', 'harbour'] as const)[i % 3]!, more: x.topics.length - top.length,
      lamps: top.map((t): Lamp => {
        const glow = (day: number) => { const k = touched(t, day); return k === null ? 0 : 0.5 ** ((day - k) / 16) }, last = (day: number) => { const k = touched(t, day); return k === null ? '' : ago(day - k) }, use = uses.find((u) => u.topic.id === t.id)
        return {
          id: t.id, name: t.name, born: ix(t.firstSeen) ?? -9999, glow, sub: last, cold: t.revision === 0, kin: t.related.filter((r) => r.sharedDocs + r.sharedCases >= 2).slice(0, 3).map((r) => r.id).filter((k) => id2.has(k)),
          card: (day) => ({ now: t.name, nowSub: `${t.kind === 'method' ? '做法' : '概念'}，${last(day)}長大過`, ...(t.why ? { say: t.why } : {}), facts: [{ text: '出自', foot: `${t.docs} 份紀錄` }, ...(t.related.length > 0 ? [{ text: '牽著', foot: t.related.slice(0, 2).map((r) => cut(r.name, 9)).join('、') }] : []), ...(use ? [{ text: '手上用得到', foot: cut(use.caseName, 14) }] : [])], ...(t.revision > 0 ? { link: { label: '走進這一題', hash: `#knowledge/${encodeURIComponent(t.id)}` } } : { links: [{ label: '請 HERMES 先寫這題', ask: `知識庫的「${t.name}」還沒有頁面，請先整理這一題。` }] }) }),
        }
      }),
    }
  })
  return islesStory(isles, {
    unit: '題知識', thing: '題', hint: '點一座島靠過去，燈越亮是最近長大過', empty: '知識還沒有整理好。',
    say: (day, l) => { const hot = l.filter((x) => x.glow(day) > 0.7), top = [...l].sort((a, b) => b.glow(day) - a.glow(day))[0]; return { h: hot.length > 0 ? `這一週長大了 ${hot.length} 題` : '這一週沒有長大的知識', p: `${top ? `最近是「${cut(top.name, 18)}」。` : ''}${uses[0] && day === LAST ? `「${cut(uses[0].caseName, 12)}」用得到「${cut(uses[0].topic.name, 14)}」。` : ''}` } },
    note: (day) => { const l = (d?.topics ?? []).filter((t) => ix(t.updated) === day || t.growth.some((g) => ix(g.date) === day)); return l[0] ? `長大了：${cut(l[0].name, 18)}${l.length > 1 ? `，還有 ${l.length - 1} 題` : ''}` : '' },
  })
}

export interface RepoBag { repos: readonly RepoItem[]; feed: TreeFeed | null; overrides: readonly TreeOverride[]; ai: readonly TreeAiPick[]; weeks: Record<string, number[]> | null }
export function reposStory(today: string, bag: RepoBag | null): Story {
  const view = bag ? buildTree(bag.repos, bag.feed, bag.overrides, bag.ai) : null, weeks = bag?.weeks ?? null
  const push = (r: RepoItem) => (r.pushedAt ? dayIx(r.pushedAt, today) : -9999)
  /** 那天所在那一週提交幾次；沒有逐週資料就只看最後一次推送 */
  const made = (r: RepoItem, day: number): number | null => { const w = weeks?.[r.name]; if (!w) return null; const k = w.length - 1 - Math.floor((LAST - day) / 7); return k >= 0 ? (w[k] ?? 0) + (w[k - 1] ?? 0) * 0.5 : 0 }
  const glow = (r: RepoItem, day: number): number => { const n = made(r, day); return n !== null ? 1 - Math.exp(-n / 4) : push(r) <= day ? 0.5 ** ((day - push(r)) / 14) : 0.15 }
  const isles = (view?.domains ?? []).slice(0, MAX_ISLES).map((x, i): Isle => {
    const l = x.subs.flatMap((s) => s.repos.map((v) => ({ v, sub: s.name }))).sort((a, b) => push(b.v.repo) - push(a.v.repo)), top = l.slice(0, MAX_LAMPS)
    return {
      id: x.id, name: x.name, note: x.problem, land: (['harbour', 'mesa', 'peaks'] as const)[i % 3]!, more: l.length - top.length,
      lamps: top.map(({ v, sub }): Lamp => {
        const r = v.repo, kin = relationsOf(r.name, view!.deps), total = totalOf(weeks?.[r.name])
        return {
          id: r.name, name: r.name, born: -9999, glow: (day) => glow(r, day), sub: () => sub, cold: view!.auto.has(r.name), kin: kin.map((k) => k.other),
          card: () => ({ now: r.name, nowSub: x.synthetic ? '還沒歸類' : sub, say: v.why || r.description || '還沒有說明。', facts: [...(weeks ? [{ text: '這 12 週', foot: total > 0 ? `提交 ${total} 次${view!.auto.has(r.name) ? '（自動的）' : ''}` : '沒有動' }] : []), ...(r.pushedAt ? [{ text: '最後推送', foot: sayMd(isoAt(push(r), today)) }] : []), ...kin.slice(0, 3).map((k) => ({ text: k.dir === 'out' ? '供給' : '用到', foot: `${k.other}（${DEP_TYPE_LABEL[k.dep.type]}）` }))], link: { label: '在 GitHub 打開', href: r.url }, links: [...(r.homepage && /^https?:\/\//.test(r.homepage) ? [{ label: '打開網站', href: r.homepage }] : []), { label: '跟 HERMES 說分錯島', ask: `倉庫 ${r.name} 現在歸在「${x.name}／${sub}」，應該歸到：` }] }),
        }
      }),
    }
  })
  return islesStory(isles, {
    unit: '個倉庫', thing: '個倉庫', hint: '點一座島靠過去，燈越亮是那幾週動得越多', empty: '倉庫清單還沒有資料。',
    say: (day, l) => { const hot = l.filter((x) => !x.cold).map((x) => ({ x, g: x.glow(day) })).filter((x) => x.g > 0.4).sort((a, b) => b.g - a.g); return { h: hot[0] ? `「${cut(hot[0].x.name, 16)}」動得最多` : '這陣子沒有倉庫在動', p: `${hot.length} 個最近有動，${l.length - hot.length} 個安靜著。` } },
    note: (day) => { const r = (bag?.repos ?? []).filter((x) => push(x) === day); return r[0] ? `最後推送：${r.slice(0, 2).map((x) => cut(x.name, 16)).join('、')}` : '' },
  })
}
