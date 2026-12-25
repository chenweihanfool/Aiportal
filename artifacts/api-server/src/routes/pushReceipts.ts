import { Router, type Request, type Response } from "express";
import { isAuthorized } from "../lib/adminSession";
import { checkPush, parsePushKey } from "../lib/pushReceipt";

const router = Router();

// 推送端送整包之前先問：{feed, digest} → {need, reason}。協定見 docs/feed-api.md「先問再送」。
router.post("/admin/push-check", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return res.status(403).json({ message: "需要管理員權限" });
  const body = (req.body ?? {}) as Record<string, unknown>;
  const key = parsePushKey(body["feed"], body["digest"]);
  if (!key) return res.status(400).json({ message: "feed 或 digest 格式不對" });
  const reason = await checkPush(key);
  return res.json({ need: reason !== null, reason });
});

export default router;
