// 🎮 玩樂面向的資料讀取（純計算在 playScore.ts）。summarySources 的 "travel" 來源改呼叫這裡：
// 舊旅遊欄位（距上次旅行、180 天行程天數…）照舊附上給前端卡片，travelScore 換成玩樂分。
import { db, feedSnapshotTable, hermesPlacesSnapshotTable, hermesTripsSnapshotTable, playWishesTable, playWorksTable, subsystemSummariesTable } from "@workspace/db";
import type { HermesPlace, HermesTrip } from "@workspace/db";
import { desc, eq, isNull } from "drizzle-orm";
import { computePlay, leaveOfSummary, mergeWishes, mergeWorks, wishesOfFeed, worksOfFeed, type WishItem, type PlayPlace, type PlayResult, type PlaySources, type PlayTrip, type PlayWork, type WorkKind } from "./playScore";
import { computeTripsTravelIndex, type TripsTravelData } from "./travelTrips";
import { taipeiToday } from "./hermesTrips";

export function playTripsOf(trips: readonly HermesTrip[]): PlayTrip[] {
  return trips.map((t) => ({ start: t.start, end: t.end, title: t.name }));
}

/** 美食地圖：kind=food、去過或收藏；日期取 visitedAt，沒有就取 days 最後一天（與 travelTrips.countFoodVisits 相同） */
export function playPlacesOf(places: readonly HermesPlace[]): PlayPlace[] {
  const out: PlayPlace[] = [];
  for (const p of places) {
    if (p.kind !== "food" || (p.status !== "visited" && p.status !== "favorite")) continue;
    const date = p.visitedAt ?? (p.days.length > 0 ? [...p.days].sort().at(-1)! : null);
    if (date) out.push({ name: p.name, date: date.slice(0, 10), favorite: p.status === "favorite" });
  }
  return out;
}

export async function loadManualWorks(): Promise<PlayWork[]> {
  const rows = await db.select().from(playWorksTable);
  return rows.map((r) => ({ id: r.id, date: r.date, title: r.title, kind: r.kind as WorkKind, stars: r.stars, source: "manual" as const }));
}

/** 還沒玩的想玩清單（舊清單＋日記萃取） */
export async function loadWishes(): Promise<Array<WishItem & { id?: number }>> {
  const [rows, manual, feed] = await Promise.all([
    db.select().from(playWishesTable).where(isNull(playWishesTable.doneWorkId)).orderBy(desc(playWishesTable.id)).limit(200),
    loadManualWorks(),
    loadWorksFeed(),
  ]);
  return mergeWishes(rows.map((r) => ({ id: r.id, title: r.title, kind: r.kind as WorkKind, releaseDate: r.releaseDate, since: taipeiToday(r.createdAt) })), wishesOfFeed(feed), mergeWorks(manual, worksOfFeed(feed) ?? []));
}

/** feed 還沒推過＝null */
async function loadWorksFeed(): Promise<unknown> {
  const rows = await db.select({ payload: feedSnapshotTable.payload }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "works")).limit(1);
  return rows[0]?.payload ?? null;
}

/** 請假：讀排程每 20 分鐘存下的 pf-cwh 摘要，pf-cwh 一時連不上也不會讓分數跳動 */
async function loadLeave() {
  const rows = await db.select({ data: subsystemSummariesTable.data }).from(subsystemSummariesTable).where(eq(subsystemSummariesTable.subsystemId, "pf-cwh")).limit(1);
  return leaveOfSummary(rows[0]?.data);
}

export interface PlayData {
  trips: HermesTrip[] | null;
  places: HermesPlace[] | null;
  sources: PlaySources;
}

/** 任何一個查詢失敗就整個丟出去（面向當缺資料、權重重新分配），不拿殘缺的資料算出偏低的分數 */
export async function loadPlayData(): Promise<PlayData> {
  const [tripsRows, placesRows, manual, feed, wishes, leave] = await Promise.all([
    db.select().from(hermesTripsSnapshotTable).where(eq(hermesTripsSnapshotTable.id, "latest")).limit(1),
    db.select().from(hermesPlacesSnapshotTable).where(eq(hermesPlacesSnapshotTable.id, "latest")).limit(1),
    loadManualWorks(),
    loadWorksFeed(),
    loadWishes(),
    loadLeave(),
  ]);
  const trips = tripsRows[0]?.trips ?? null;
  const places = placesRows[0]?.places ?? null;
  // feed 還沒推過或格式不對＝沒有日記作品，只用手動登記的
  const diary = worksOfFeed(feed) ?? [];
  return {
    trips,
    places,
    sources: {
      trips: trips ? playTripsOf(trips) : null,
      places: places ? playPlacesOf(places) : null,
      works: mergeWorks(manual, diary),
      wishes: wishes.map((w) => ({ title: w.title, releaseDate: w.releaseDate })),
      leave,
    },
  };
}

export type PlayIndexData = TripsTravelData & { play: PlayResult };

export async function fetchPlayIndex(today: string = taipeiToday(new Date())): Promise<PlayIndexData> {
  const data = await loadPlayData();
  const play = computePlay(data.sources, today);
  const travel = computeTripsTravelIndex(data.trips ?? [], data.places, today);
  return { ...travel, travelScore: play.score, play };
}
