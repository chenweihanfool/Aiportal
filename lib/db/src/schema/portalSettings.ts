import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";

// 入口網設定（key → JSON）。retired＝{ on, since, log }（退休模式，幸福指數 v4 的關係面向用）
export const portalSettingsTable = pgTable("portal_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
