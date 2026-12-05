import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// 倉庫問題樹的 AI 自動分類（4.9.0）：feed repo-tree 沒列、使用者也沒歸類的新倉庫，由 api-server 定時請 DeepSeek 判斷。
// 一個倉庫一列，只判斷一次；domain／sub 為 null＝放不進既有領域，留在「待分類」。使用者按 ✓／換分類後以 repo_tree_overrides 為準。
// 倉庫名稱屬個資，只存在資料庫。
export const repoTreeAiTable = pgTable("repo_tree_ai", {
  repoName: text("repo_name").primaryKey(),
  domain: text("domain"),
  sub: text("sub"),
  why: text("why").notNull().default(""),
  unsure: boolean("unsure").notNull().default(true),
  model: text("model").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
