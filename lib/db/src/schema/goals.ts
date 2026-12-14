import { date, integer, pgTable, serial, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";

// 🧭 目標（2026-12-14，MERIDIAN 改版）：總體方向。串接過去（根據：人生觀／判準／心得／想法）與現在（有沒有往那裡走）。
// 本人在入口網直接編輯；AI 提案由 kb-pipeline 推 goal-ai feed，使用者 ✓ 才套用（POST /api/goals/verdicts）。
// 契約見 docs/goals-api.md。同時 active 的目標最多 3 個（由 api-server 檢查，回 409）。
export const goalsTable = pgTable("goals", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // G-01 起依序產生，^G-[0-9]{2,3}$
  title: text("title").notNull(), // 1～80 字，方向句
  detail: text("detail").notNull().default(""), // 0～300 字
  status: text("status").notNull().default("active"), // active｜paused｜done｜dropped
  dims: text("dims").array().notNull().default([]), // 面向 key 子集：lifeFreedom fitness calm mind social travel
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// 方向句的改字歷程：只新增。source＝user（本人改）｜ai（使用者按 ✓ 收下 AI 改寫）。
export const goalTitleHistoryTable = pgTable(
  "goal_title_history",
  {
    id: serial("id").primaryKey(),
    goalId: integer("goal_id").notNull().references(() => goalsTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    source: text("source").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("goal_title_history_goal_idx").on(t.goalId)],
);

// 檢查點：text 1～80；due 可空；doneAt 有值＝已完成。
export const goalCheckpointsTable = pgTable(
  "goal_checkpoints",
  {
    id: serial("id").primaryKey(),
    goalId: integer("goal_id").notNull().references(() => goalsTable.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    due: date("due"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("goal_checkpoints_goal_idx").on(t.goalId)],
);

// 根據（為什麼往這裡走）：kind＝view｜principle｜insight｜idea，ref 格式依 kind；source＝user｜ai。同一 goal＋kind＋ref 唯一。
export const goalLinksTable = pgTable(
  "goal_links",
  {
    id: serial("id").primaryKey(),
    goalId: integer("goal_id").notNull().references(() => goalsTable.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    ref: text("ref").notNull(),
    source: text("source").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("goal_links_goal_kind_ref_uq").on(t.goalId, t.kind, t.ref)],
);

// AI 提案的 ✓（yes）／✕（no）：只新增。同一 proposalId 只能判一次（重複 409）。管線帶管理密碼 GET /api/goals/verdicts 增量拉取。
export const goalProposalVerdictsTable = pgTable("goal_proposal_verdicts", {
  id: serial("id").primaryKey(),
  proposalId: text("proposal_id").notNull().unique(),
  goalCode: text("goal_code").notNull(),
  verdict: text("verdict").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type GoalRow = typeof goalsTable.$inferSelect;
export type GoalTitleHistoryRow = typeof goalTitleHistoryTable.$inferSelect;
export type GoalCheckpointRow = typeof goalCheckpointsTable.$inferSelect;
export type GoalLinkRow = typeof goalLinksTable.$inferSelect;
export type GoalProposalVerdictRow = typeof goalProposalVerdictsTable.$inferSelect;
