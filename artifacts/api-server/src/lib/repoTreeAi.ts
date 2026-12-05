// 倉庫問題樹的 AI 自動分類（4.9.0）：挑出還沒分類的新倉庫 → 組提示 → 呼叫 DeepSeek（OpenAI 相容端點、JSON 模式）→ 驗證回覆。
// 使用者 2026-12-05 同意把倉庫名稱、GitHub 說明、語言送到 DeepSeek 官方 API（不送程式碼）。契約見 docs/github-repo-tree.md。
import type { RepoInfo } from "./githubRepos";

export interface AiTree {
  domains: Array<{ id: string; name: string; problem: string; old?: boolean; subs: Array<{ id: string; name: string }> }>;
  repos: Array<{ name: string; domain: string; sub: string; why: string }>;
}
export interface AiRow { repoName: string; domain: string | null; sub: string | null; why: string; unsure: boolean }

export const AI_BATCH = 15;
export const DEFAULT_AI_MODEL = "deepseek-flash";

/** 要請 AI 判斷的：不是 fork、沒封存、feed 沒列、使用者沒歸類、AI 也還沒判斷過；最近推送的先。 */
export function pickUnclassified(
  repos: ReadonlyArray<Pick<RepoInfo, "name" | "fork" | "archived" | "pushedAt">>,
  tree: AiTree,
  done: ReadonlySet<string>,
  limit = AI_BATCH,
): string[] {
  const inFeed = new Set(tree.repos.map((r) => r.name));
  const t = (p: string | null) => (p ? Date.parse(p) : 0);
  return repos
    .filter((r) => !r.fork && !r.archived && !inFeed.has(r.name) && !done.has(r.name))
    .sort((a, b) => t(b.pushedAt) - t(a.pushedAt) || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((r) => r.name);
}

/** 提示：既有領域／子問題（含每類幾個已分類的例子）＋要判斷的倉庫。只能選既有的 id。 */
export function buildMessages(tree: AiTree, targets: ReadonlyArray<Pick<RepoInfo, "name" | "description" | "language" | "private" | "pushedAt">>): Array<{ role: "system" | "user"; content: string }> {
  const examples = (d: string, s: string) => tree.repos.filter((r) => r.domain === d && r.sub === s).slice(0, 3).map((r) => `${r.name}（${r.why}）`).join("、");
  const taxonomy = tree.domains.map((d) =>
    `- 領域 ${d.id}「${d.name}」：${d.problem}${d.old ? "（早期練習／前身，多年沒動的舊專案放這裡）" : ""}\n` +
    d.subs.map((s) => `  - 子問題 ${s.id}「${s.name}」${examples(d.id, s.id) ? `，例：${examples(d.id, s.id)}` : ""}`).join("\n"),
  ).join("\n");
  const list = targets.map((r) => JSON.stringify({ name: r.name, description: r.description ?? "", language: r.language ?? "", private: r.private, lastPush: (r.pushedAt ?? "").slice(0, 10) })).join("\n");
  return [
    {
      role: "system",
      content:
        "你幫使用者把 GitHub 倉庫依「這個倉庫要解決什麼問題」分類。只能從給定的領域與子問題 id 裡選；" +
        "真的放不進任何一類就 domain 與 sub 都填 null。why 用繁體中文一句話（30 字內）說它解決什麼問題，不要寫技術棧。" +
        "資訊太少、只能憑名稱猜時 unsure 填 true。只輸出 JSON：{\"items\":[{\"name\":\"…\",\"domain\":\"…或null\",\"sub\":\"…或null\",\"why\":\"…\",\"unsure\":true或false}]}，每個倉庫一筆。",
    },
    { role: "user", content: `分類表：\n${taxonomy}\n\n要分類的倉庫（每行一個 JSON）：\n${list}` },
  ];
}

/** 驗證 AI 回覆：只收要求過的倉庫；領域／子問題不存在就當放不進（null）且 unsure；沒回到的倉庫不產生列（下次再判斷）。 */
export function parseAiReply(content: string, tree: AiTree, asked: readonly string[]): AiRow[] {
  let body: unknown;
  try { body = JSON.parse(content) } catch { return [] }
  const items = body && typeof body === "object" ? (body as Record<string, unknown>)["items"] : null;
  if (!Array.isArray(items)) return [];
  const want = new Set(asked);
  const seen = new Set<string>();
  const rows: AiRow[] = [];
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const name = o["name"];
    if (typeof name !== "string" || !want.has(name) || seen.has(name)) continue;
    seen.add(name);
    const d = typeof o["domain"] === "string" ? tree.domains.find((x) => x.id === o["domain"]) : undefined;
    const s = d && typeof o["sub"] === "string" ? d.subs.find((x) => x.id === o["sub"]) : undefined;
    const ok = !!(d && s);
    const why = typeof o["why"] === "string" ? o["why"].trim().slice(0, 80) : "";
    rows.push({ repoName: name, domain: ok ? d!.id : null, sub: ok ? s!.id : null, why, unsure: !ok || o["unsure"] !== false });
  }
  return rows;
}

/** 呼叫 DeepSeek chat/completions（JSON 模式），回傳 message.content；失敗丟錯。 */
export async function callDeepSeek(
  messages: Array<{ role: string; content: string }>,
  opts: { key: string; model: string },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchImpl("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: opts.model, messages, response_format: { type: "json_object" }, temperature: 0.2, max_tokens: 2000 }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`DeepSeek HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("DeepSeek 回應格式不符");
  return content;
}
