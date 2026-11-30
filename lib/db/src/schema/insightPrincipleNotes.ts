import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// 使用者對某條判準說「說歪了，其實是…」（2026-11-30）。原話是原始資料：只新增、不修改、不刪除。
// 入口網不主動寫回知識庫，由管線帶管理密碼 GET /api/insights/principles/notes 增量拉取，下一輪照這句話改。
export const insightPrincipleNotesTable = pgTable("insight_principle_notes", {
  id: serial("id").primaryKey(),
  principleId: text("principle_id").notNull(),
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
