import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// 案件狀態回寫（2026-12）：使用者在入口網把案件標成「已結案」或「進行中」。
// 只新增、不修改、不刪除；反悔＝再新增一筆反向狀態。每個案件以 id 最大的一筆為準。
// 入口網不主動寫回知識庫，由 kb-pipeline 帶管理密碼 GET /api/case-status?after= 拉取。
//   status = 'closed'  已結案
//   status = 'active'  進行中
export type CaseStatusValue = "closed" | "active";

export const caseStatusChangesTable = pgTable("case_status_changes", {
  id: serial("id").primaryKey(),
  caseName: text("case_name").notNull(),
  status: text("status").$type<CaseStatusValue>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
