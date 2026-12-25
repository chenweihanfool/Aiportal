// 使用者本人不當人物顯示（6.9.1）：每件事都跟他有關，列出來沒有資訊量。
// 圖譜在 apiFetchHermesGraph 進門時濾一次，後面的頁面都不必再各自排除；事件本身一件不少。
// 名單要跟 api-server 的 lib/selfPerson.ts 一致（別名來自知識庫的本人頁）。
import type { HermesGraphData } from './hermesGraphApi'

const SELF_NAMES: ReadonlySet<string> = new Set(['陳韋翰', '使用者', '我', '自己'])
export const isSelf = (name: string | null | undefined): boolean => typeof name === 'string' && SELF_NAMES.has(name.trim())
/** 名單裡本人佔了幾個（同一別名重複只算一次） */
export const selfCount = (names: readonly string[]): number => new Set(names.filter(isSelf).map((n) => n.trim())).size
/** 舊連結點到本人時的說明 */
export const SELF_NOTE = '這是你自己。所有事情都跟你有關，所以不另外列一頁。'

/** 缺的陣列當空、壞的列略過 */
const rows = <T,>(l: T[] | null | undefined): T[] => (Array.isArray(l) ? l.filter((x) => !!x) : [])
const less = (n: number, cut: number): number => (typeof n === 'number' ? Math.max(0, n - cut) : n)

export function withoutSelf(data: HermesGraphData): HermesGraphData {
  const g = data.graph
  if (!g) return data
  const people = rows(g.people).filter((p) => !isSelf(p.name))
  const edges = rows(g.edges).filter((e) => !isSelf(e.person))
  const personRelations = rows(g.personRelations).filter((r) => !isSelf(r.from) && !isSelf(r.to))
  const hub = <T extends { hub: string; kind: string }>(l: T[] | undefined) => rows(l).filter((h) => !(h.kind === 'person' && isSelf(h.hub)))
  const m = data.metrics
  return {
    ...data,
    ...(m ? { metrics: {
      ...m,
      peopleCount: less(m.peopleCount, rows(g.people).length - people.length),
      personRelationsCount: less(m.personRelationsCount, rows(g.personRelations).length - personRelations.length),
      mostActivePerson: isSelf(m.mostActivePerson?.name) ? null : m.mostActivePerson,
    } } : {}),
    graph: {
      ...g, people, edges, personRelations,
      hubNarratives: hub(g.hubNarratives), hubAssessments: hub(g.hubAssessments),
      // 只有本人參與的事件仍算「有人」，不能因為拿掉他就變成待認領
      selfEventIds: [...new Set(rows(g.edges).filter((e) => isSelf(e.person)).map((e) => e.eventId))],
    },
  }
}
