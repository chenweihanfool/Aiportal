// 「六維度子系統」儀表卡的來源：有摘要卡（SUMMARY_BODIES）且後端有回摘要的子系統各一張。
// 4.5.2 以前只認資料庫裡綁了 subsystemId 的站台列；AdventureLog 退場、站台列拿掉後，玩樂就少了一張卡。
// 現在沒有站台列也照畫：補一個不帶連結的虛擬站台（virtual），點了開面向頁，不開外部網址。
import { dimensionBySubsystem } from './dimensions'
import type { DashboardSummary, SiteData } from './portalApi'

export interface GaugeEntry { site: SiteData; summary: DashboardSummary; virtual: boolean }

const PRIORITY: Record<string, number> = { 'pf-cwh': 0, fitnessforge: 1, vikunja: 2, travel: 3 }

export function gaugeEntries(sites: readonly SiteData[], dashboard: readonly DashboardSummary[], subsystemIds: readonly string[]): GaugeEntry[] {
  const out: GaugeEntry[] = []
  for (const id of subsystemIds) {
    const summary = dashboard.find((d) => d.subsystemId === id)
    if (!summary) continue
    const site = sites.find((s) => s.isPrivate && s.subsystemId === id)
    if (site) { out.push({ site, summary, virtual: false }); continue }
    const name = dimensionBySubsystem(id)?.label ?? summary.name
    out.push({ site: { id: `dim-${id}`, name, subtitle: '', links: [], worldXZ: [0, 0], isPrivate: true, subsystemId: id }, summary, virtual: true })
  }
  return out.sort((a, b) => (PRIORITY[a.summary.subsystemId] ?? 99) - (PRIORITY[b.summary.subsystemId] ?? 99))
}
