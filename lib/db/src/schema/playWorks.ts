import { pgTable, serial, smallint, text, timestamp, index } from "drizzle-orm/pg-core";

// 🎮 玩樂面向的作品紀錄（幸福指數 v4，2026-11-29）：使用者在入口網登記玩過／看過的作品與星數。
// 入口網自己的狀態，不寫回 HERMES；HERMES 從日記萃取的作品走泛用 feed `works`，兩者在 playSource.ts 合併。
//   date＝體驗那天（台北 YYYY-MM-DD）；kind∈game/movie/series/book/show/other；stars 1–5。
export const playWorksTable = pgTable(
  "play_works",
  {
    id: serial("id").primaryKey(),
    date: text("date").notNull(),
    title: text("title").notNull(),
    kind: text("kind").notNull(),
    stars: smallint("stars").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("play_works_date_idx").on(t.date)],
);

export type PlayWorkRow = typeof playWorksTable.$inferSelect;
