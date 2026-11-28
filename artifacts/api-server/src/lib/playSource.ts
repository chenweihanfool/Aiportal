// 🎮 玩樂面向的資料讀取（純計算在 playScore.ts）。summarySources 的 "travel" 來源改呼叫這裡：
// 舊旅遊欄位（距上次旅行、180 天行程天數…）照舊附上給前端卡片，travelScore 換成玩樂分。
import { db, feedSnapshotTable, hermesPlacesSnapshotTable, hermesTripsSnapshotTable, playWorksTable } from "@workspace/db";
import type { HermesPlace, HermesTrip } from "@workspace/db";
import { eq } from "drizzle-orm";
import { computePlay, mergeWorks, worksOfFeed, type PlayPlace, type PlayResult, type PlayTrip, type PlayWork, type WorkKind } from "./playScore";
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

export type PlayIndexData = TripsTravelData & { play: PlayResult };

export async function fetchPlayIndex(today: string = taipeiToday(new Date())): Promise<PlayIndexData> {
  const [tripsRows, placesRows, manual, feedRows] = await Promise.all([
    db.select().from(hermesTripsSnapshotTable).where(eq(hermesTripsSnapshotTable.id, "latest")).limit(1).catch(() => null),
    db.select().from(hermesPlacesSnapshotTable).where(eq(hermesPlacesSnapshotTable.id, "latest")).limit(1).catch(() => null),
    loadManualWorks().catch((): PlayWork[] | null => null),
    db.select({ payload: feedSnapshotTable.payload }).from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "works")).limit(1).catch(() => null),
  ]);
  const trips = tripsRows?.[0]?.trips ?? null;
  const places = placesRows?.[0]?.places ?? null;
  // feed 還沒推過＝空清單（不是讀不到）；查詢失敗才是 null
  const diary = feedRows === null ? null : feedRows[0] ? worksOfFeed(feedRows[0].payload) : [];
  const works = manual === null && diary === null ? null : mergeWorks(manual ?? [], diary ?? []);
  const play = computePlay({ trips: trips ? playTripsOf(trips) : null, places: places ? playPlacesOf(places) : null, works }, today);
  const travel = computeTripsTravelIndex(trips ?? [], places, today);
  return { ...travel, travelScore: play.score, play };
}
