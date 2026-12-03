// 人生觀 ✓／✕ 的驗證、feed 契約與路由權限（都在碰資料庫之前回應，不需要真的資料庫）。資料全是虛構的。
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseVerdictBody } from "./insightViews";
import { FEED_REGISTRY } from "../feeds/registry";
import { validateFeedRequest } from "./feedValidate";

describe("parseVerdictBody", () => {
  it("只接受三個鍵、id 格式固定、verdict 只有 yes／no", () => {
    for (const bad of [null, "x", [], {}, { faceId: "V1", proposalId: "abc123" }, { faceId: "v1", proposalId: "abc123", verdict: "yes" },
      { faceId: "V1234", proposalId: "abc123", verdict: "yes" }, { faceId: "V1", proposalId: "ABC123", verdict: "yes" },
      { faceId: "V1", proposalId: "abc", verdict: "yes" }, { faceId: "V1", proposalId: "abc123", verdict: "maybe" },
      { faceId: "V1", proposalId: "abc123", verdict: "yes", x: 1 }]) {
      expect(typeof parseVerdictBody(bad), JSON.stringify(bad)).toBe("string");
    }
    expect(parseVerdictBody({ faceId: "V12", proposalId: "a1b2c3d4e5", verdict: "no" })).toEqual({ faceId: "V12", proposalId: "a1b2c3d4e5", verdict: "no" });
  });
});

const ins = "INS-2026-11-01-0a1b2c3d";
const face = (id: string) => ({
  id, name: "作息觀", sub: "早起與寫東西", state: "成熟", claim: "要寫東西的日子早起，其他日子照睡。",
  rounds: [
    { date: "2026-11-01", act: "立", text: "早起寫東西。", why: "第一次出現", ev: [ins], by: "" },
    { date: "2026-11-30", act: "不採用", text: "", why: "你維持舊句", ev: [] as string[], by: "你" },
  ],
  tension: { title: "會不會太累", text: "週末呢？", ev: [ins] },
  principles: [{ id: "P1", name: "早起", text: "要寫東西的日子早起。" }],
  ev: [ins],
  proposal: { id: "a1b2c3d4e5", date: "2026-12-01", act: "改寫", text: "寫東西的日子才早起。", why: "更準", ev: [ins], by: "GLM", tension: null } as unknown,
});
const sample = () => ({
  generatedAt: "2026-12-01", basis: { insights: 3, used: 1 }, faces: [face("V1")],
  thin: [{ name: "娛樂觀", note: "只有一則", ev: [ins] }], notView: [ins], unassigned: [{ id: "P2", name: "新的", text: "新句" }],
  lastRun: { at: "2026-12-01 23:00", notes: ["作息觀 有新版待你判斷"] } as unknown,
});

describe("feed insight-views", () => {
  const ok = (payload: unknown) => validateFeedRequest("insight-views", { schemaVersion: 1, payload }).ok;
  it("登記為 v1；合格通過、超量或多餘欄位擋下", () => {
    expect(FEED_REGISTRY["insight-views"]?.version).toBe(1);
    expect(ok(sample())).toBe(true);
    expect(ok({ ...sample(), lastRun: null, faces: [{ ...face("V1"), proposal: null }] })).toBe(true);
    expect(ok({ ...sample(), faces: [{ ...face("V1"), proposal: { ...(face("V1").proposal as object), tension: { title: "", text: "會嗎？", ev: [] } } }] })).toBe(true);
    expect(ok({ ...sample(), faces: Array.from({ length: 13 }, (_, i) => face(`V${i + 1}`)) })).toBe(false);
    expect(ok({ ...sample(), extra: 1 })).toBe(false);
    expect(ok({ ...sample(), faces: [{ ...face("V1"), id: "P1" }] })).toBe(false);
    expect(ok({ ...sample(), faces: [{ ...face("V1"), proposal: { ...(face("V1").proposal as object), id: "X" } }] })).toBe(false);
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
    expect((await fetch(`${base}/api/insights/views/verdicts`)).status).toBe(401);
    expect((await fetch(`${base}/api/insights/views/verdicts`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(401);
  });
});
