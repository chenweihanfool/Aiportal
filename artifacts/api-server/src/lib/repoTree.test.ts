import { describe, expect, it } from "vitest";
import { fetchActivity, needsActivity, parseOverride, parseParticipation } from "./repoTree";

// fixture 全部是編的名字（公開 repo，不放真實倉庫名）
const TREE = { domains: [{ id: "work", subs: [{ id: "maps" }, { id: "qc" }] }, { id: "life", subs: [{ id: "money" }] }] };
const NOW = Date.parse("2026-06-15T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

describe("parseOverride", () => {
  it("合法的領域與子問題通過，confirmed 預設 true", () => {
    expect(parseOverride("alpha-tool", { domain: "work", sub: "qc" }, TREE)).toEqual({ domain: "work", sub: "qc", confirmed: true });
    expect(parseOverride("alpha_tool.v2", { domain: "life", sub: "money", confirmed: false }, TREE)).toEqual({ domain: "life", sub: "money", confirmed: false });
  });
  it("擋下不存在的領域、子問題與跨領域的子問題", () => {
    expect(parseOverride("a", { domain: "nope", sub: "qc" }, TREE)).toMatch(/沒有這個領域/);
    expect(parseOverride("a", { domain: "life", sub: "qc" }, TREE)).toMatch(/沒有這個子問題/);
  });
  it("擋下不合法的名稱、本文與型別", () => {
    expect(parseOverride("a/b", { domain: "work", sub: "qc" }, TREE)).toMatch(/名稱/);
    expect(parseOverride("", { domain: "work", sub: "qc" }, TREE)).toMatch(/名稱/);
    expect(parseOverride("a", null, TREE)).toMatch(/物件/);
    expect(parseOverride("a", [], TREE)).toMatch(/物件/);
    expect(parseOverride("a", { domain: "Work", sub: "qc" }, TREE)).toMatch(/domain/);
    expect(parseOverride("a", { domain: "work", sub: "qc", confirmed: "yes" }, TREE)).toMatch(/confirmed/);
  });
  it("還沒 seed 分類樹時拒絕", () => {
    expect(parseOverride("a", { domain: "work", sub: "qc" }, null)).toMatch(/還沒有分類樹/);
  });
});

describe("parseParticipation", () => {
  it("取 all 的最後 12 週", () => {
    const all = Array.from({ length: 52 }, (_, i) => i);
    expect(parseParticipation({ all, owner: all })).toEqual(all.slice(-12));
  });
  it("格式不符回 null", () => {
    expect(parseParticipation(null)).toBeNull();
    expect(parseParticipation({})).toBeNull();
    expect(parseParticipation({ all: [1, 2, 3] })).toBeNull();
    expect(parseParticipation({ all: [...Array(11).fill(0), -1] })).toBeNull();
    expect(parseParticipation({ all: [...Array(11).fill(0), "3"] })).toBeNull();
  });
});

describe("needsActivity", () => {
  it("只查 84 天內推送、未封存的", () => {
    expect(needsActivity({ archived: false, pushedAt: daysAgo(10) }, NOW)).toBe(true);
    expect(needsActivity({ archived: false, pushedAt: daysAgo(84) }, NOW)).toBe(true);
    expect(needsActivity({ archived: false, pushedAt: daysAgo(85) }, NOW)).toBe(false);
    expect(needsActivity({ archived: true, pushedAt: daysAgo(1) }, NOW)).toBe(false);
    expect(needsActivity({ archived: false, pushedAt: null }, NOW)).toBe(false);
  });
});

const repo = (name: string, pushedDaysAgo: number, archived = false) => ({ name, fullName: `someone/${name}`, archived, pushedAt: daysAgo(pushedDaysAgo) });
const resp = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

describe("fetchActivity", () => {
  it("近期倉庫抓統計、舊倉庫直接補 0、202 列 pending", async () => {
    const calls: string[] = [];
    const all = [...Array(40).fill(0), 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const f = (async (url: string) => {
      calls.push(url);
      if (url.includes("/fresh-a/")) return resp(200, { all, owner: all });
      if (url.includes("/fresh-b/")) return resp(202, {});
      return resp(500);
    }) as unknown as typeof fetch;
    const r = await fetchActivity([repo("fresh-a", 3), repo("fresh-b", 20), repo("old-c", 400), repo("gone-d", 5, true)], { nowMs: NOW }, f);
    expect(r.status).toBe("ok");
    expect(r.weeks["fresh-a"]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(r.weeks["old-c"]).toEqual(Array(12).fill(0));
    expect(r.weeks["gone-d"]).toEqual(Array(12).fill(0));
    expect(r.weeks["fresh-b"]).toBeUndefined();
    expect(r.pending).toEqual(["fresh-b"]);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("/repos/someone/fresh-a/stats/participation");
  });
  it("全部被拒（權限不夠）回 unavailable", async () => {
    const f = (async () => resp(403, { message: "Resource not accessible" })) as unknown as typeof fetch;
    const r = await fetchActivity([repo("x", 1), repo("y", 2)], { nowMs: NOW, token: "t" }, f);
    expect(r.status).toBe("unavailable");
    expect(r.status === "unavailable" && r.message).toMatch(/Contents/);
  });
  it("只有部分被拒仍算 ok", async () => {
    const all = Array(52).fill(1);
    const f = (async (url: string) => (url.includes("/x/") ? resp(404) : resp(200, { all }))) as unknown as typeof fetch;
    const r = await fetchActivity([repo("x", 1), repo("y", 2)], { nowMs: NOW }, f);
    expect(r.status).toBe("ok");
    expect(r.weeks["y"]).toEqual(Array(12).fill(1));
  });
  it("連線失敗列 pending，不丟例外", async () => {
    const f = (async () => { throw new Error("boom") }) as unknown as typeof fetch;
    const r = await fetchActivity([repo("x", 1)], { nowMs: NOW }, f);
    expect(r.status).toBe("ok");
    expect(r.pending).toEqual(["x"]);
  });
});
