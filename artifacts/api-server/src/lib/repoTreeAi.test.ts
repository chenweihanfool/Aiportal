import { describe, expect, it } from "vitest";
import { buildMessages, callDeepSeek, parseAiReply, pickUnclassified, type AiTree } from "./repoTreeAi";

// fixture 全部是編的名字（公開 repo，不放真實倉庫名）
const TREE: AiTree = {
  domains: [
    { id: "work", name: "工作", problem: "把工作做快", subs: [{ id: "maps", name: "圖資" }, { id: "qc", name: "品管" }] },
    { id: "early", name: "早期", problem: "練習", old: true, subs: [{ id: "all", name: "全部" }] },
  ],
  repos: [{ name: "map-a", domain: "work", sub: "maps", why: "畫圖" }],
};
const r = (name: string, pushedAt: string, extra: Partial<{ fork: boolean; archived: boolean }> = {}) => ({ name, pushedAt, fork: false, archived: false, ...extra });

describe("pickUnclassified", () => {
  it("排除 fork、封存、feed 已列、已判斷或已歸類的，最近推送在前，有上限", () => {
    const repos = [
      r("map-a", "2026-06-01"), r("new-old", "2026-01-01"), r("new-recent", "2026-06-10"),
      r("forked", "2026-06-11", { fork: true }), r("dusty", "2026-06-11", { archived: true }), r("judged", "2026-06-12"),
    ];
    expect(pickUnclassified(repos, TREE, new Set(["judged"]))).toEqual(["new-recent", "new-old"]);
    expect(pickUnclassified(repos, TREE, new Set(["judged"]), 1)).toEqual(["new-recent"]);
  });
});

describe("buildMessages", () => {
  it("提示含領域與子問題 id、例子、要分類的倉庫，並要求 JSON", () => {
    const m = buildMessages(TREE, [{ name: "new-x", description: "掃描圖校正", language: "Python", private: true, pushedAt: "2026-06-10T00:00:00Z" }]);
    expect(m[0]!.role).toBe("system");
    expect(m[0]!.content).toContain("JSON");
    expect(m[1]!.content).toContain("領域 work「工作」");
    expect(m[1]!.content).toContain("子問題 maps「圖資」，例：map-a（畫圖）");
    expect(m[1]!.content).toContain("早期練習");
    expect(m[1]!.content).toContain('"name":"new-x"');
    expect(m[1]!.content).toContain('"lastPush":"2026-06-10"');
  });
});

describe("parseAiReply", () => {
  const asked = ["new-a", "new-b", "new-c", "new-d"];
  it("收合法分類；不存在的領域／子問題變成放不進且 unsure；未要求的、重複的略過", () => {
    const content = JSON.stringify({ items: [
      { name: "new-a", domain: "work", sub: "qc", why: "  檢查外業品質  ", unsure: false },
      { name: "new-b", domain: "work", sub: "nope", why: "子問題錯", unsure: false },
      { name: "new-c", domain: null, sub: null, why: "放不進", unsure: false },
      { name: "stranger", domain: "work", sub: "maps", why: "沒要求" },
      { name: "new-a", domain: "work", sub: "maps", why: "重複" },
    ] });
    expect(parseAiReply(content, TREE, asked)).toEqual([
      { repoName: "new-a", domain: "work", sub: "qc", why: "檢查外業品質", unsure: false },
      { repoName: "new-b", domain: null, sub: null, why: "子問題錯", unsure: true },
      { repoName: "new-c", domain: null, sub: null, why: "放不進", unsure: true },
    ]);
  });
  it("unsure 沒給當 true；why 截到 80 字；沒回到的倉庫不產生列", () => {
    const rows = parseAiReply(JSON.stringify({ items: [{ name: "new-d", domain: "work", sub: "maps", why: "長".repeat(200) }] }), TREE, asked);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.unsure).toBe(true);
    expect(rows[0]!.why).toHaveLength(80);
  });
  it("壞掉的回覆回空陣列", () => {
    expect(parseAiReply("not json", TREE, asked)).toEqual([]);
    expect(parseAiReply("{}", TREE, asked)).toEqual([]);
    expect(parseAiReply(JSON.stringify({ items: "x" }), TREE, asked)).toEqual([]);
    expect(parseAiReply(JSON.stringify({ items: [null, 3, { name: 5 }] }), TREE, asked)).toEqual([]);
  });
});

describe("callDeepSeek", () => {
  it("送 JSON 模式、帶金鑰，回傳 content", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"items":[]}' } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const out = await callDeepSeek([{ role: "user", content: "hi" }], { key: "k", model: "m" }, f);
    expect(out).toBe('{"items":[]}');
    expect(seen!.url).toBe("https://api.deepseek.com/chat/completions");
    const body = JSON.parse(String(seen!.init.body));
    expect(body).toMatchObject({ model: "m", response_format: { type: "json_object" } });
    expect((seen!.init.headers as Record<string, string>)["Authorization"]).toBe("Bearer k");
  });
  it("HTTP 錯誤與格式不符丟錯", async () => {
    const bad = (async () => new Response("x", { status: 429 })) as unknown as typeof fetch;
    await expect(callDeepSeek([], { key: "k", model: "m" }, bad)).rejects.toThrow(/429/);
    const odd = (async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })) as unknown as typeof fetch;
    await expect(callDeepSeek([], { key: "k", model: "m" }, odd)).rejects.toThrow(/格式/);
  });
});
