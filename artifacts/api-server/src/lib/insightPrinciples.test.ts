// 判準「說歪了」的驗證、feed 契約與路由權限（都在碰資料庫之前回應，不需要真的資料庫）。
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseNoteBody } from "./insightPrinciples";
import { FEED_REGISTRY } from "../feeds/registry";
import { validateFeedRequest } from "./feedValidate";

describe("parseNoteBody", () => {
  it("只接受兩個鍵、id 格式固定、文字 1～200 字且壓空白", () => {
    for (const bad of [null, "x", [], {}, { principleId: "P1" }, { principleId: "p1", text: "a" }, { principleId: "P12345", text: "a" },
      { principleId: "P1", text: "  \n " }, { principleId: "P1", text: "字".repeat(201) }, { principleId: "P1", text: 1 }, { principleId: "P1", text: "a", x: 1 }]) {
      expect(typeof parseNoteBody(bad), JSON.stringify(bad)).toBe("string");
    }
    expect(parseNoteBody({ principleId: "P1", text: " 其實\n是 這樣" + String.fromCharCode(0) })).toEqual({ principleId: "P1", text: "其實 是 這樣" });
    expect(parseNoteBody({ principleId: "P9", text: "字".repeat(200) })).toEqual({ principleId: "P9", text: "字".repeat(200) });
  });
});

const item = (id: string) => ({
  id, name: "早起", state: "成熟", text: "要寫東西的日子早起，其他日子照睡。",
  rounds: [
    { date: "2026-11-01", act: "立", text: "早起寫東西。", why: "第一次出現", ev: ["INS-2026-11-01-0a1b2c3d"], by: "" },
    { date: "2026-11-30", act: "印證", text: "", why: "", ev: [] as string[], by: "GLM" },
  ],
  bridge: { text: "", ev: [] }, tension: { text: "", ev: [] }, use: "",
});
const sample = () => ({
  generatedAt: "2026-11-30", basis: { insights: 3, used: 2 }, items: [item("P1")], changed: ["P1"],
  pending: [{ principleId: "P1", text: "其實只有週末" }], dormant: [{ id: "P2", name: "舊的", text: "舊句" }],
  lastRun: { at: "2026-11-30 23:00", notes: ["P1 印證"] } as unknown,
});

describe("feed insight-principles", () => {
  const ok = (payload: unknown) => validateFeedRequest("insight-principles", { schemaVersion: 1, payload }).ok;
  it("登記為 v1；合格通過、超過 9 條或多餘欄位擋下", () => {
    expect(FEED_REGISTRY["insight-principles"]?.version).toBe(1);
    expect(ok(sample())).toBe(true);
    expect(ok({ ...sample(), lastRun: null })).toBe(true);
    expect(ok({ ...sample(), items: Array.from({ length: 10 }, (_, i) => item(`P${i + 1}`)) })).toBe(false);
    expect(ok({ ...sample(), extra: 1 })).toBe(false);
    expect(ok({ ...sample(), items: [{ ...item("P1"), id: "X1" }] })).toBe(false);
  });
});

describe("路由權限", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    const { default: app } = await import("../app");
    await new Promise<void>((done) => { server = app.listen(0, () => done()); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => new Promise<void>((done) => { server.close(() => done()); }));
  it("沒帶密碼 GET／POST 都是 401", async () => {
    expect((await fetch(`${base}/api/insights/principles/notes`)).status).toBe(401);
    expect((await fetch(`${base}/api/insights/principles/notes`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(401);
  });
});
