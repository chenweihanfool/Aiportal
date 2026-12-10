import { Router, type Request, type Response } from "express";
import { db, thoughtClaimVerdictsTable } from "@workspace/db";
import { asc, gt } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { parseAfter, parseClaimVerdictBody } from "../lib/thoughtClaims";

// 思想脈絡候選句的 ✓／✕：只新增、不修改、不刪除。管線帶管理密碼來 GET 增量拉取。契約見 docs/thought-context-api.md。
const router = Router();
const LIST_LIMIT = 500;

type VerdictRow = typeof thoughtClaimVerdictsTable.$inferSelect;

function toJson(r: VerdictRow) {
  return { id: r.id, claimId: r.claimId, verdict: r.verdict, createdAt: r.createdAt.toISOString() };
}

router.get("/thought/claims/verdicts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const after = parseAfter(req.query["after"]);
  if (typeof after === "string") return res.status(400).json({ message: after });
  const rows = await db
    .select()
    .from(thoughtClaimVerdictsTable)
    .where(gt(thoughtClaimVerdictsTable.id, after))
    .orderBy(asc(thoughtClaimVerdictsTable.id))
    .limit(LIST_LIMIT);
  return res.json({ verdicts: rows.map(toJson) });
});

router.post("/thought/claims/verdicts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseClaimVerdictBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(thoughtClaimVerdictsTable).values(parsed).returning();
  return res.status(201).json(toJson(row!));
});

export default router;
