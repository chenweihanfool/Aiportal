// 先問再送的整合測試：真實路由＋拋棄式 Postgres。預設跳過；執行方式同 hermesTrips.integration.test.ts（資料庫名必須以 _test 結尾）。
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DB = process.env["TEST_DATABASE_URL"];
const dbName = TEST_DB ? new URL(TEST_DB).pathname.replace(/^\//, "") : "";
const enabled = Boolean(TEST_DB) && dbName.endsWith("_test");
if (TEST_DB && !enabled) throw new Error(`拒絕執行：資料庫名「${dbName}」不是以 _test 結尾`);

const PWD = "integration-test-pwd";
const A = "a".repeat(40), B = "b".repeat(40);

describe.skipIf(!enabled)("push-check（真實 Postgres）", () => {
  let server: Server, base = "", db: typeof import("@workspace/db");
  const send = (path: string, body: unknown, headers: Record<string, string> = {}, pw = PWD) =>
    fetch(`${base}/api${path}`, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-password": pw, ...headers }, body: JSON.stringify(body) });
  const check = async (digest: string, feed = "feed-example") => (await send("/admin/push-check", { feed, digest })).json();
  const push = (digest: string, payload: unknown = { items: [] }, pw = PWD) =>
    send("/admin/feed/example", { schemaVersion: 1, generatedAt: null, payload }, { "x-push-feed": "feed-example", "x-push-digest": digest }, pw);
  const receipt = async () => (await db.db.select().from(db.pushReceiptTable))[0];

  beforeAll(async () => {
    process.env["DATABASE_URL"] = TEST_DB;
    process.env["ADMIN_PASSWORD"] = PWD;
    db = await import("@workspace/db");
    const app = (await import("../app")).default;
    await new Promise<void>((r) => { server = app.listen(0, "127.0.0.1", () => r()); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => { await new Promise((r) => server?.close(r)); });
  beforeEach(async () => {
    await db.db.delete(db.pushReceiptTable);
    await db.db.delete(db.feedSnapshotTable);
  });

  it("收下過同一份就不必再送；內容變了、入口網改版了就要", async () => {
    expect(await check(A)).toEqual({ need: true, reason: "new" });
    expect((await push(A)).status).toBe(200);
    await expect.poll(() => check(A)).toEqual({ need: false, reason: null });
    expect(await check(B)).toEqual({ need: true, reason: "changed" });
    await db.db.update(db.pushReceiptTable).set({ build: "old" });
    expect(await check(A)).toEqual({ need: true, reason: "portal-updated" });
  });

  it("沒帶指紋的推送覆寫了內容，下次就要重送", async () => {
    await push(A);
    await expect.poll(() => check(A)).toEqual({ need: false, reason: null });
    expect((await send("/admin/feed/example", { schemaVersion: 1, generatedAt: null, payload: { items: [] } })).status).toBe(200);
    await expect.poll(() => check(A)).toEqual({ need: true, reason: "new" });
  });

  it("被退回的推送不算收下", async () => {
    expect((await push(A, { items: "x" })).status).toBe(400);
    expect((await push(A, { items: [] }, "wrong")).status).toBe(403);
    await new Promise((r) => setTimeout(r, 100));
    expect(await receipt()).toBeUndefined();
    expect((await send("/admin/push-check", { feed: "feed-example", digest: A }, {}, "wrong")).status).toBe(403);
    expect((await send("/admin/push-check", { feed: "x" })).status).toBe(400);
  });

  it("確認過就更新資料時間，內容變動時間只在真的不同時前進", async () => {
    await push(A);
    await expect.poll(receipt).toBeTruthy();
    const old = new Date(Date.now() - 7_200_000);
    await db.db.update(db.pushReceiptTable).set({ checkedAt: old, changedAt: old });
    await db.db.update(db.feedSnapshotTable).set({ receivedAt: old });
    await check(A);
    const got = await (await fetch(`${base}/api/feed/example`, { headers: { "x-admin-password": PWD } })).json() as { receivedAt: string; changedAt: string };
    expect(Date.now() - Date.parse(got.receivedAt)).toBeLessThan(10_000);
    expect(got.changedAt).toBe(old.toISOString());
    await push(A); // 同內容重送（例如每天一次）
    await expect.poll(async () => (await receipt())!.sentAt.getTime() > old.getTime()).toBe(true);
    expect((await receipt())!.changedAt.toISOString()).toBe(old.toISOString());
    await push(B);
    await expect.poll(async () => (await receipt())!.changedAt.getTime() > old.getTime()).toBe(true);
  });
});
