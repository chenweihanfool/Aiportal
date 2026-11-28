// 🤝 關係面向的資料讀取（純計算在 relationScore.ts）。summarySources 的 "social-index" 來源改呼叫這裡：
// 舊社交欄位（廣度、強度…，collect.ps1 推的 social_index_history）照舊附上給前端明細，socialScore 換成關係分。
import { db, companionPersonActionsTable, feedSnapshotTable, happinessIndexHistoryTable } from "@workspace/db";
import { desc, eq, lt } from "drizzle-orm";
import { computeRelation, coreNamesOf, type RelationResult } from "./relationScore";
import { fetchSocialIndex } from "./socialIndex";
import { taipeiToday } from "./companionActions";

const STALE_MS = 36 * 60 * 60 * 1000;

export type RelationIndexData = Record<string, unknown> & { socialScore: number | null; relation: RelationResult; stale: boolean };

/** 今天之前最近一筆快照的核心圈（遲滯用） */
export async function loadPreviousCore(today: string): Promise<string[]> {
  const [row] = await db
    .select({ core: happinessIndexHistoryTable.relationCore })
    .from(happinessIndexHistoryTable)
    .where(lt(happinessIndexHistoryTable.date, today))
    .orderBy(desc(happinessIndexHistoryTable.date))
    .limit(1);
  return coreNamesOf(row?.core);
}

export async function fetchRelationIndex(today: string = taipeiToday()): Promise<RelationIndexData> {
  const [feedRows, actions, previousCore, legacy] = await Promise.all([
    db.select({ payload: feedSnapshotTable.payload, receivedAt: feedSnapshotTable.receivedAt }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "companion")).limit(1),
    db.select().from(companionPersonActionsTable).catch((): Array<typeof companionPersonActionsTable.$inferSelect> => []),
    loadPreviousCore(today).catch((): string[] => []),
    fetchSocialIndex().catch(() => null),
  ]);
  const feed = feedRows[0];
  if (!feed) throw new Error("feed companion 尚未推送，關係面向沒有資料");
  const contacted = actions
    .filter((a) => a.action === "contacted")
    .map((a) => ({ name: a.name, date: taipeiToday(a.updatedAt) }));
  const never = new Set(actions.filter((a) => a.action === "never").map((a) => a.name));
  const relation = computeRelation({ companion: feed.payload, contacted, never, previousCore }, today);
  const stale = Date.now() - feed.receivedAt.getTime() > STALE_MS;
  return { ...(legacy ?? {}), socialScore: relation.score, relation, stale };
}
