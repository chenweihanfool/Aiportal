import { Router, type Request, type Response } from "express";
import { db, feedSnapshotTable, repoTreeAiTable, repoTreeOverridesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { GITHUB_REPO_OWNER, githubActivityCache, githubReposCache } from "../lib/githubReposCache";
import { parseOverride, type TreeShape } from "../lib/repoTree";
import { aiEnabled, aiModel, runRepoTreeAi } from "../jobs/repoTreeAiJob";

const router = Router();
const TREE_FEED = "repo-tree";

// 私有倉庫名稱本身是個資：整個端點要解鎖才能讀（與 paid-services 一致）。
router.get("/github/repos", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }
  try {
    const { value, ageSec, stale } = await githubReposCache.get();
    return res.json({ ...value, owner: GITHUB_REPO_OWNER, ageSec, stale });
  } catch (e) {
    return res.status(502).json({ status: "error", message: e instanceof Error ? e.message : "GitHub 無法連線" });
  }
});

// 倉庫問題樹的熱度：近 12 週每週 commit 數（4.8.0）。契約見 docs/github-repo-tree.md。
router.get("/github/repos/activity", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }
  try {
    const { value, ageSec, stale } = await githubActivityCache.get();
    return res.json({ ...value, ageSec, stale });
  } catch (e) {
    return res.status(502).json({ status: "error", message: e instanceof Error ? e.message : "GitHub 無法連線" });
  }
});

async function readTree(): Promise<{ payload: unknown; generatedAt: string | null; receivedAt: string } | null> {
  const [row] = await db.select().from(feedSnapshotTable).where(eq(feedSnapshotTable.name, TREE_FEED)).limit(1);
  return row ? { payload: row.payload, generatedAt: row.generatedAt, receivedAt: row.receivedAt.toISOString() } : null;
}

// 分類樹（feed repo-tree）＋使用者覆寫，一次給前端。
router.get("/github/repo-tree", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能查看" });
  }
  const tree = await readTree();
  const rows = await db.select().from(repoTreeOverridesTable);
  const ai = await db.select().from(repoTreeAiTable);
  return res.json({
    available: !!tree,
    tree: tree?.payload ?? null,
    generatedAt: tree?.generatedAt ?? null,
    receivedAt: tree?.receivedAt ?? null,
    overrides: rows.map((r) => ({ name: r.repoName, domain: r.domain, sub: r.sub, confirmed: r.confirmed, updatedAt: r.updatedAt.toISOString() })),
    // 4.9.0：AI 自動分類（只給 feed 沒列、使用者沒歸類的新倉庫）；domain／sub 為 null＝放不進既有領域
    ai: ai.map((r) => ({ name: r.repoName, domain: r.domain, sub: r.sub, why: r.why, unsure: r.unsure, model: r.model, createdAt: r.createdAt.toISOString() })),
    aiEnabled: aiEnabled(),
    aiModel: aiEnabled() ? aiModel() : null,
  });
});

// 「✓ 分類對」與「換分類」：一個倉庫一列，覆寫 feed 的分類。
router.put("/github/repo-tree/overrides/:name", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能修改" });
  }
  const tree = await readTree();
  const parsed = parseOverride(req.params["name"], req.body, (tree?.payload as TreeShape | undefined) ?? null);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const repoName = req.params["name"] as string;
  const values = { domain: parsed.domain, sub: parsed.sub, confirmed: parsed.confirmed, updatedAt: new Date() };
  const [row] = await db.insert(repoTreeOverridesTable).values({ repoName, ...values })
    .onConflictDoUpdate({ target: repoTreeOverridesTable.repoName, set: values }).returning();
  return res.json({ name: row!.repoName, domain: row!.domain, sub: row!.sub, confirmed: row!.confirmed, updatedAt: row!.updatedAt.toISOString() });
});

// 立刻請 AI 分類待分類的新倉庫（每次最多 15 個；平常每 6 小時自動跑）。
router.post("/github/repo-tree/ai-run", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) {
    return res.status(403).json({ message: "需要解鎖私領域才能執行" });
  }
  const r = await runRepoTreeAi();
  if (r.status === "error") return res.status(502).json(r);
  return res.json(r);
});

export default router;
