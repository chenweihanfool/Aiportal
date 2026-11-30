import { Router, type Request, type Response } from "express";
import { db, insightPrincipleNotesTable } from "@workspace/db";
import { asc, gt } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { parseAfter, parseNoteBody } from "../lib/insightPrinciples";

// 判準的「說歪了」：只新增、不修改、不刪除。管線帶管理密碼來 GET 增量拉取。契約見 docs/insight-principles-api.md。
// 路由掛在 /insights/principles/notes（兩段），不會被 /insights/:id 吃掉。
const router = Router();
const LIST_LIMIT = 500;

type NoteRow = typeof insightPrincipleNotesTable.$inferSelect;

function toJson(r: NoteRow) {
  return { id: r.id, principleId: r.principleId, text: r.text, createdAt: r.createdAt.toISOString() };
}

router.get("/insights/principles/notes", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const after = parseAfter(req.query["after"]);
  if (typeof after === "string") return res.status(400).json({ message: after });
  const rows = await db
    .select()
    .from(insightPrincipleNotesTable)
    .where(gt(insightPrincipleNotesTable.id, after))
    .orderBy(asc(insightPrincipleNotesTable.id))
    .limit(LIST_LIMIT);
  return res.json({ notes: rows.map(toJson) });
});

router.post("/insights/principles/notes", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseNoteBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(insightPrincipleNotesTable).values(parsed).returning();
  return res.status(201).json(toJson(row!));
});

export default router;
