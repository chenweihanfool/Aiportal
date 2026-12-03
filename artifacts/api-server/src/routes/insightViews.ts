import { Router, type Request, type Response } from "express";
import { db, insightViewVerdictsTable } from "@workspace/db";
import { asc, gt } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { parseAfter, parseVerdictBody } from "../lib/insightViews";

// 人生觀新版的 ✓／✕：只新增、不修改、不刪除。管線帶管理密碼來 GET 增量拉取。契約見 docs/insight-views-api.md。
// 路由掛在 /insights/views/verdicts（兩段），不會被 /insights/:id 吃掉。
const router = Router();
const LIST_LIMIT = 500;

type VerdictRow = typeof insightViewVerdictsTable.$inferSelect;

function toJson(r: VerdictRow) {
  return { id: r.id, faceId: r.faceId, proposalId: r.proposalId, verdict: r.verdict, createdAt: r.createdAt.toISOString() };
}

router.get("/insights/views/verdicts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const after = parseAfter(req.query["after"]);
  if (typeof after === "string") return res.status(400).json({ message: after });
  const rows = await db
    .select()
    .from(insightViewVerdictsTable)
    .where(gt(insightViewVerdictsTable.id, after))
    .orderBy(asc(insightViewVerdictsTable.id))
    .limit(LIST_LIMIT);
  return res.json({ verdicts: rows.map(toJson) });
});

router.post("/insights/views/verdicts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseVerdictBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(insightViewVerdictsTable).values(parsed).returning();
  return res.status(201).json(toJson(row!));
});

export default router;
