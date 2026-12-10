import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// 使用者對思想脈絡候選句的 ✓（yes＝收下）／✕（no＝退回）（2026-12-10）。原始資料：只新增、不修改、不刪除。
// 入口網不主動寫回知識庫，由管線帶管理密碼 GET /api/thought/claims/verdicts 增量拉取，下一輪套用。
export const thoughtClaimVerdictsTable = pgTable("thought_claim_verdicts", {
  id: serial("id").primaryKey(),
  claimId: text("claim_id").notNull(),
  verdict: text("verdict").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
