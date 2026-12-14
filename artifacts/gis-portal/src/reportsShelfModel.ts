// 過去 → 報告（ReportsShelf.tsx）的純邏輯。
import type { ReportCatalogItem } from './statusAsideModel'

/** 依 YYYY-MM 分組（日期不明的放最後），組內維持原順序 */
export function groupByMonth(items: ReportCatalogItem[]): Array<{ ym: string; items: ReportCatalogItem[] }> {
  const groups = new Map<string, ReportCatalogItem[]>()
  for (const r of items) {
    const ym = /^\d{4}-\d{2}/.test(r.date) ? r.date.slice(0, 7) : ''
    const g = groups.get(ym)
    if (g) g.push(r); else groups.set(ym, [r])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)))
    .map(([ym, items]) => ({ ym, items }))
}
