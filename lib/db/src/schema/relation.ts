import { pgTable, serial, text, boolean, timestamp, index } from "drizzle-orm/pg-core";

// 🤝 關係面向（幸福指數 v4）的入口網自有狀態，不寫回 HERMES。name 是顯示名，與 feed companion 的 relationDays[].name 相同。
//   pinned＝一定在核心圈；daily＝同住日常，不算照顧率；removed＝不進核心圈
export const relationMarksTable = pgTable("relation_marks", {
  name: text("name").primaryKey(),
  pinned: boolean("pinned").notNull().default(false),
  daily: boolean("daily").notNull().default(false),
  removed: boolean("removed").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// 親近登記（6.2.0）：只存日期，一天最多一筆。只給關係面向的好時光用，不匯出、不進活動明細、不送 HERMES 或 AI
export const relationNearTable = pgTable("relation_near", {
  id: serial("id").primaryKey(),
  date: text("date").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// 快速登記「今天跟誰聊得不錯」（一律當社交性質）
export const relationContactsTable = pgTable(
  "relation_contacts",
  {
    id: serial("id").primaryKey(),
    date: text("date").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(), // face_to_face | call | text
    quality: text("quality").notNull(), // deep | together | help | none
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("relation_contacts_date_idx").on(t.date)],
);
