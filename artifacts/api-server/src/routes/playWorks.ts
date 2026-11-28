import { Router, type Request, type Response } from "express";
import { db, playWorksTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { parseWorkBody } from "../lib/playScore";
import { taipeiToday } from "../lib/companionActions";

const router = Router();

// 🎮 玩樂面向的作品登記（幸福指數 v4）：入口網自己的狀態，不寫回 HERMES。
router.get("/play/works", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  const rows = await db.select().from(playWorksTable).orderBy(desc(playWorksTable.date), desc(playWorksTable.id)).limit(500);
  return res.json({ works: rows.map((r) => ({ id: r.id, date: r.date, title: r.title, kind: r.kind, stars: r.stars, note: r.note, createdAt: r.createdAt.toISOString() })) });
});

router.post("/play/works", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseWorkBody(req.body, taipeiToday());
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(playWorksTable).values(parsed).returning();
  return res.status(201).json({ id: row!.id, date: row!.date, title: row!.title, kind: row!.kind, stars: row!.stars, note: row!.note, createdAt: row!.createdAt.toISOString() });
});

router.delete("/play/works/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const id = Number(req.params["id"]);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "id 必須是正整數" });
  const deleted = await db.delete(playWorksTable).where(eq(playWorksTable.id, id)).returning({ id: playWorksTable.id });
  if (deleted.length === 0) return res.status(404).json({ message: "找不到這筆作品" });
  return res.status(204).end();
});

export default router;
