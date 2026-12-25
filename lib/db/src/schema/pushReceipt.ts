import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// 推送收件紀錄：每種整包覆寫的資料一列，讓推送端「先問再送」——內容沒變就不必重送、重寫。
// 以入口網這端為準：build 是收下當時的 api-server 版本，入口網改版後對不上就請推送端重送一次（見 lib/pushReceipt.ts）。
export const pushReceiptTable = pgTable("push_receipt", {
  feed: text("feed").primaryKey(),
  digest: text("digest").notNull(),
  build: text("build").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(), // 最後一次確認內容仍是最新（含剛收下）
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull(), // 最後一次收下整份
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull(), // 內容最後一次真的不同
});

export type PushReceiptRow = typeof pushReceiptTable.$inferSelect;
