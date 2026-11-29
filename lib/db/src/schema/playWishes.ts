import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";

// 🎮 想玩／想看清單（幸福指數 v4）：未來 30 天內上市的作品給玩樂面向期待加分；玩過後轉成 play_works（done_work_id）。
export const playWishesTable = pgTable("play_wishes", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  kind: text("kind").notNull(),
  releaseDate: text("release_date"), // YYYY-MM-DD；不知道＝null
  doneWorkId: integer("done_work_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
