import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// 使用者對人生觀新版的 ✓（yes＝接進主張）／✕（no＝維持舊句）（2026-12-03）。原始資料：只新增、不修改、不刪除。
// 入口網不主動寫回知識庫，由管線帶管理密碼 GET /api/insights/views/verdicts 增量拉取，下一輪套用到 views.json。
export const insightViewVerdictsTable = pgTable("insight_view_verdicts", {
  id: serial("id").primaryKey(),
  faceId: text("face_id").notNull(),
  proposalId: text("proposal_id").notNull(),
  verdict: text("verdict").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
