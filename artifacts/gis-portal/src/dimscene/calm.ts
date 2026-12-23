// 從容：海面天氣。每件任務是一艘船，帆上寫著要做什麼；離到期越近就越靠近，逾期的紅著擠在岸邊，海也跟著不平靜。做完的停在沙灘上。
import { taskUrl, type GanttData, type GanttTask } from '../taskGanttModel'
import { iconFor } from './icons'
import { clamp, cut, dayIx, isoAt, LAST, md, keep, sayMd, seaX, spread, type Ctx, type Say, type Story, type Thing } from './types'

const OPEN_MAX = 15, DONE_MAX = 6
interface Boat { t: GanttTask; due: number | null; done: number | null; project: string; ang: number }
/** 0～1：眼前有多忙。逾期最重，三天內到期次之 */
export const busyOf = (late: number, soon: number, week: number): number => clamp(1 - Math.exp(-(late * 0.42 + soon * 0.2 + week * 0.07)), 0, 1)

export function calmStory(today: string, g: GanttData | null): Story {
  const boats: Boat[] = []
  const boat = (t: GanttTask): Boat => { const d = t.due ?? t.end; return { t, due: d ? dayIx(d, today) : null, done: t.done && t.doneAt ? dayIx(t.doneAt, today) : null, project: g?.projects.find((p) => p.id === t.projectId)?.title ?? '', ang: 0 } }
  const all = (g?.tasks ?? []).map(boat)
  const open = all.filter((b) => !b.t.done).sort((a, b) => (a.due ?? 1e6) - (b.due ?? 1e6) || b.t.priority - a.t.priority)
  boats.push(...open.slice(0, OPEN_MAX), ...all.filter((b) => b.done !== null && b.done > LAST - 30).sort((a, b) => b.done! - a.done!).slice(0, DONE_MAX))
  boats.forEach((b, i) => { b.ang = spread(i, boats.length) })
  const things: Thing[] = boats.map((b) => { const got = iconFor(b.t.title, true); return { id: String(b.t.id), name: cut(b.t.title, 12), shape: 'boat', cells: [{ icon: got.icon, text: got.icon ? got.text : cut(b.t.title, 16), ...(b.due === null ? {} : { foot: md(isoAt(b.due, today)) }), strong: true }] } })
  /** 那天這件事還在不在海上：open 在海上、ashore 剛做完、gone 看不到 */
  const where = (b: Boat, day: number): 'open' | 'ashore' | 'gone' => (b.done === null || b.done > day ? 'open' : day - b.done < 8 ? 'ashore' : 'gone')
  const left = (b: Boat, day: number) => (b.due === null ? null : b.due - day)
  const count = (day: number, out: number | null) => {
    let late = 0, soon = 0, week = 0
    boats.forEach((b, i) => { const d = left(b, day); if (i === out || where(b, day) !== 'open' || d === null) return; if (d < 0) late++; else if (d <= 3) soon++; else if (d <= 7) week++ })
    return { late, soon, week }
  }
  const word = (b: Boat, day: number) => {
    if (where(b, day) === 'ashore') return day === b.done ? '這天做完了' : '做完了'
    const d = left(b, day)
    return d === null ? '沒有期限' : d < 0 ? `晚了 ${-d} 天` : d === 0 ? '今天到期' : `還有 ${d} 天`
  }
  const say = (c: Ctx): Say => {
    const n = count(c.day, null)
    if (c.pull !== null) {
      const b = boats[c.pull]!, m = count(c.day, c.pull), t = cut(b.t.title, 14), then = m.late + m.soon === 0 ? '海面會平下來。' : `還剩 ${m.late + m.soon} 件在近海。`
      // 結果放最前面：任務名常常很長，不能把會變幾件擠掉
      return { h: n.late !== m.late ? keep(`逾期 ${n.late} 件變 ${m.late} 件`) : n.soon !== m.soon ? `三天內要交的 ${n.soon} 件變 ${m.soon} 件` : '近海的船一樣多', p: `做完「${t}」之後，${then}` }
    }
    if (c.chip) {
      const own = boats.filter((b) => String(b.t.projectId) === c.chip && where(b, c.day) === 'open'), late = own.filter((b) => (left(b, c.day) ?? 1) < 0).length
      return { h: `${cut(own[0]?.project ?? '', 12)}還有 ${own.length} 件`, p: late > 0 ? `其中 ${late} 件已經過期。` : own.length > 0 ? '都還在期限內。' : '' }
    }
    const worst = boats.map((b, i) => ({ b, i, d: left(b, c.day) })).filter((x) => where(x.b, c.day) === 'open' && x.d !== null).sort((a, b) => a.d! - b.d!)[0]
    const h = n.late >= 3 ? '近海擠滿了過期的船' : n.late > 0 ? `${n.late} 件過期的還沒靠岸` : n.soon > 0 ? `三天內有 ${n.soon} 艘要進港` : '海面很平'
    return { h, p: worst ? `最急的是「${cut(worst.b.t.title, 20)}」，${word(worst.b, c.day)}。` : '沒有排了期限的事。' }
  }
  const projects = [...new Map(boats.filter((b) => b.done === null && b.project).map((b) => [b.t.projectId, b.project]))].map(([id, title]) => ({ id, title, n: boats.filter((b) => b.t.projectId === id && b.done === null).length })).sort((a, b) => b.n - a.n).slice(0, 4)
  return {
    scene: 'sea', things, turn: 'things', say,
    put: (i, c) => {
      const b = boats[i]!, w = where(b, c.day), d = left(b, c.day)
      if (w === 'gone') return null
      const pulled = c.pull === i, base = { first: 0, n: 1, sub: word(b, c.day), late: w === 'open' && d !== null && d < 0, s: 0.62, top: 0.95, zoom: 4.6 }
      if (w === 'ashore') return { ...base, x: b.ang * (c.narrow ? 1.5 : 3.6) + (c.narrow ? 0 : 0.6), y: 0.6, z: 1.75, s: 0.42, lit: 0.55, tilt: 0.16, top: 0.62 }
      // 逾期的擠在岸邊，今天到期的在近海，越久以後越遠
      const D = d === null ? 19 : d < 0 ? 4.6 + 2.2 * Math.exp(d / 6) : 7.5 + 17 * (1 - Math.exp(-d / 11))
      const z = 3 - D - (i % 3) * 0.7, x = seaX(b.ang, D, c.narrow)
      return { ...base, x, y: 0.98, z, lit: pulled ? 1 : d === null ? 0.4 : clamp(1.05 - Math.max(0, d) / 40, 0.5, 1), ember: pulled || d === null ? 0 : d < 0 ? 1 : d <= 1 ? 0.35 : 0, fog: d === null ? 0.5 : 0, tilt: d !== null && d < 0 && !pulled ? (i % 2 ? 0.1 : -0.1) : 0 }
    },
    chips: projects.length > 1 ? projects.map((p) => ({ key: String(p.id), label: cut(p.title, 7), icon: null })) : [],
    inChip: (i, chip, day) => (String(boats[i]!.t.projectId) === chip && where(boats[i]!, day) === 'open' ? 0 : -1),
    canPull: (i, day) => where(boats[i]!, day) === 'open',
    card: (i, _at, day) => {
      const b = boats[i]!, t = b.t, url = g ? taskUrl(g, t.id) : null
      const rows = [
        ...(t.start ? [{ text: '開始', foot: sayMd(t.start) }] : []), ...(b.due === null ? [] : [{ text: '到期', foot: sayMd(isoAt(b.due, today)) }]),
        ...(t.percentDone > 0 && !t.done ? [{ text: '進度', foot: `${Math.round(t.percentDone)}%` }] : []), ...(b.done === null ? [] : [{ text: '做完', foot: sayMd(isoAt(b.done, today)) }]),
      ]
      return { title: t.title, state: b.project, now: word(b, day), rows, ...(url ? { link: { label: '在 Vikunja 打開', href: url } } : {}) }
    },
    note: (day) => { const l = boats.filter((b) => b.done === day).map((b) => b.t.title), due = boats.filter((b) => b.due === day && where(b, day) === 'open').map((b) => b.t.title); return l.length > 0 ? `這天做完：${cut(l.join('、'), 34)}` : due.length > 0 ? `這天到期：${cut(due.join('、'), 34)}` : '' },
    rough: (c) => { const n = count(c.day, c.pull); return 0.08 + 0.92 * busyOf(n.late, n.soon, n.week) },
    hint: '把船拉進港，看做完會怎樣', turnHint: '左右拖動，換下一艘船',
    empty: '海上沒有船：目前沒有排進時程的任務。',
  }
}
