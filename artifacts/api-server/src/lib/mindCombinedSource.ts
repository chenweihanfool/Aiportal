import { db, hermesDocTable, hermesTimelineEntryTable } from "@workspace/db"
import { and, eq, inArray } from "drizzle-orm"
import { loadIdeasMind } from "./ideasMindSource"
import { combineMind, computeInsightsMind, pickLatestReport, type CombinedMind, type InsightsMind } from "./mindCombined"
import { parseInsightRow } from "./insights"
import { parseReportScore, type ReportScore } from "./reportScore"

// 幸福指數心智維度的來源（2026-10-10 起）：想法分數＋最新一份日報分數（今天或昨天）。
// 跟 mindCombined.ts 分開放，讓純函式的單元測試不必連資料庫。
export async function loadCombinedMind(today: string): Promise<CombinedMind> {
  const yesterday = shiftDate(today, -1)
  const [ideas, rows, insights] = await Promise.all([
    loadIdeasMind(today).then((m) => m?.score ?? null).catch(() => null),
    db
      .select({ date: hermesTimelineEntryTable.periodKey, bodyMd: hermesTimelineEntryTable.bodyMd })
      .from(hermesTimelineEntryTable)
      .where(and(eq(hermesTimelineEntryTable.level, "day"), inArray(hermesTimelineEntryTable.periodKey, [today, yesterday])))
      .catch(() => [] as Array<{ date: string; bodyMd: string }>),
    loadInsightsMind(today).catch((): InsightsMind | null => null),
  ])
  const reports = new Map<string, ReportScore>()
  for (const r of rows) {
    const s = parseReportScore(r.bodyMd)
    if (s) reports.set(r.date, s)
  }
  const report = pickLatestReport(reports, today, yesterday)
  return { score: combineMind(ideas, report?.total ?? null, insights?.score ?? null), ideas, insights, report }
}

/** 心得（hermes_doc kind='insight'）→ 近 14 天心得分；表裡一則都沒有＝null（還沒推過，不當成 0 分） */
export async function loadInsightsMind(today: string): Promise<InsightsMind | null> {
  const rows = await db
    .select({ docKey: hermesDocTable.docKey, title: hermesDocTable.title, meta: hermesDocTable.meta })
    .from(hermesDocTable)
    .where(eq(hermesDocTable.kind, "insight"))
  const items = rows.map(parseInsightRow).filter((x): x is NonNullable<typeof x> => x !== null)
  if (items.length === 0) return null
  return computeInsightsMind(items, today)
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
