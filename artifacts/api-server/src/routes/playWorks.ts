import { Router, type Request, type Response } from "express";
import { db, playWishesTable, playWorksTable } from "@workspace/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { parseWishBody, parseWorkBody, workKey } from "../lib/playScore";
import { loadWishes } from "../lib/playSource";
import { taipeiToday } from "../lib/companionActions";
import { isRowId } from "../lib/inputGuards";
import { afterUserChange } from "../lib/dashboardSummary";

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
  // 同一天同名（去空白、不分大小寫）已登記過＝重複送出，不重複計分
  const same = await db.select().from(playWorksTable).where(eq(playWorksTable.date, parsed.date));
  if (same.some((w) => workKey(w) === workKey(parsed))) return res.status(409).json({ message: "這天已經登記過這個作品" });
  const [row] = await db.insert(playWorksTable).values(parsed).returning();
  afterUserChange();
  return res.status(201).json({ id: row!.id, date: row!.date, title: row!.title, kind: row!.kind, stars: row!.stars, note: row!.note, createdAt: row!.createdAt.toISOString() });
});

router.delete("/play/works/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const id = Number(req.params["id"]);
  if (!isRowId(id)) return res.status(400).json({ message: "id 必須是正整數" });
  const deleted = await db.delete(playWorksTable).where(eq(playWorksTable.id, id)).returning({ id: playWorksTable.id });
  if (deleted.length === 0) return res.status(404).json({ message: "找不到這筆作品" });
  afterUserChange();
  return res.status(204).end();
});

// 想玩／想看清單：30 天內上市給期待加分。6.3.0 起由日記萃取（feed works 的 wishes），GET 回舊清單＋日記的合併；寫入 API 只留給 HERMES 更正舊資料。
const wishOf = (r: typeof playWishesTable.$inferSelect) => ({ id: r.id, title: r.title, kind: r.kind, releaseDate: r.releaseDate, createdAt: r.createdAt.toISOString() });

router.get("/play/wishes", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  return res.json({ wishes: (await loadWishes()).map((w) => ({ id: w.id ?? null, title: w.title, kind: w.kind, releaseDate: w.releaseDate, since: w.since })) });
});

router.post("/play/wishes", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const parsed = parseWishBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const [row] = await db.insert(playWishesTable).values(parsed).returning();
  afterUserChange();
  return res.status(201).json(wishOf(row!));
});

router.post("/play/wishes/:id/done", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const id = Number(req.params["id"]);
  if (!isRowId(id)) return res.status(400).json({ message: "id 必須是正整數" });
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await db.transaction(async (tx) => {
    const [wish] = await tx.select().from(playWishesTable).where(and(eq(playWishesTable.id, id), isNull(playWishesTable.doneWorkId))).for("update");
    if (!wish) return null;
    const parsed = parseWorkBody({ date: body["date"], stars: body["stars"], note: body["note"], title: wish.title, kind: wish.kind }, taipeiToday());
    if (typeof parsed === "string") return parsed;
    const [work] = await tx.insert(playWorksTable).values(parsed).returning();
    await tx.update(playWishesTable).set({ doneWorkId: work!.id }).where(eq(playWishesTable.id, id));
    return work!;
  });
  if (result === null) return res.status(404).json({ message: "找不到這筆想玩清單" });
  if (typeof result === "string") return res.status(400).json({ message: result });
  afterUserChange();
  return res.status(201).json({ id: result.id, date: result.date, title: result.title, kind: result.kind, stars: result.stars, note: result.note, createdAt: result.createdAt.toISOString() });
});

router.delete("/play/wishes/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要管理員權限" });
  const id = Number(req.params["id"]);
  if (!isRowId(id)) return res.status(400).json({ message: "id 必須是正整數" });
  const deleted = await db.delete(playWishesTable).where(and(eq(playWishesTable.id, id), isNull(playWishesTable.doneWorkId))).returning({ id: playWishesTable.id });
  if (deleted.length === 0) return res.status(404).json({ message: "找不到這筆想玩清單" });
  afterUserChange();
  return res.status(204).end();
});

export default router;
