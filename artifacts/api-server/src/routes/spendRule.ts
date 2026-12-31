import { Router, type Request, type Response } from "express";
import { isAuthorized } from "../lib/adminSession";
import { loadSpendLocks } from "../lib/spendRuleSource";

const router = Router();

// 大宗花費的門檻與上限，一年一筆。只回算好的兩條線與哪天算的，不回總資產。
router.get("/spend-rule", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(401).json({ message: "需要解鎖私領域才能查看" });
  const locks = await loadSpendLocks();
  return res.json({ years: Object.entries(locks).map(([year, { min, cap, at, redo, was }]) => ({ year: Number(year), min, cap, at, ...(redo ? { redo: redo.slice(0, 10) } : {}), ...(was ? { was } : {}) })) });
});

export default router;
