import { Router, type Request, type Response } from "express";
import { db, caseStatusChangesTable } from "@workspace/db";
import { asc, gt } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { latestPerCase, parseAfter, parseCaseStatusBody } from "../lib/caseStatus";

const router = Router();
const LIST_LIMIT = 500;

// 案件狀態回寫（已結案／進行中）：只新增、不修改、不刪除；反悔＝再新增一筆反向狀態。
// 入口網不主動寫回知識庫，kb-pipeline 帶管理密碼來 GET。
type Row = typeof caseStatusChangesTable.$inferSelect;

function toJson(r: Row) {
  return { id: r.id, caseName: r.caseName, status: r.status, createdAt: r.createdAt.toISOString() };
}

router.get("/case-status", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const afterRaw = req.query["after"];
  if (afterRaw === undefined) {
    const rows = await db.select().from(caseStatusChangesTable);
    return res.json({ latest: latestPerCase(rows).map(toJson) });
  }
  const after = parseAfter(afterRaw);
  if (typeof after === "string") return res.status(400).json({ message: after });
  const rows = await db
    .select()
    .from(caseStatusChangesTable)
    .where(gt(caseStatusChangesTable.id, after))
    .orderBy(asc(caseStatusChangesTable.id))
    .limit(LIST_LIMIT);
  return res.json({ changes: rows.map(toJson) });
});

router.post("/case-status", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseCaseStatusBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(caseStatusChangesTable).values(parsed).returning();
  return res.status(201).json(toJson(row!));
});

export default router;
