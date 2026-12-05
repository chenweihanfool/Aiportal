// 倉庫問題樹 AI 自動分類的定時工作（4.9.0）：啟動 2 分鐘後跑一次，之後每 6 小時；也可由 POST /api/github/repo-tree/ai-run 立刻觸發。
// 沒有 DEEPSEEK_API_KEY 或還沒推 feed repo-tree 就什麼都不做。log 只記數量，不記倉庫名（個資）。
import { db, feedSnapshotTable, repoTreeAiTable, repoTreeOverridesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { githubReposCache } from "../lib/githubReposCache";
import { DEFAULT_AI_MODEL, buildMessages, callDeepSeek, parseAiReply, pickUnclassified, type AiTree } from "../lib/repoTreeAi";

const INTERVAL_MS = 6 * 60 * 60 * 1000;
const FIRST_DELAY_MS = 2 * 60 * 1000;

export type AiRunResult =
  | { status: "ok"; asked: number; classified: number; unplaced: number; remaining: number }
  | { status: "skipped"; reason: string }
  | { status: "error"; message: string };

export const aiModel = () => process.env["REPO_TREE_AI_MODEL"] || DEFAULT_AI_MODEL;
export const aiEnabled = () => !!process.env["DEEPSEEK_API_KEY"]?.trim();

let inflight: Promise<AiRunResult> | null = null;

async function runOnce(): Promise<AiRunResult> {
  const key = process.env["DEEPSEEK_API_KEY"]?.trim();
  if (!key) return { status: "skipped", reason: "伺服器沒有設定 DEEPSEEK_API_KEY" };
  const [feed] = await db.select().from(feedSnapshotTable).where(eq(feedSnapshotTable.name, "repo-tree")).limit(1);
  if (!feed) return { status: "skipped", reason: "還沒有分類樹（feed repo-tree 尚未推送）" };
  const tree = feed.payload as AiTree;
  const { value } = await githubReposCache.get();
  if (value.status !== "ok") return { status: "error", message: value.message };
  const overrides = await db.select({ name: repoTreeOverridesTable.repoName }).from(repoTreeOverridesTable);
  const judged = await db.select({ name: repoTreeAiTable.repoName }).from(repoTreeAiTable);
  const done = new Set([...overrides.map((o) => o.name), ...judged.map((j) => j.name)]);
  const all = pickUnclassified(value.repos, tree, done, Number.MAX_SAFE_INTEGER);
  const names = all.slice(0, 15);
  if (names.length === 0) return { status: "ok", asked: 0, classified: 0, unplaced: 0, remaining: 0 };
  const targets = value.repos.filter((r) => names.includes(r.name));
  const model = aiModel();
  const content = await callDeepSeek(buildMessages(tree, targets), { key, model });
  const rows = parseAiReply(content, tree, names);
  if (rows.length) {
    await db.insert(repoTreeAiTable).values(rows.map((r) => ({ ...r, model }))).onConflictDoNothing();
  }
  const placed = rows.filter((r) => r.domain).length;
  return { status: "ok", asked: names.length, classified: placed, unplaced: rows.length - placed, remaining: all.length - rows.length };
}

/** 同時只跑一輪；第二個呼叫者共用同一個結果。 */
export function runRepoTreeAi(): Promise<AiRunResult> {
  if (!inflight) {
    inflight = runOnce()
      .catch((e): AiRunResult => ({ status: "error", message: e instanceof Error ? e.message : String(e) }))
      .then((r) => {
        if (r.status === "ok" && r.asked > 0) logger.info({ asked: r.asked, classified: r.classified, unplaced: r.unplaced, remaining: r.remaining }, "repo-tree AI 分類");
        if (r.status === "error") logger.warn({ err: r.message }, "repo-tree AI 分類失敗，下一輪再試");
        return r;
      })
      .finally(() => { inflight = null });
  }
  return inflight;
}

export function startRepoTreeAiJob(): void {
  if (!aiEnabled()) {
    logger.info("repo-tree AI 分類：沒有 DEEPSEEK_API_KEY，不啟動");
    return;
  }
  setTimeout(() => { void runRepoTreeAi() }, FIRST_DELAY_MS);
  setInterval(() => { void runRepoTreeAi() }, INTERVAL_MS);
}
