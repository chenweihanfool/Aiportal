// 目標 API 整合測試（/api/goals）：掛上真實路由、對真實 Postgres 驗證 401／400／404／409 與提案套用。
// 預設跳過。執行方式（只准對「拋棄式」資料庫，且已套用 migration 0040）：
//   TEST_DATABASE_URL=postgres://.../aiportal_test pnpm exec vitest run src/routes/goals.integration.test.ts
// 安全閘：資料庫名必須以 `_test` 結尾，否則整組測試拒絕執行（測試會清空目標相關資料表與 goal-ai feed）。
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { evidenceId } from "../lib/goals";

const TEST_DB = process.env["TEST_DATABASE_URL"];
const dbName = TEST_DB ? new URL(TEST_DB).pathname.replace(/^\//, "") : "";
const enabled = Boolean(TEST_DB) && dbName.endsWith("_test");
if (TEST_DB && !enabled) throw new Error(`拒絕執行：資料庫名「${dbName}」不是以 _test 結尾`);

const PWD = "integration-test-pwd";

describe.skipIf(!enabled)("goals API（真實 Postgres）", () => {
  let server: Server;
  let base = "";
  let db: typeof import("@workspace/db");
  let eq: typeof import("drizzle-orm").eq;

  const call = (method: string, path: string, body?: unknown, auth = true) =>
    fetch(`${base}/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...(auth ? { "x-admin-password": PWD } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const json = async (r: Response) => (await r.json()) as Record<string, any>;
  const makeGoal = async (title = "活得更自由") => json(await call("POST", "/goals", { title, dims: ["fitness"] }));
  const putFeed = async (payload: unknown) => {
    await db.db.insert(db.feedSnapshotTable).values({ name: "goal-ai", version: 1, payload, generatedAt: "2026-12-14", receivedAt: new Date() })
      .onConflictDoUpdate({ target: db.feedSnapshotTable.name, set: { payload, receivedAt: new Date() } });
  };

  beforeAll(async () => {
    process.env["DATABASE_URL"] = TEST_DB;
    process.env["ADMIN_PASSWORD"] = PWD;
    db = await import("@workspace/db");
    ({ eq } = await import("drizzle-orm"));
    const express = (await import("express")).default;
    const router = (await import("./goals")).default;
    const app = express();
    app.use(express.json({ limit: "2mb" }));
    app.use("/api", router);
    await new Promise<void>((r) => { server = app.listen(0, "127.0.0.1", () => r()); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => { await new Promise((r) => server?.close(r)); });
  beforeEach(async () => {
    await db.db.delete(db.goalProposalVerdictsTable);
    await db.db.delete(db.goalsTable); // 其餘表 ON DELETE CASCADE
    await db.db.delete(db.feedSnapshotTable).where(eq(db.feedSnapshotTable.name, "goal-ai"));
  });

  it("401 without admin password on every endpoint", async () => {
    for (const [m, p] of [["GET", "/goals"], ["POST", "/goals"], ["PATCH", "/goals/G-01"], ["POST", "/goals/G-01/checkpoints"], ["PATCH", "/goals/G-01/checkpoints/1"],
      ["DELETE", "/goals/G-01/checkpoints/1"], ["POST", "/goals/G-01/links"], ["DELETE", "/goals/G-01/links/1"], ["POST", "/goals/verdicts"], ["GET", "/goals/verdicts"]] as const) {
      expect((await call(m, p, m === "GET" ? undefined : {}, false)).status, `${m} ${p}`).toBe(401);
    }
  });

  it("create → codes G-01, G-02; GET returns goal with checkpoints/links/titleHistory/alignment", async () => {
    const a = await makeGoal("第一個");
    const b = await makeGoal("第二個");
    expect(a["code"]).toBe("G-01");
    expect(b["code"]).toBe("G-02");
    expect(a["titleHistory"]).toHaveLength(1);
    expect(a["titleHistory"][0]).toMatchObject({ title: "第一個", source: "user" });
    const list = await json(await call("GET", "/goals"));
    expect(list["goals"]).toHaveLength(2);
    expect(list["goals"][0]).toMatchObject({ code: "G-01", status: "active", dims: ["fitness"], checkpoints: [], links: [], alignment: { band: "unknown", angle: 0 } });
  });

  it("400 on bad bodies, 404 on unknown goal", async () => {
    expect((await call("POST", "/goals", { title: "" })).status).toBe(400);
    expect((await call("POST", "/goals", { title: "x", dims: ["nope"] })).status).toBe(400);
    expect((await call("PATCH", "/goals/G-99", { title: "x" })).status).toBe(404);
    expect((await call("PATCH", "/goals/G-01", {})).status).toBe(400);
    expect((await call("POST", "/goals/G-99/checkpoints", { text: "x" })).status).toBe(404);
    const g = await makeGoal();
    expect((await call("POST", `/goals/${g["code"]}/checkpoints`, { text: "" })).status).toBe(400);
    expect((await call("POST", `/goals/${g["code"]}/links`, { kind: "view", ref: "P1" })).status).toBe(400);
    expect((await call("GET", "/goals/verdicts?after=abc")).status).toBe(400);
  });

  it("409 when a 4th active goal is created or a paused one is switched back to active", async () => {
    const goals = [await makeGoal("1"), await makeGoal("2"), await makeGoal("3")];
    expect((await call("POST", "/goals", { title: "4" })).status).toBe(409);
    expect((await call("PATCH", `/goals/${goals[0]!["code"]}`, { status: "paused" })).status).toBe(200);
    const fourth = await makeGoal("4");
    expect(fourth["code"]).toBe("G-04");
    expect((await call("PATCH", `/goals/${goals[0]!["code"]}`, { status: "active" })).status).toBe(409);
  });

  it("PATCH title adds title history; checkpoints CRUD; links CRUD with duplicate 409", async () => {
    const g = await makeGoal("舊");
    const code = g["code"] as string;
    const patched = await json(await call("PATCH", `/goals/${code}`, { title: "新" }));
    expect(patched["titleHistory"].map((h: any) => h.title)).toEqual(["舊", "新"]);

    const cp = await json(await call("POST", `/goals/${code}/checkpoints`, { text: "跑 5K", due: "2026-12-31" }));
    expect(cp).toMatchObject({ text: "跑 5K", due: "2026-12-31", done: false });
    const done = await json(await call("PATCH", `/goals/${code}/checkpoints/${cp["id"]}`, { done: true }));
    expect(done["done"]).toBe(true);
    expect((await json(await call("PATCH", `/goals/${code}/checkpoints/${cp["id"]}`, { done: false })))["done"]).toBe(false);
    expect((await call("PATCH", `/goals/${code}/checkpoints/99999`, { done: true })).status).toBe(404);
    expect((await call("DELETE", `/goals/${code}/checkpoints/${cp["id"]}`)).status).toBe(204);
    expect((await call("DELETE", `/goals/${code}/checkpoints/${cp["id"]}`)).status).toBe(404);

    const link = await json(await call("POST", `/goals/${code}/links`, { kind: "idea", ref: "IDEA-0001" }));
    expect(link).toMatchObject({ kind: "idea", ref: "IDEA-0001", source: "user" });
    expect((await call("POST", `/goals/${code}/links`, { kind: "idea", ref: "IDEA-0001" })).status).toBe(409);
    expect((await call("DELETE", `/goals/${code}/links/${link["id"]}`)).status).toBe(204);
    expect((await call("DELETE", `/goals/${code}/links/${link["id"]}`)).status).toBe(404);
  });

  it("verdicts: yes applies a root proposal as ai link and retitle in one transaction; no does not; unknown proposal 404; duplicate 409", async () => {
    const g = await makeGoal("舊標題");
    const code = g["code"] as string;
    await putFeed({
      generatedAt: "2026-12-14",
      goals: [{ code, proposals: [
        { id: "root0001", type: "root", kind: "view", ref: "V2", why: "w" },
        { id: "root0002", type: "root", kind: "principle", ref: "P7", why: "w" },
        { id: "title001", type: "retitle", text: "新標題", why: "w" },
      ], evidence: [] }],
    });
    expect((await call("POST", "/goals/verdicts", { proposalId: "nope0000", goalCode: code, verdict: "yes" })).status).toBe(404);
    expect((await call("POST", "/goals/verdicts", { proposalId: "root0001", goalCode: "G-99", verdict: "yes" })).status).toBe(404);

    expect((await call("POST", "/goals/verdicts", { proposalId: "root0001", goalCode: code, verdict: "yes" })).status).toBe(201);
    expect((await call("POST", "/goals/verdicts", { proposalId: "root0001", goalCode: code, verdict: "yes" })).status).toBe(409);
    expect((await call("POST", "/goals/verdicts", { proposalId: "root0002", goalCode: code, verdict: "no" })).status).toBe(201);
    expect((await call("POST", "/goals/verdicts", { proposalId: "title001", goalCode: code, verdict: "yes" })).status).toBe(201);

    const after = (await json(await call("GET", "/goals")))["goals"][0];
    expect(after["links"]).toMatchObject([{ kind: "view", ref: "V2", source: "ai" }]);
    expect(after["title"]).toBe("新標題");
    expect(after["titleHistory"].map((h: any) => [h.title, h.source])).toEqual([["舊標題", "user"], ["新標題", "ai"]]);

    const verdicts = await json(await call("GET", "/goals/verdicts"));
    expect(verdicts["verdicts"].map((v: any) => [v.proposalId, v.verdict])).toEqual([["root0001", "yes"], ["root0002", "no"], ["title001", "yes"]]);
    const inc = await json(await call("GET", `/goals/verdicts?after=${verdicts["verdicts"][1].id}`));
    expect(inc["verdicts"]).toHaveLength(1);
  });

  it("evidence「不對」: only no is accepted, unknown 404, duplicate 409, and it no longer counts", async () => {
    const g = await makeGoal("方向");
    const code = g["code"] as string;
    const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
    const ev = { date: today, stance: "drift", dim: null, text: "臨時會議又切掉下午", source: "diary" };
    await putFeed({ generatedAt: today, goals: [{ code, proposals: [], evidence: [ev], conclusion: { text: "偏了一點", date: today } }] });
    const id = evidenceId(code, ev);
    const partOf = async () => (await json(await call("GET", "/goals")))["goals"].find((x: any) => x.code === code).alignment.parts.evidence;
    expect(await partOf()).toBeLessThan(0);
    expect((await call("POST", "/goals/verdicts", { proposalId: id, goalCode: code, verdict: "yes" })).status).toBe(400);
    expect((await call("POST", "/goals/verdicts", { proposalId: "ev00000000000000", goalCode: code, verdict: "no" })).status).toBe(404);
    expect((await call("POST", "/goals/verdicts", { proposalId: id, goalCode: code, verdict: "no" })).status).toBe(201);
    expect((await call("POST", "/goals/verdicts", { proposalId: id, goalCode: code, verdict: "no" })).status).toBe(409);
    expect(await partOf()).toBeNull();
  });
});
