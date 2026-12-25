// 🤝 關係面向的資料讀取（純計算在 relationScore.ts）。summarySources 的 "social-index" 來源改呼叫這裡：
// 舊社交欄位（廣度、強度…，social_index_history）照舊附上給前端，socialScore 換成關係分。
import { db, companionPersonActionsTable, feedSnapshotTable, happinessIndexHistoryTable, hermesGraphSnapshotTable, relationContactsTable, relationMarksTable, relationNearTable } from "@workspace/db";
import { desc, eq, lt } from "drizzle-orm";
import { computeRelation, coreStatesOf, nearDaysOf, type ContactType, type CoreState, type ManualContact, type Mark, type Quality, type RelationResult, type RelationSources } from "./relationScore";
import { confirmedAt, readReceipt } from "./pushReceipt";
import { fetchSocialIndex } from "./socialIndex";
import { taipeiToday } from "./companionActions";
import { loadRetired } from "./portalSettings";
import type { DimensionToday } from "./todayItems";

const STALE_MS = 36 * 60 * 60 * 1000;

export type RelationIndexData = Record<string, unknown> & { socialScore: number | null; relation: RelationResult; relationToday: DimensionToday; stale: boolean };
export type RelationData = Omit<RelationSources, "previousCore" | "excludeDate"> & { receivedAt: Date };

/** 今天之前最近一筆有核心圈的快照（遲滯與新進／離開的比較對象） */
export async function loadPreviousCore(today: string): Promise<{ date: string; core: CoreState[] } | null> {
  const rows = await db
    .select({ date: happinessIndexHistoryTable.date, core: happinessIndexHistoryTable.relationCore })
    .from(happinessIndexHistoryTable)
    .where(lt(happinessIndexHistoryTable.date, today))
    .orderBy(desc(happinessIndexHistoryTable.date))
    .limit(30);
  const row = rows.find((r) => Array.isArray(r.core));
  return row ? { date: String(row.date), core: coreStatesOf(row.core) } : null;
}

export async function loadRelationData(): Promise<RelationData> {
  const [feedRows, actions, marks, contacts, near, graph, retired, receipt] = await Promise.all([
    db.select({ payload: feedSnapshotTable.payload, receivedAt: feedSnapshotTable.receivedAt }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "companion")).limit(1),
    db.select().from(companionPersonActionsTable),
    db.select().from(relationMarksTable),
    db.select().from(relationContactsTable),
    db.select({ date: relationNearTable.date }).from(relationNearTable),
    db.select({ firstSeen: hermesGraphSnapshotTable.peopleFirstSeen }).from(hermesGraphSnapshotTable).limit(1),
    loadRetired(),
    readReceipt("feed-companion"),
  ]);
  const feed = feedRows[0];
  if (!feed) throw new Error("feed companion 尚未推送，關係面向沒有資料");
  return {
    companion: feed.payload,
    receivedAt: confirmedAt(feed.receivedAt, receipt),
    manual: contacts.map((c): ManualContact => ({ name: c.name, date: c.date, type: c.type as ContactType, quality: c.quality as Quality })),
    near: near.map((n) => n.date),
    contacted: actions.filter((a) => a.action === "contacted").map((a) => ({ name: a.name, date: taipeiToday(a.updatedAt) })),
    never: new Set(actions.filter((a) => a.action === "never").map((a) => a.name)),
    marks: new Map(marks.map((m): [string, Mark] => [m.name, { pinned: m.pinned, daily: m.daily, removed: m.removed }])),
    firstSeen: graph[0]?.firstSeen ?? {},
    retired: retired.on,
  };
}

/** 今天 ▲ 的明細：今天跟核心圈的誰相處了（拿掉今天的互動重算一次） */
export function relationTodayOf(data: RelationData, previousCore: RelationSources["previousCore"], now: RelationResult, today: string): DimensionToday {
  const without = computeRelation({ ...data, previousCore, excludeDate: today }, today).score;
  const events = now.core
    .filter((m) => m.lastDate === today)
    .map((m) => ({ label: now.reconnected.includes(m.name) ? `久違重聯：${m.name}` : `和${m.name}相處`, points: 1 }));
  if (now.score !== null && nearDaysOf(data).has(today)) events.push({ label: "好時光", points: 1 }); // 明細不寫原因
  return { without, events };
}

export async function fetchRelationIndex(today: string = taipeiToday()): Promise<RelationIndexData> {
  const [data, previousCore, legacy] = await Promise.all([loadRelationData(), loadPreviousCore(today), fetchSocialIndex().catch(() => null)]);
  const relation = computeRelation({ ...data, previousCore }, today);
  return {
    ...(legacy ?? {}),
    socialScore: relation.score,
    relation,
    relationToday: relationTodayOf(data, previousCore, relation, today),
    stale: Date.now() - data.receivedAt.getTime() > STALE_MS,
  };
}
