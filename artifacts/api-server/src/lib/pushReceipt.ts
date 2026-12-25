// 推送收件紀錄：推送端先問「這份內容你有了嗎」，有就不送。
// 規則放在入口網這端，因為入口網一直在改版：解析方式或 schema 一變，推送端看到的「內容沒變」就不夠了。
// 任何一步出錯都當成「請送」——寧可多送一次，不可漏掉新內容。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextFunction, Request, Response } from "express";
import { db, pushReceiptTable, type PushReceiptRow } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "./logger";

const FEED = /^[a-z0-9][a-z0-9-]{0,59}$/;
const DIGEST = /^[0-9a-f]{40}$/;
/** 就算內容一直沒變，隔這麼久也請推送端完整送一次 */
export const FULL_RESEND_MS = 24 * 60 * 60 * 1000;

function buildOf(path: string): string {
  try {
    return createHash("sha1").update(readFileSync(path)).digest("hex").slice(0, 12);
  } catch {
    return `boot-${Date.now()}`; // 讀不到自己就當成新版本：重啟後每種資料多送一次
  }
}
/** 正式環境整個 api-server 打包成一個檔，它的雜湊就是版本 */
export const BUILD = buildOf(fileURLToPath(import.meta.url));

export interface PushKey { feed: string; digest: string }

export function parsePushKey(feed: unknown, digest: unknown): PushKey | null {
  return typeof feed === "string" && FEED.test(feed) && typeof digest === "string" && DIGEST.test(digest) ? { feed, digest } : null;
}

export type NeedReason = "new" | "changed" | "portal-updated" | "daily";

/** 需要重送的原因；null＝不必送 */
export function needReason(row: Pick<PushReceiptRow, "digest" | "build" | "sentAt"> | undefined, digest: string, nowMs: number, build = BUILD): NeedReason | null {
  if (!row) return "new";
  if (row.digest !== digest) return "changed";
  if (row.build !== build) return "portal-updated";
  return nowMs - row.sentAt.getTime() >= FULL_RESEND_MS ? "daily" : null;
}

export async function readReceipt(feed: string): Promise<PushReceiptRow | null> {
  try {
    const [row] = await db.select().from(pushReceiptTable).where(eq(pushReceiptTable.feed, feed)).limit(1);
    return row ?? null;
  } catch (err) {
    logger.warn({ err, feed }, "push receipt unavailable");
    return null;
  }
}

export async function checkPush({ feed, digest }: PushKey): Promise<NeedReason | null> {
  const row = await readReceipt(feed);
  const reason = needReason(row ?? undefined, digest, Date.now());
  if (reason !== null) return reason;
  try {
    await db.update(pushReceiptTable).set({ checkedAt: new Date() }).where(eq(pushReceiptTable.feed, feed));
    return null;
  } catch (err) {
    logger.warn({ err, feed }, "push receipt not confirmed");
    return "new"; // 確認時間寫不進去：請它整份送
  }
}

export async function saveReceipt({ feed, digest }: PushKey, at: Date): Promise<void> {
  await db
    .insert(pushReceiptTable)
    .values({ feed, digest, build: BUILD, checkedAt: at, sentAt: at, changedAt: at })
    .onConflictDoUpdate({
      target: pushReceiptTable.feed,
      set: {
        digest, build: BUILD, checkedAt: at, sentAt: at,
        changedAt: sql`case when ${pushReceiptTable.digest} = excluded.digest then ${pushReceiptTable.changedAt} else excluded.changed_at end`,
      },
    });
}

/** 端點對應的資料名稱：/admin/feed/topics → feed-topics，/admin/hermes-graph → hermes-graph（與推送端的命名相同） */
export const feedOfPath = (path: string): string => path.replace(/^\/admin\//, "").replace(/\/+$/, "").replaceAll("/", "-");

/** 推送成功（2xx）才記，後完成的覆蓋先完成的（與資料本身的覆寫順序一致）。沒帶指紋的推送（手動補推、舊腳本）會讓手上的內容跟紀錄對不上，把那筆作廢 */
export function recordPush(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== "POST" || !req.path.startsWith("/admin/") || req.path === "/admin/push-check") return next();
  const key = parsePushKey(req.headers["x-push-feed"], req.headers["x-push-digest"]);
  const feed = key?.feed ?? feedOfPath(req.path);
  const at = new Date();
  res.on("finish", () => {
    if (res.statusCode < 200 || res.statusCode >= 300) return;
    const done = key ? saveReceipt(key, at) : db.delete(pushReceiptTable).where(eq(pushReceiptTable.feed, feed));
    Promise.resolve(done).catch((err: unknown) => logger.warn({ err, feed }, "push receipt not saved"));
  });
  next();
}

/** 資料「確認到什麼時候」：沒重送不代表舊，推送端每輪都重算過、確認內容一樣 */
export function confirmedAt(stored: Date, receipt: Pick<PushReceiptRow, "checkedAt"> | null): Date {
  return receipt && receipt.checkedAt > stored ? receipt.checkedAt : stored;
}

export const taipeiIso = (d: Date): string => `${new Date(d.getTime() + 8 * 3_600_000).toISOString().slice(0, 19)}+08:00`;

/** payload 自帶的 computedAt 是「算到什麼時候」，換成確認時間，各頁的過期判斷才不會誤報 */
export function withConfirmedAt(payload: unknown, at: Date): unknown {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const own = (payload as Record<string, unknown>)["computedAt"];
  return typeof own === "string" && Date.parse(own) < at.getTime() ? { ...payload, computedAt: taipeiIso(at) } : payload;
}
