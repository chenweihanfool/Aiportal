import { db, hermesDocTable, hermesIdeasSnapshotTable, hermesTimelineEntryTable, type HermesIdea } from "@workspace/db"
import { eq } from "drizzle-orm"
import { computeIdeasMind } from "./ideasMind"
import { combineMind, computeInsightsMind, INSIGHT_POINTS, pickLatestReport, type CombinedMind } from "./mindCombined"
import { parseInsightRow } from "./insights"
import { parseReportScore, type ReportScore } from "./reportScore"
import type { TodayEvent } from "./todayItems"

export interface MindInsight { date: string; relation: string; text: string }
export interface MindData {
  /** null＝還沒推過任何想法 */
  ideas: HermesIdea[] | null
  /** null＝還沒推過任何心得（不當成 0 分） */
  insights: MindInsight[] | null
  reports: Map<string, ReportScore>
}

// 幸福指數心智維度的來源：想法分數＋心得分數＋最新一份日報分數（今天或昨天）。
// 讀取（loadMindData）與計算（mindAt）分開，歷史重算逐日呼叫 mindAt。跟 mindCombined.ts 分開放，讓純函式的單元測試不必連資料庫。
export async function loadMindData(): Promise<MindData> {
  const [ideasRows, insightRows, reportRows] = await Promise.all([
    db.select({ ideas: hermesIdeasSnapshotTable.ideas }).from(hermesIdeasSnapshotTable).where(eq(hermesIdeasSnapshotTable.id, "latest")).limit(1).catch(() => []),
    db.select({ docKey: hermesDocTable.docKey, title: hermesDocTable.title, meta: hermesDocTable.meta }).from(hermesDocTable).where(eq(hermesDocTable.kind, "insight")).catch(() => []),
    db.select({ date: hermesTimelineEntryTable.periodKey, bodyMd: hermesTimelineEntryTable.bodyMd }).from(hermesTimelineEntryTable).where(eq(hermesTimelineEntryTable.level, "day")).catch(() => []),
  ])
  const ideas = ideasRows[0]?.ideas ?? []
  const insights = insightRows.flatMap((r) => {
    const p = parseInsightRow(r)
    return p ? [{ date: p.date, relation: p.relation, text: p.text }] : []
  })
  const reports = new Map<string, ReportScore>()
  for (const r of reportRows) {
    const s = parseReportScore(r.bodyMd)
    if (s) reports.set(r.date, s)
  }
  return { ideas: ideas.length > 0 ? ideas : null, insights: insights.length > 0 ? insights : null, reports }
}

const tpeDate = (iso: string): string => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t + 8 * 3_600_000).toISOString().slice(0, 10) : ""
}

/** 某一天（today）的心智分數；只看那天以前的想法、心得與日報 */
export function mindAt(data: MindData, today: string): CombinedMind {
  const ideas = data.ideas ? computeIdeasMind(data.ideas, today).score : null
  const insights = data.insights ? computeInsightsMind(data.insights, today) : null
  const report = pickLatestReport(data.reports, today, shiftDate(today, -1))
  const score = combineMind(ideas, report?.total ?? null, insights?.score ?? null)

  // 今天 ▲ 的明細：拿掉今天的想法與心得重算一次
  const events: TodayEvent[] = []
  const live = (data.ideas ?? []).filter((i) => !i.backfill)
  for (const i of live) {
    if (tpeDate(i.bornAt) === today) events.push({ label: `新想法：${i.title}`, points: 1 })
    if (i.history.some((h) => h.status === "done" && tpeDate(h.at) === today)) events.push({ label: `實行：${i.title}`, points: 2 })
  }
  for (const i of data.insights ?? []) {
    if (i.date === today) events.push({ label: `心得：${i.text}`, points: INSIGHT_POINTS[i.relation] ?? 1 })
  }
  const ideas0 = data.ideas
    ? computeIdeasMind(data.ideas.filter((i) => tpeDate(i.bornAt) !== today).map((i) => ({ ...i, history: i.history.filter((h) => !(h.status === "done" && tpeDate(h.at) === today)) })), today).score
    : null
  const insights0 = data.insights ? computeInsightsMind(data.insights.filter((i) => i.date !== today), today).score : null
  return { score, ideas, insights, report, today: { without: combineMind(ideas0, report?.total ?? null, insights0), events } }
}

export async function loadCombinedMind(today: string): Promise<CombinedMind> {
  return mindAt(await loadMindData(), today)
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
