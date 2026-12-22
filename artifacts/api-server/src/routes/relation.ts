import { Router, type Request, type Response } from "express";
import { db, relationContactsTable, relationMarksTable, relationNearTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { parsePersonName, taipeiToday } from "../lib/companionActions";
import { parseContactBody, parseMarkBody, parseNearBody } from "../lib/relationScore";
import { loadRetired, saveRetired, toggleRetired } from "../lib/portalSettings";
import { isRowId } from "../lib/inputGuards";
import { afterUserChange } from "../lib/dashboardSummary";

const router = Router();

// 🤝 關係面向的入口網自有狀態（幸福指數 v4）：核心圈標記、快速登記相處、退休模式。不寫回 HERMES。
router.get("/relation/marks", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  const rows = await db.select().from(relationMarksTable);
  return res.json({ marks: rows.map((r) => ({ name: r.name, pinned: r.pinned, daily: r.daily, removed: r.removed })) });
});

/** 三個標記都關掉就把那一列刪掉 */
router.put("/relation/marks/:name", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const name = parsePersonName(req.params["name"]);
  if (!name) return res.status(400).json({ message: "name 必須是 1–60 字" });
  const mark = parseMarkBody(req.body);
  if (typeof mark === "string") return res.status(400).json({ message: mark });
  if (!mark.pinned && !mark.daily && !mark.removed) await db.delete(relationMarksTable).where(eq(relationMarksTable.name, name));
  else await db.insert(relationMarksTable).values({ name, ...mark }).onConflictDoUpdate({ target: relationMarksTable.name, set: { ...mark, updatedAt: new Date() } });
  afterUserChange();
  return res.json({ name, ...mark });
});

const contactOf = (r: typeof relationContactsTable.$inferSelect) => ({ id: r.id, date: r.date, name: r.name, type: r.type, quality: r.quality });

router.get("/relation/contacts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  const rows = await db.select().from(relationContactsTable).orderBy(desc(relationContactsTable.date), desc(relationContactsTable.id)).limit(100);
  return res.json({ contacts: rows.map(contactOf) });
});

router.post("/relation/contacts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseContactBody(req.body, taipeiToday());
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(relationContactsTable).values(parsed).returning();
  afterUserChange();
  return res.status(201).json(contactOf(row!));
});

router.delete("/relation/contacts/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const id = Number(req.params["id"]);
  if (!isRowId(id)) return res.status(400).json({ message: "id 必須是正整數" });
  const deleted = await db.delete(relationContactsTable).where(eq(relationContactsTable.id, id)).returning({ id: relationContactsTable.id });
  if (deleted.length === 0) return res.status(404).json({ message: "找不到這筆登記" });
  afterUserChange();
  return res.status(204).end();
});

// 親近登記：只存日期，解鎖才讀得到。刪除用 id，日期不出現在網址與存取紀錄。
const nearOf = (r: typeof relationNearTable.$inferSelect) => ({ id: r.id, date: r.date });

router.get("/relation/near", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  const rows = await db.select().from(relationNearTable).orderBy(desc(relationNearTable.date)).limit(30);
  return res.json({ days: rows.map(nearOf) });
});

/** 同一天重複送出不會多一筆：第一次 201，之後 200 */
router.post("/relation/near", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseNearBody(req.body, taipeiToday());
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(relationNearTable).values(parsed).onConflictDoNothing({ target: relationNearTable.date }).returning();
  if (!row) return res.status(200).json({ date: parsed.date, existed: true });
  afterUserChange();
  return res.status(201).json(nearOf(row));
});

router.delete("/relation/near/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const id = Number(req.params["id"]);
  if (!isRowId(id)) return res.status(400).json({ message: "id 必須是正整數" });
  const deleted = await db.delete(relationNearTable).where(eq(relationNearTable.id, id)).returning({ id: relationNearTable.id });
  if (deleted.length === 0) return res.status(404).json({ message: "找不到這筆登記" });
  afterUserChange();
  return res.status(204).end();
});

router.get("/settings/retired", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  return res.json(await loadRetired());
});

router.put("/settings/retired", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const on = (req.body as { on?: unknown } | undefined)?.on;
  if (typeof on !== "boolean") return res.status(400).json({ message: "on 必須是布林" });
  const next = toggleRetired(await loadRetired(), on, taipeiToday());
  await saveRetired(next);
  afterUserChange();
  return res.json(next);
});

export default router;
