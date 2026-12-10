// 思想脈絡候選句 ✓／✕ 的驗證、feed 契約與路由權限（都在碰資料庫之前回應，不需要真的資料庫）。資料全是虛構的。
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseClaimVerdictBody } from "./thoughtClaims";
import { FEED_REGISTRY } from "../feeds/registry";
import { validateFeedRequest } from "./feedValidate";

describe("parseClaimVerdictBody", () => {
  it("只接受兩個鍵、claimId 格式固定、verdict 只有 yes／no", () => {
    for (const bad of [null, "x", [], {}, { claimId: "c0a1b2c3d" }, { claimId: "C0a1b2c3d", verdict: "yes" },
      { claimId: "c0a1b2c3", verdict: "yes" }, { claimId: "c0a1b2c3de", verdict: "yes" }, { claimId: "c0a1b2c3g", verdict: "yes" },
      { claimId: "c0a1b2c3d", verdict: "maybe" }, { claimId: "c0a1b2c3d", verdict: "yes", x: 1 }]) {
      expect(typeof parseClaimVerdictBody(bad), JSON.stringify(bad)).toBe("string");
    }
    expect(parseClaimVerdictBody({ claimId: "c0a1b2c3d", verdict: "no" })).toEqual({ claimId: "c0a1b2c3d", verdict: "no" });
  });
});

const SRC = ["A", "B", "C", "D", "E", "F"] as const;
const sample = () => ({
  generatedAt: "2026-12-10", updatedAt: "2026-12-09", trackSince: "2026-10-10",
  sources: SRC.map((k) => ({ k, name: `虛構來源${k}`, d: "虛構的說明" })),
  kpi: { ideas: 10, land: 6, medianDays: 3, sameDay: 2, within5Pct: 80 },
  byOrigin: [{ k: "A", total: 5, land: 3, drop: 1, open: 1, rate: 75 }, { k: "?", total: 0, land: 0, drop: 0, open: 0, rate: 0 }],
  byEffort: [{ e: 1, total: 4, land: 3, drop: 1, open: 0, rate: 75 }],
  months: [{ m: "2026-11", counts: { A: 2, B: 1, "?": 1 } }],
  ideas: [
    { id: "IDEA-0001", t: "虛構想法甲", w: "虛構原因甲", o: "A", b: "land", born: "2026-11-02", e: 2 },
    { id: "IDEA-0002", t: "虛構想法乙", w: "虛構原因乙", o: "?", b: "open", born: "2026-11-09", e: null },
  ],
  returns: [{ name: "虛構反覆", note: "虛構備註", chain: ["IDEA-0001", "IDEA-0002"] }],
  moves: [{ k: "追問依據", d: "虛構的說明", q: [{ date: "2026-11-29", text: "虛構原話，沒有任何真實內容。" }] }],
  repos: [{ name: "fake-repo", date: "2026-05-18", d: "虛構專案", to: "同行" }],
  claims: [{ id: "c1a2b3c4d", text: "虛構候選句", ev: "虛構依據", link: "s4" }],
});

describe("feed thought-context", () => {
  const ok = (payload: unknown) => validateFeedRequest("thought-context", { schemaVersion: 1, payload }).ok;
  it("登記為 v1；合規 payload 通過", () => {
    expect(FEED_REGISTRY["thought-context"]?.version).toBe(1);
    expect(ok(sample())).toBe(true);
    expect(ok({ ...sample(), ideas: [], returns: [], moves: [], repos: [], claims: [], byOrigin: [], byEffort: [], months: [] })).toBe(true);
  });
  it("超長字串、錯 enum、多餘欄位、超量被擋", () => {
    const s = sample();
    expect(ok({ ...s, extra: 1 })).toBe(false);
    expect(ok({ ...s, ideas: [{ ...s.ideas[0]!, t: "長".repeat(81) }] })).toBe(false);
    expect(ok({ ...s, ideas: [{ ...s.ideas[0]!, w: "長".repeat(121) }] })).toBe(false);
    expect(ok({ ...s, ideas: [{ ...s.ideas[0]!, b: "done" }] })).toBe(false);
    expect(ok({ ...s, ideas: [{ ...s.ideas[0]!, o: "G" }] })).toBe(false);
    expect(ok({ ...s, ideas: [{ ...s.ideas[0]!, extra: 1 }] })).toBe(false);
    expect(ok({ ...s, byOrigin: [{ ...s.byOrigin[0]!, k: "Z" }] })).toBe(false);
    expect(ok({ ...s, byOrigin: [{ ...s.byOrigin[0]!, rate: 101 }] })).toBe(false);
    expect(ok({ ...s, byEffort: [{ ...s.byEffort[0]!, e: 6 }] })).toBe(false);
    expect(ok({ ...s, sources: s.sources.slice(0, 5) })).toBe(false);
    expect(ok({ ...s, sources: [{ ...s.sources[0]!, name: "名".repeat(9) }, ...s.sources.slice(1)] })).toBe(false);
    expect(ok({ ...s, repos: [{ ...s.repos[0]!, to: "全世界" }] })).toBe(false);
    expect(ok({ ...s, repos: Array.from({ length: 61 }, () => s.repos[0]!) })).toBe(false);
    expect(ok({ ...s, claims: [{ ...s.claims[0]!, id: "c1A2b3c4d" }] })).toBe(false);
    expect(ok({ ...s, claims: [{ ...s.claims[0]!, link: "s5" }] })).toBe(false);
    expect(ok({ ...s, claims: [{ ...s.claims[0]!, text: "長".repeat(41) }] })).toBe(false);
    expect(ok({ ...s, claims: Array.from({ length: 6 }, () => s.claims[0]!) })).toBe(false);
    expect(ok({ ...s, moves: [{ ...s.moves[0]!, q: [] }] })).toBe(false);
    expect(ok({ ...s, moves: [{ ...s.moves[0]!, q: [{ date: "2026-11-29", text: "長".repeat(121) }] }] })).toBe(false);
    expect(ok({ ...s, returns: [{ ...s.returns[0]!, chain: ["IDEA-0001"] }] })).toBe(false);
    expect(ok({ ...s, months: [{ m: "2026-11", counts: { Z: 1 } }] })).toBe(false);
    expect(ok({ ...s, generatedAt: "2026/12/10" })).toBe(false);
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
    expect((await fetch(`${base}/api/thought/claims/verdicts`)).status).toBe(401);
    expect((await fetch(`${base}/api/thought/claims/verdicts`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(401);
  });
});
