import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// 倉庫問題樹（4.8.0）：使用者在 #repos 頁按「✓ 分類對」或「換分類」的結果，一個倉庫一列（覆寫 feed repo-tree 的分類）。
// 倉庫名稱屬個資，只存在資料庫。feed 沒列的新倉庫，歸類也存在這裡。
export const repoTreeOverridesTable = pgTable("repo_tree_overrides", {
  repoName: text("repo_name").primaryKey(),
  domain: text("domain").notNull(),
  sub: text("sub").notNull(),
  confirmed: boolean("confirmed").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
