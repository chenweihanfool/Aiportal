// /api/relation/near 整合測試：真實路由＋真實 Postgres。預設跳過，只准對拋棄式資料庫（名稱以 _test 結尾）：
//   TEST_DATABASE_URL=postgres://.../aiportal_test pnpm exec vitest run src/routes/relationNear.integration.test.ts
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { taipeiToday } from "../lib/companionActions";

const TEST_DB = process.env["TEST_DATABASE_URL"];
const dbName = TEST_DB ? new URL(TEST_DB).pathname.replace(/^\//, "") : "";
const enabled = Boolean(TEST_DB) && dbName.endsWith("_test");
if (TEST_DB && !enabled) throw new Error(`拒絕執行：資料庫名「${dbName}」不是以 _test 結尾`);

const PWD = "integration-test-pwd";

describe.skipIf(!enabled)("relation near API（真實 Postgres）", () => {
  let server: Server;
  let base = "";
  let db: typeof import("@workspace/db");
  const call = (method: string, path = "", body?: unknown, pw: string | null = PWD) =>
    fetch(`${base}/api/relation/near${path}`, {
      method,
      headers: { ...(pw ? { "x-admin-password": pw } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  beforeAll(async () => {
    process.env["DATABASE_URL"] = TEST_DB;
    process.env["ADMIN_PASSWORD"] = PWD;
    db = await import("@workspace/db");
    await db.db.delete(db.relationNearTable);
    const express = (await import("express")).default;
    const app = express();
    app.use(express.json());
    app.use("/api", (await import("./relation")).default);
    server = await new Promise<Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => { await new Promise((r) => server?.close(r)); });

  it("沒解鎖：讀、寫、刪都 401", async () => {
    expect((await call("GET", "", undefined, null)).status).toBe(401);
    expect((await call("POST", "", { date: taipeiToday() }, null)).status).toBe(401);
    expect((await call("DELETE", "/1", undefined, null)).status).toBe(401);
  });

  it("登記 201、重複 200 不多一筆、讀得到、刪除 204、再刪 404", async () => {
    const date = taipeiToday();
    expect((await call("POST", "", { date })).status).toBe(201);
    expect((await call("POST", "", { date })).status).toBe(200);
    const { days } = (await (await call("GET")).json()) as { days: Array<{ id: number; date: string }> };
    expect(days).toEqual([{ id: expect.any(Number), date }]);
    expect((await call("DELETE", `/${days[0]!.id}`)).status).toBe(204);
    expect((await call("DELETE", `/${days[0]!.id}`)).status).toBe(404);
  });

  it("日期或 id 不對：400", async () => {
    expect((await call("POST", "", { date: "2020-01-01" })).status).toBe(400);
    expect((await call("POST", "", {})).status).toBe(400);
    expect((await call("DELETE", "/abc")).status).toBe(400);
  });
});
