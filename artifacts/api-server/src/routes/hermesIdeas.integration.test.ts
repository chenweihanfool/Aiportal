// 想法庫 API 與心智分數來源整合測試（🧮 心智分數與歷史重算）：掛上真實路由、對真實 Postgres 驗證。
// 預設跳過。執行方式（只准對「拋棄式」資料庫）：
//   TEST_DATABASE_URL=postgres://.../aiportal_test pnpm exec vitest run src/routes/hermesIdeas.integration.test.ts
// 安全閘：資料庫名必須以 `_test` 結尾，否則整組測試拒絕執行（測試會清空並寫入相關資料表）。
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DB = process.env["TEST_DATABASE_URL"];
const dbName = TEST_DB ? new URL(TEST_DB).pathname.replace(/^\//, "") : "";
const enabled = Boolean(TEST_DB) && dbName.endsWith("_test");
if (TEST_DB && !enabled) throw new Error(`拒絕執行：資料庫名「${dbName}」不是以 _test 結尾`);

const PWD = "integration-test-pwd";

describe.skipIf(!enabled)("hermes-ideas API／loadCombinedMind（真實 Postgres）", () => {
  let server: Server;
  let base = "";
  let db: typeof import("@workspace/db");
  const get = () => fetch(`${base}/api/hermes-ideas`, { headers: { "x-admin-password": PWD } });
  const hhiRow = (date: string, ideas: number | null, diary: number | null) => ({
    date, finalScore: 60, displayedScore: 60, baseScore: 60, weakestScore: 40, weakestComponent: "fitness",
    availableComponents: ["fitness"], configVersion: "test", mindIdeasRaw: ideas, mindRaw: diary,
  });
  const scored = (d: string) => `🌙 每日精煉洞察 ${d}\n\n📊 今日評分：65\n- 推進 3：甲\n- 決策 2：乙\n- 卡點 3：丙\n- 覺察 2：丁\n- 能量 3：戊\n`;
  const day = (d: string, bodyMd: string) => ({
    level: "day", periodKey: d, startDate: d, endDate: d, title: d, summary: "s", bodyMd, generation: 3,
    rangeInferred: false, periodNote: null, sourcePath: `x/${d}.md`, contentHash: `hash-${d}`,
  });

  beforeAll(async () => {
    process.env["DATABASE_URL"] = TEST_DB;
    process.env["ADMIN_PASSWORD"] = PWD;
    db = await import("@workspace/db");
    const express = (await import("express")).default;
    const router = (await import("./hermesIdeas")).default;
    const app = express();
    app.use(express.json({ limit: "2mb" }));
    app.use("/api", router);
    await new Promise<void>((r) => { server = app.listen(0, "127.0.0.1", () => r()); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => { await new Promise((r) => server?.close(r)); });
  beforeEach(async () => {
    await db.db.delete(db.hermesTimelineEntryTable);
    await db.db.delete(db.happinessIndexHistoryTable);
    await db.db.delete(db.hermesIdeasSnapshotTable);
    await db.db.insert(db.hermesIdeasSnapshotTable).values({ id: "latest", ideas: [], weeks: [], generatedAt: "2026-10-10" });
    await db.db.delete(db.subsystemSummariesTable);
  });

  const idea = (n: number, bornAt: string) => ({
    id: `IDEA-${String(n).padStart(4, "0")}`, title: "x", category: null, dimension: null, source: null, why: null,
    value: 3, effort: 3, status: "new", bornAt, lastMentioned: bornAt, mentions: 1, backfill: false, days: [], baseScore: 9, baseWhy: [],
    history: [{ status: "new", at: bornAt }],
  });

  it("mindShadow: stored combined only from 2026-10-10 (before that mind_raw was the diary-count version), plus that day's report", async () => {
    await db.db.insert(db.happinessIndexHistoryTable).values([hhiRow("2026-10-09", 100, 92), hhiRow("2026-10-10", 90, 85.2)]);
    await db.db.insert(db.hermesTimelineEntryTable).values([day("2026-10-09", "# 舊日報，沒有評分段"), day("2026-10-10", scored("2026-10-10"))]);
    const body = await (await get()).json() as { mindShadow: Array<Record<string, unknown>>; mindCombined: unknown };
    expect(body.mindShadow).toEqual([
      { date: "2026-10-09", ideas: 100, report: null, combined: null },   // 日記篇數版的 mind_raw 不當合成版
      { date: "2026-10-10", ideas: 90, report: 65, combined: 85.2 },
    ]);
    expect(body).toHaveProperty("mindCombined");
    expect(body).not.toHaveProperty("mindReport");
  });

  const tasksDone = (days: unknown) => ({ name: "tasks-done", version: 1, payload: { computedAt: "2026-10-10T00:00:00+08:00", since: null, days }, contentHash: "h" });

  it("loadCombinedMind: ideas + done tasks counted one each and fading; no tasks feed → null, not zero", async () => {
    const { loadCombinedMind } = await import("../lib/mindCombinedSource");
    const { mindScoreOf } = await import("../lib/mindCombined");
    await db.db.delete(db.feedSnapshotTable);
    await db.db.update(db.hermesIdeasSnapshotTable).set({ ideas: [idea(1, "2026-10-09T10:00:00+08:00"), idea(2, "2026-10-10T10:00:00+08:00")] as never });
    expect((await loadCombinedMind("2026-10-10")).score).toBeNull();
    await db.db.insert(db.feedSnapshotTable).values(tasksDone([{ date: "2026-10-10", count: 2, titles: ["甲", "乙"] }]) as never);
    const m = await loadCombinedMind("2026-10-10");
    expect(m.counts).toEqual({ ideasNew: 1, ideasDone: 0, insights: 0, tasks: 2 });
    expect(m.score).toBe(mindScoreOf(3 + 0.5 ** (1 / 3)));
    expect((await loadCombinedMind("2026-10-13")).score).toBe(mindScoreOf((3 + 0.5 ** (1 / 3)) / 2)); // 三天剩一半
  });

  it("recomputeHistory: old-formula v4 rows get only mind replaced, stored scores untouched, current rows skipped, repeatable", async () => {
    const { recomputeHistory } = await import("../lib/happinessRecompute");
    const { getHappinessConfigVersion } = await import("../lib/happinessIndex");
    const { mindAt, loadMindData } = await import("../lib/mindCombinedSource");
    await db.db.delete(db.feedSnapshotTable);
    await db.db.update(db.hermesIdeasSnapshotTable).set({ ideas: [idea(1, "2026-12-20T10:00:00+08:00")] as never });
    await db.db.insert(db.feedSnapshotTable).values({ name: "companion", version: 1, payload: {}, contentHash: "c" } as never);
    const v4 = (date: string, configVersion: string) => ({ ...hhiRow(date, 50, 90), configVersion, formula: "v4", lifeFreedomRaw: 60, fitnessHabitRaw: 60, calmRaw: 60, travelRaw: 40, socialRaw: null });
    await db.db.insert(db.happinessIndexHistoryTable).values([v4("2026-12-20", "6075d7056e33"), v4("2026-12-21", getHappinessConfigVersion())]);
    await expect(recomputeHistory()).rejects.toThrow("不重算"); // 完成任務讀不到：歷史不動
    await db.db.insert(db.feedSnapshotTable).values(tasksDone([{ date: "2026-12-19", count: 4 }]) as never);
    await db.db.insert(db.subsystemSummariesTable).values({ subsystemId: "pf-cwh", data: { leaveDays: [] }, status: "ok" });
    for (let k = 0; k < 2; k++) expect(await recomputeHistory()).toMatchObject({ recomputed: 1, skipped: 1, from: "2026-12-20" });
    const rows = await db.db.select().from(db.happinessIndexHistoryTable).orderBy(db.happinessIndexHistoryTable.date);
    const mind = mindAt(await loadMindData(), "2026-12-20").score;
    expect(rows[0]).toMatchObject({ displayedScore: 60, mindRaw: 90, v4Dims: { lifeFreedom: 60, fitness: 60, calm: 60, mind, travel: 40, social: null } });
    expect(rows[0]!.v4Score).toBeGreaterThan(0);
    expect(rows[1]).toMatchObject({ v4Score: null, v4Dims: null });
  });

  it("GET returns absorbed ideas with mergedInto / absorbed and never ranks them", async () => {
    const a = { ...idea(39, "2026-09-01T10:00:00+08:00"), status: "absorbed", mergedInto: "IDEA-0022", baseScore: null };
    const b = { ...idea(22, "2026-09-01T10:00:00+08:00"), absorbed: ["IDEA-0039"] };
    await db.db.update(db.hermesIdeasSnapshotTable).set({ ideas: [a, b] as never });
    const body = await (await get()).json() as { ideas: Array<{ id: string; status: string; mergedInto?: string | null; absorbed?: string[]; score: number | null }>; top: string[] };
    const by = Object.fromEntries(body.ideas.map((i) => [i.id, i]));
    expect(by["IDEA-0039"]).toMatchObject({ status: "absorbed", mergedInto: "IDEA-0022", score: null });
    expect(by["IDEA-0022"]).toMatchObject({ absorbed: ["IDEA-0039"] });
    expect(body.top).not.toContain("IDEA-0039");
  });

  it("loadCombinedMind is null-scored without any ideas", async () => {
    const { loadCombinedMind } = await import("../lib/mindCombinedSource");
    expect(await loadCombinedMind("2026-10-10")).toMatchObject({ score: null, ideas: null, counts: null });
  });

  it("recomputeHistory: days off are added to the stored play score; mind-count rows keep their stored mind", async () => {
    const { recomputeHistory } = await import("../lib/happinessRecompute");
    const { getHappinessConfigVersion, HAPPINESS_CONFIG, SCORING_MODE_BEFORE_FADE, SCORING_MODE_BEFORE_LEAVE, SCORING_MODE_BEFORE_REST } = await import("../lib/happinessIndex");
    const { computePlay } = await import("../lib/playScore");
    await db.db.delete(db.feedSnapshotTable);
    await db.db.update(db.hermesIdeasSnapshotTable).set({ ideas: [idea(1, "2026-12-20T10:00:00+08:00")] as never });
    await db.db.insert(db.feedSnapshotTable).values([
      { name: "companion", version: 1, payload: {}, contentHash: "c" },
      tasksDone([{ date: "2026-12-19", count: 4 }]),
      { name: "works", version: 1, payload: { works: [{ date: "2026-12-18", title: "虛構片", kind: "movie", stars: 4 }] }, contentHash: "w" },
    ] as never);
    const before = getHappinessConfigVersion({ ...HAPPINESS_CONFIG, scoringMode: SCORING_MODE_BEFORE_REST });
    await db.db.insert(db.happinessIndexHistoryTable).values({ ...hhiRow("2026-12-20", 50, 71), configVersion: before, formula: "v4", lifeFreedomRaw: 60, fitnessHabitRaw: 60, calmRaw: 60, travelRaw: 40, socialRaw: null } as never);
    // 12-17（四）請假；12-19 那列是 7.7.2 的版本，只補請假的差額
    const v772 = getHappinessConfigVersion({ ...HAPPINESS_CONFIG, scoringMode: SCORING_MODE_BEFORE_LEAVE });
    await db.db.insert(db.happinessIndexHistoryTable).values({ ...hhiRow("2026-12-19", 50, 71), configVersion: v772, formula: "v4", lifeFreedomRaw: 60, fitnessHabitRaw: 60, calmRaw: 60, travelRaw: 40, socialRaw: null } as never);
    // 12-21 是 7.7.3 的版本：請假算過了，但放假日當時不退
    const v773 = getHappinessConfigVersion({ ...HAPPINESS_CONFIG, scoringMode: SCORING_MODE_BEFORE_FADE });
    await db.db.insert(db.happinessIndexHistoryTable).values({ ...hhiRow("2026-12-21", 50, 71), configVersion: v773, formula: "v4", lifeFreedomRaw: 60, fitnessHabitRaw: 60, calmRaw: 60, travelRaw: 40, socialRaw: null } as never);
    // pf-cwh 還沒給請假日期就不動歷史
    await expect(recomputeHistory()).rejects.toThrow("請假");
    const leave = [{ date: "2026-12-17", days: 1 }];
    await db.db.insert(db.subsystemSummariesTable).values({ subsystemId: "pf-cwh", data: { leaveDays: leave }, status: "ok" });
    expect(await recomputeHistory()).toMatchObject({ recomputed: 3 });
    const rows = await db.db.select().from(db.happinessIndexHistoryTable);
    const r = rows.find((x) => String(x.date) === "2026-12-20"), r772 = rows.find((x) => String(x.date) === "2026-12-19");
    const src = { trips: null, places: null, works: [{ date: "2026-12-18", title: "虛構片", kind: "movie" as const, stars: 4, source: "diary" as const }] };
    const gain = computePlay({ ...src, leave }, "2026-12-20").score! - computePlay(src, "2026-12-20", { rest: false }).score!;
    expect(gain).toBeGreaterThan(0);
    expect(r).toMatchObject({ travelRaw: 40, mindRaw: 71, v4Dims: { mind: 71, travel: 40 + gain } });
    const gain772 = computePlay({ ...src, leave }, "2026-12-19").score! - computePlay(src, "2026-12-19", { restFade: 0 }).score!;
    expect(gain772).toBeGreaterThan(0);
    expect(r772).toMatchObject({ travelRaw: 40, v4Dims: { mind: 71, travel: 40 + gain772 } });
    const r773 = rows.find((x) => String(x.date) === "2026-12-21");
    const gain773 = computePlay({ ...src, leave }, "2026-12-21").score! - computePlay({ ...src, leave }, "2026-12-21", { restFade: 0 }).score!;
    expect(gain773).toBeLessThan(0);
    expect(r773).toMatchObject({ travelRaw: 40, displayedScore: 60, v4Dims: { mind: 71, travel: 40 + gain773 } });
  });
});
