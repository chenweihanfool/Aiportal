import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { contentVersion } from "./lib/contentVersion";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
// 2026-09-11: default 100kb body limit started rejecting collect.ps1's
// full-payload /admin/hermes-graph POST once Events/ passed ~100 files
// (413 Payload Too Large, graph frozen at 105 events). 2mb headroom.
// 2026-10-19: 整包推送（events + hubNarratives 等）逼近 nginx 1m 與這裡的 2mb，一起放寬到 8mb
// （nginx.conf 的 client_max_body_size 同值）。
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: true, limit: "8mb" }));

// Every /api response here is computed live on every request (or explicitly
// rejects with 403/400) — none of it should ever be cached by a browser or
// an intermediate reverse proxy. Express sets an ETag by default even
// without this, which combined with no explicit Cache-Control is exactly
// the combination that lets a cache in front of this server serve a stale
// response instead of hitting it. Disabling etag generation here too so
// there's no conditional-GET path left that could short-circuit a fetch.
app.set("etag", false);
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.use("/api", contentVersion);
app.use("/api", router);

// express.json 的解析錯誤在這裡收尾：壞 JSON 回一致的 {message} 形狀，
// 其他錯誤原樣交給下一個錯誤處理器（沒有就交給 Express 預設）。
export function jsonErrorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  const type = (err as { type?: unknown } | null)?.type;
  if (type === "entity.parse.failed") return void res.status(400).json({ message: "請求內容不是合法的 JSON" });
  if (type === "entity.too.large") return void res.status(413).json({ message: "請求內容太大" });
  next(err);
}

app.use(jsonErrorHandler);

export default app;
