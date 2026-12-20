// 案件狀態路由：權限與驗證都在碰資料庫之前就回應，所以不需要真的資料庫。
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PWD = "case-status-route-test-pwd";

describe("case-status 路由：未授權與驗證", () => {
  let server: Server;
  let base = "";

  beforeAll(async () => {
    process.env["DATABASE_URL"] ??= "postgres://u:p@127.0.0.1:1/none_test";
    process.env["ADMIN_PASSWORD"] = PWD;
    const express = (await import("express")).default;
    const router = (await import("./caseStatus")).default;
    const app = express();
    app.use(express.json());
    app.use("/api", router);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  });
  afterAll(() => { server?.close(); });

  const authed = { "x-admin-password": PWD, "content-type": "application/json" };
  const post = (body: unknown, headers: Record<string, string> = authed) =>
    fetch(`${base}/case-status`, { method: "POST", headers, body: JSON.stringify(body) });

  it("POST 沒有管理密碼回 401（先於 body 驗證）", async () => {
    const r = await fetch(`${base}/case-status`, { method: "POST" });
    expect(r.status).toBe(401);
    expect(((await r.json()) as { message: string }).message).toBe("需要管理員權限");
    const r2 = await post({ bad: 1 }, { "x-admin-password": "wrong", "content-type": "application/json" });
    expect(r2.status).toBe(401);
  });

  it("GET 沒有管理密碼回 401（含不合法 after 也先 401）", async () => {
    expect((await fetch(`${base}/case-status`)).status).toBe(401);
    expect((await fetch(`${base}/case-status?after=abc`)).status).toBe(401);
  });

  it("POST 本文不合法回 400（繁中訊息）", async () => {
    const good = { caseName: "案A", status: "closed" };
    const cases: Array<[unknown, string]> = [
      [{ ...good, caseName: "   " }, "caseName 必須是 1–200 字"],
      [{ ...good, caseName: "a".repeat(201) }, "caseName 必須是 1–200 字"],
      [{ ...good, caseName: "a\nb" }, "caseName 不可含換行"],
      [{ ...good, caseName: 5 }, "caseName 必須是字串"],
      [{ ...good, status: "open" }, "status 必須是 closed 或 active"],
      [{ caseName: "案A" }, "status 必須是 closed 或 active"],
      [{ ...good, extra: 1 }, "不接受的欄位：extra"],
      [[], "body 必須是物件"],
    ];
    for (const [body, message] of cases) {
      const r = await post(body);
      expect(r.status, message).toBe(400);
      expect(((await r.json()) as { message: string }).message).toBe(message);
    }
  });

  it("GET after 不合法回 400", async () => {
    for (const q of ["after=-1", "after=1.5", "after=", "after=abc", "after=1&after=2"]) {
      const r = await fetch(`${base}/case-status?${q}`, { headers: { "x-admin-password": PWD } });
      expect(r.status, q).toBe(400);
      expect(((await r.json()) as { message: string }).message).toBe("after 必須是非負整數");
    }
  });
});
