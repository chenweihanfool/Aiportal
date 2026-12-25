// 沒變的內容不重傳：GET 回應帶 x-content-version，前端下次帶 x-have-version 來問，一樣就回 204。
// 不用瀏覽器內建的 ETag 快取：那會把私人資料寫進磁碟，登出後還在。這裡由前端記在記憶體裡（gis-portal/src/contentCache.ts），
// Cache-Control 維持 no-store。
import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const VERSION = "x-content-version";
const CLOCKS = "x-content-clocks";

/** 告訴版本比對：這些字串只是「確認到什麼時候」，不算內容；204 時把新的值帶給前端換上 */
export function setClocks(res: Response, ...clocks: string[]): void {
  res.locals["clocks"] = clocks;
}

export function contentVersion(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== "GET") return next();
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode !== 200) return json(body);
    const text = JSON.stringify(body);
    const clocks = (res.locals["clocks"] as string[] | undefined) ?? [];
    const version = createHash("sha1").update(clocks.reduce((t, c) => t.replaceAll(`"${c}"`, '""'), text)).digest("hex").slice(0, 20);
    res.setHeader(VERSION, version);
    if (clocks.length > 0) res.setHeader(CLOCKS, clocks.join(","));
    if (req.headers["x-have-version"] === version) return res.status(204).end();
    return res.type("json").send(text);
  };
  next();
}
