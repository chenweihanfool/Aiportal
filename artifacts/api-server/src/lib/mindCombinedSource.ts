import { db, feedSnapshotTable, hermesDocTable, hermesIdeasSnapshotTable, type HermesIdea } from "@workspace/db"
import { eq } from "drizzle-orm"
import { computeIdeasMind } from "./ideasMind"
import { emptyMind, MIND_HALF_LIFE, MIND_HALF_POOL, MIND_LABEL, mindPool, mindScoreOf, type CombinedMind, type MindEvent } from "./mindCombined"
import { parseInsightRow } from "./insights"

export interface MindInsight { date: string; relation: string; text: string }
export interface DoneDay { date: string; count: number; titles: string[] }
export interface MindData {
  /** null＝還沒推過任何想法 */
  ideas: HermesIdea[] | null
  /** null＝還沒推過任何心得 */
  insights: MindInsight[] | null
  /** null＝還沒推過完成任務，或格式不對 */
  tasks: DoneDay[] | null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** feed tasks-done 的 payload；格式不對回 null（當成讀不到，不是 0 件） */
export function doneDaysOf(payload: unknown): DoneDay[] | null {
  const days = (payload as { days?: unknown } | null | undefined)?.days
  if (!Array.isArray(days)) return null
  return (days as Array<{ date?: unknown; count?: unknown; titles?: unknown } | null>).flatMap((d) =>
    d && typeof d.date === "string" && DATE.test(d.date) && typeof d.count === "number" && d.count > 0
      ? [{ date: d.date, count: d.count, titles: Array.isArray(d.titles) ? d.titles.filter((t): t is string => typeof t === "string" && t !== "").slice(0, d.count) : [] }]
      : [])
}

// 讀取（loadMindData）與計算（mindAt）分開，歷史重算逐日呼叫 mindAt。
// 任何一個查詢失敗就整個丟錯：呼叫端當成這個面向缺資料，不會把讀不到寫成「什麼都沒做」。
export async function loadMindData(): Promise<MindData> {
  const [ideasRows, insightRows, taskRows] = await Promise.all([
    db.select({ ideas: hermesIdeasSnapshotTable.ideas }).from(hermesIdeasSnapshotTable).where(eq(hermesIdeasSnapshotTable.id, "latest")).limit(1),
    db.select({ docKey: hermesDocTable.docKey, title: hermesDocTable.title, meta: hermesDocTable.meta }).from(hermesDocTable).where(eq(hermesDocTable.kind, "insight")),
    db.select({ payload: feedSnapshotTable.payload }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "tasks-done")).limit(1),
  ])
  const ideas = ideasRows[0]?.ideas ?? []
  const insights = insightRows.flatMap((r) => {
    const p = parseInsightRow(r)
    return p ? [{ date: p.date, relation: p.relation, text: p.text }] : []
  })
  return { ideas: ideas.length > 0 ? ideas : null, insights: insights.length > 0 ? insights : null, tasks: doneDaysOf(taskRows[0]?.payload) }
}

const tpeDate = (iso: string): string => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t + 8 * 3_600_000).toISOString().slice(0, 10) : ""
}

/** 四種事攤成一件一列；回補的舊想法不算，一個想法只算第一次完成 */
export function mindEventsOf(data: MindData): MindEvent[] {
  const out: MindEvent[] = []
  for (const i of data.ideas ?? []) {
    if (i.backfill) continue
    const born = tpeDate(i.bornAt)
    if (born) out.push({ date: born, kind: "ideasNew", text: i.title, n: 1 })
    const done = (i.history ?? []).filter((h) => h.status === "done").map((h) => tpeDate(h.at)).filter(Boolean).sort()[0]
    if (done) out.push({ date: done, kind: "ideasDone", text: i.title, n: 1 })
  }
  for (const i of data.insights ?? []) out.push({ date: i.date, kind: "insights", text: i.text, n: 1 })
  for (const d of data.tasks ?? []) {
    for (const t of d.titles) out.push({ date: d.date, kind: "tasks", text: t, n: 1 })
    if (d.count > d.titles.length) out.push({ date: d.date, kind: "tasks", text: "", n: d.count - d.titles.length })
  }
  return out
}

/** 某一天（today）的心智分數；只看那天以前的事 */
export function mindAt(data: MindData, today: string): CombinedMind {
  const ideas = data.ideas ? computeIdeasMind(data.ideas, today).score : null
  if (!data.ideas || !data.tasks) return { ...emptyMind(), ideas }
  const events = mindEventsOf(data)
  const now = events.filter((e) => e.date === today)
  const counts = { ideasNew: 0, ideasDone: 0, insights: 0, tasks: 0 }
  for (const e of now) counts[e.kind] += e.n
  const pool = mindPool(events, today)
  return {
    score: mindScoreOf(pool),
    pool: Math.round(pool * 10) / 10,
    ideas,
    counts,
    items: now.filter((e) => e.text !== "").map((e) => ({ kind: e.kind, text: e.text })),
    halfLife: MIND_HALF_LIFE,
    halfPool: MIND_HALF_POOL,
    today: {
      without: mindScoreOf(mindPool(events.filter((e) => e.date !== today), today)),
      events: now.map((e) => ({ label: e.text ? `${MIND_LABEL[e.kind]}：${e.text}` : `${MIND_LABEL[e.kind]} ${e.n} 項`, points: e.n })),
    },
  }
}

export async function loadCombinedMind(today: string): Promise<CombinedMind> {
  return mindAt(await loadMindData(), today)
}
