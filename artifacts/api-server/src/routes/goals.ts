import { Router, type Request, type Response } from "express";
import {
  db, feedSnapshotTable, goalCheckpointsTable, goalLinksTable, goalProposalVerdictsTable, goalTitleHistoryTable, goalsTable,
  happinessIndexHistoryTable, hermesIdeasSnapshotTable,
} from "@workspace/db";
import { and, asc, eq, gt, gte, inArray, like, sql } from "drizzle-orm";
import { isAuthorized } from "../lib/adminSession";
import { computeAlignment, ideaAdvanced, type AlignmentEvidence, type AlignmentHistoryRow } from "../lib/goalAlignment";
import {
  GOAL_CODE, MAX_ACTIVE_GOALS, dimScoresOfHistoryRow, evidenceId, findProposal, hasEvidence, nextGoalCode, parseAfter, parseCreateCheckpointBody, parseCreateGoalBody,
  parseGoalVerdictBody, parseLinkBody, parsePatchCheckpointBody, parsePatchGoalBody, planProposalApply, wouldExceedActiveLimit,
} from "../lib/goals";

// 🧭 目標（2026-12-14）：契約見 docs/goals-api.md。全部要 isAuthorized（x-admin-password 或登入 session），否則 401。
// 資料讀取（這支）與對準度數學（lib/goalAlignment.ts）分開。
// 路由順序：/goals/verdicts 必須先於任何 /goals/:code 註冊。
const router = Router();
const LIST_LIMIT = 500;
const GOAL_AI_FEED = "goal-ai";

type GoalRow = typeof goalsTable.$inferSelect;
type CheckpointRow = typeof goalCheckpointsTable.$inferSelect;
type LinkRow = typeof goalLinksTable.$inferSelect;
type HistoryRow = typeof goalTitleHistoryTable.$inferSelect;
type VerdictRow = typeof goalProposalVerdictsTable.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const deny = (res: Response) => res.status(401).json({ message: "需要管理員權限" });
const taipeiToday = (): string => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
const isUnique = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === "23505" || err?.cause?.code === "23505";
};
const dayStr = (d: string | Date): string => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);

const checkpointJson = (c: CheckpointRow) => ({ id: c.id, text: c.text, due: c.due, done: c.doneAt !== null, doneAt: c.doneAt ? c.doneAt.toISOString() : null, sort: c.sort, createdAt: c.createdAt.toISOString() });
const linkJson = (l: LinkRow) => ({ id: l.id, kind: l.kind, ref: l.ref, source: l.source, createdAt: l.createdAt.toISOString() });
const historyJson = (h: HistoryRow) => ({ id: h.id, title: h.title, source: h.source, createdAt: h.createdAt.toISOString() });
const verdictJson = (v: VerdictRow) => ({ id: v.id, proposalId: v.proposalId, goalCode: v.goalCode, verdict: v.verdict, createdAt: v.createdAt.toISOString() });

async function loadGoalAiPayload(): Promise<unknown> {
  const [row] = await db.select().from(feedSnapshotTable).where(eq(feedSnapshotTable.name, GOAL_AI_FEED)).limit(1);
  return row ? row.payload : null;
}

/** 讀出目標（可只取某幾個 code）連同檢查點、根據、改字歷程與對準度。 */
async function loadGoals(codes?: string[]) {
  const goals: GoalRow[] = codes
    ? await db.select().from(goalsTable).where(inArray(goalsTable.code, codes)).orderBy(asc(goalsTable.id))
    : await db.select().from(goalsTable).orderBy(asc(goalsTable.id));
  if (goals.length === 0) return [];
  const ids = goals.map((g) => g.id);
  const [checkpoints, links, histories] = await Promise.all([
    db.select().from(goalCheckpointsTable).where(inArray(goalCheckpointsTable.goalId, ids)).orderBy(asc(goalCheckpointsTable.sort), asc(goalCheckpointsTable.id)),
    db.select().from(goalLinksTable).where(inArray(goalLinksTable.goalId, ids)).orderBy(asc(goalLinksTable.id)),
    db.select().from(goalTitleHistoryTable).where(inArray(goalTitleHistoryTable.goalId, ids)).orderBy(asc(goalTitleHistoryTable.id)),
  ]);

  const today = taipeiToday();
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 27 * 86_400_000).toISOString().slice(0, 10);
  const [hhiRows, ideasSnap, feedPayload, wrong] = await Promise.all([
    db.select().from(happinessIndexHistoryTable).where(gte(happinessIndexHistoryTable.date, since)),
    db.select().from(hermesIdeasSnapshotTable).limit(1),
    loadGoalAiPayload(),
    // 使用者說「不對」的出處不列入計算
    db.select({ id: goalProposalVerdictsTable.proposalId }).from(goalProposalVerdictsTable).where(and(eq(goalProposalVerdictsTable.verdict, "no"), like(goalProposalVerdictsTable.proposalId, "ev%"))),
  ]);
  const wrongIds = new Set(wrong.map((w) => w.id));
  const history: AlignmentHistoryRow[] = hhiRows.map((r) => ({ date: dayStr(r.date), scores: dimScoresOfHistoryRow({ ...r, v4Dims: r.v4Dims }) }));
  const ideas = ideasSnap[0]?.ideas ?? [];
  const feedGoals = (feedPayload && typeof feedPayload === "object" && Array.isArray((feedPayload as { goals?: unknown }).goals) ? (feedPayload as { goals: Array<{ code?: string; evidence?: Array<AlignmentEvidence & { text?: unknown }> }> }).goals : []);

  return goals.map((g) => {
    const cps = checkpoints.filter((c) => c.goalId === g.id);
    const lks = links.filter((l) => l.goalId === g.id);
    const linkedIdeas = lks.filter((l) => l.kind === "idea").map((l) => ideas.find((i) => i.id === l.ref)).filter((i): i is NonNullable<typeof i> => !!i);
    const evidence = (feedGoals.find((f) => f.code === g.code)?.evidence ?? []).filter((e) => typeof e?.date === "string" && (e.stance === "aligned" || e.stance === "drift") && !wrongIds.has(evidenceId(g.code, { date: e.date, text: String(e.text ?? "") })));
    const alignment = computeAlignment({
      today,
      dims: g.dims,
      history,
      ideas: linkedIdeas.map((i) => ({ advanced: ideaAdvanced(i, today) })),
      evidence,
    });
    return {
      id: g.id, code: g.code, title: g.title, detail: g.detail, status: g.status, dims: g.dims,
      createdAt: g.createdAt.toISOString(), updatedAt: g.updatedAt.toISOString(),
      checkpoints: cps.map(checkpointJson),
      links: lks.map(linkJson),
      titleHistory: histories.filter((h) => h.goalId === g.id).map(historyJson),
      alignment,
    };
  });
}

async function findGoal(code: string, runner: Pick<Tx, "select"> = db): Promise<GoalRow | null> {
  if (!GOAL_CODE.test(code)) return null;
  const [g] = await runner.select().from(goalsTable).where(eq(goalsTable.code, code)).limit(1);
  return g ?? null;
}
async function activeCount(runner: Pick<Tx, "select"> = db, excludeId?: number): Promise<number> {
  const rows = await runner.select({ id: goalsTable.id }).from(goalsTable).where(eq(goalsTable.status, "active"));
  return rows.filter((r) => r.id !== excludeId).length;
}

// ── 提案判決（先註冊，避免被 /goals/:code 系列吃掉） ──────────────────────────
router.get("/goals/verdicts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const after = parseAfter(req.query["after"]);
  if (typeof after === "string") return res.status(400).json({ message: after });
  const rows = await db.select().from(goalProposalVerdictsTable).where(gt(goalProposalVerdictsTable.id, after)).orderBy(asc(goalProposalVerdictsTable.id)).limit(LIST_LIMIT);
  return res.json({ verdicts: rows.map(verdictJson) });
});

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

router.post("/goals/verdicts", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const parsed = parseGoalVerdictBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  try {
    const row = await db.transaction(async (tx) => {
      const goal = await findGoal(parsed.goalCode, tx);
      if (!goal) throw new HttpError(404, "找不到這個目標");
      const [dup] = await tx.select({ id: goalProposalVerdictsTable.id }).from(goalProposalVerdictsTable).where(eq(goalProposalVerdictsTable.proposalId, parsed.proposalId)).limit(1);
      if (dup) throw new HttpError(409, "這個提案已經判過了");
      // 提案必須在最新的 goal-ai feed 裡（yes、no 都檢查，避免亂填 id）
      const [feed] = await tx.select().from(feedSnapshotTable).where(eq(feedSnapshotTable.name, GOAL_AI_FEED)).limit(1);
      const proposal = findProposal(feed ? feed.payload : null, parsed.goalCode, parsed.proposalId);
      if (!proposal) {
        // 不是提案，就可能是某則出處的「不對」：只收 no，不改目標
        if (!hasEvidence(feed ? feed.payload : null, parsed.goalCode, parsed.proposalId)) throw new HttpError(404, "找不到這個提案（可能已被新一輪取代）");
        if (parsed.verdict !== "no") throw new HttpError(400, "出處只能回報不對");
      } else if (parsed.verdict === "yes") {
        const plan = planProposalApply(proposal);
        if (plan.op === "addLink") {
          await tx.insert(goalLinksTable).values({ goalId: goal.id, kind: plan.kind, ref: plan.ref, source: plan.source }).onConflictDoNothing();
        } else {
          await tx.update(goalsTable).set({ title: plan.title, updatedAt: new Date() }).where(eq(goalsTable.id, goal.id));
          await tx.insert(goalTitleHistoryTable).values({ goalId: goal.id, title: plan.title, source: plan.source });
        }
      }
      const [v] = await tx.insert(goalProposalVerdictsTable).values(parsed).returning();
      return v!;
    });
    return res.status(201).json(verdictJson(row));
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ message: e.message });
    if (isUnique(e)) return res.status(409).json({ message: "這個提案已經判過了" });
    throw e;
  }
});

// ── 目標 ────────────────────────────────────────────────────────────────
router.get("/goals", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  return res.json({ goals: await loadGoals() });
});

router.post("/goals", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const parsed = parseCreateGoalBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  try {
    let code = "";
    for (let attempt = 0; ; attempt++) {
      try {
        code = await db.transaction(async (tx) => {
          if (wouldExceedActiveLimit(await activeCount(tx))) throw new HttpError(409, `同時進行的目標最多 ${MAX_ACTIVE_GOALS} 個`);
          const existing = await tx.select({ code: goalsTable.code }).from(goalsTable);
          const next = nextGoalCode(existing.map((r) => r.code));
          if (!next) throw new HttpError(409, "目標數量已達上限");
          const [g] = await tx.insert(goalsTable).values({ code: next, title: parsed.title, detail: parsed.detail, status: "active", dims: parsed.dims }).returning();
          await tx.insert(goalTitleHistoryTable).values({ goalId: g!.id, title: parsed.title, source: "user" });
          return g!.code;
        });
        break;
      } catch (e) {
        if (isUnique(e) && attempt < 2) continue; // 同時新增撞到同一個 code：重試
        throw e;
      }
    }
    const [goal] = await loadGoals([code]);
    return res.status(201).json(goal);
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ message: e.message });
    throw e;
  }
});

router.patch("/goals/:code", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const code = String(req.params["code"]);
  const parsed = parsePatchGoalBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  try {
    const updated = await db.transaction(async (tx) => {
      const goal = await findGoal(code, tx);
      if (!goal) throw new HttpError(404, "找不到這個目標");
      if (parsed.status === "active" && goal.status !== "active" && wouldExceedActiveLimit(await activeCount(tx, goal.id))) {
        throw new HttpError(409, `同時進行的目標最多 ${MAX_ACTIVE_GOALS} 個`);
      }
      const set: Partial<typeof goalsTable.$inferInsert> = { updatedAt: new Date() };
      if (parsed.title !== undefined) set.title = parsed.title;
      if (parsed.detail !== undefined) set.detail = parsed.detail;
      if (parsed.status !== undefined) set.status = parsed.status;
      if (parsed.dims !== undefined) set.dims = parsed.dims;
      await tx.update(goalsTable).set(set).where(eq(goalsTable.id, goal.id));
      if (parsed.title !== undefined && parsed.title !== goal.title) {
        await tx.insert(goalTitleHistoryTable).values({ goalId: goal.id, title: parsed.title, source: "user" });
      }
      return goal.code;
    });
    const [goal] = await loadGoals([updated]);
    return res.json(goal);
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ message: e.message });
    throw e;
  }
});

// ── 檢查點 ──────────────────────────────────────────────────────────────
router.post("/goals/:code/checkpoints", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const parsed = parseCreateCheckpointBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const goal = await findGoal(String(req.params["code"]));
  if (!goal) return res.status(404).json({ message: "找不到這個目標" });
  const [maxRow] = await db.select({ m: sql<number>`coalesce(max(${goalCheckpointsTable.sort}), -1)` }).from(goalCheckpointsTable).where(eq(goalCheckpointsTable.goalId, goal.id));
  const [row] = await db.insert(goalCheckpointsTable).values({ goalId: goal.id, text: parsed.text, due: parsed.due, sort: Number(maxRow?.m ?? -1) + 1 }).returning();
  return res.status(201).json(checkpointJson(row!));
});

const parseId = (v: unknown): number | null => (typeof v === "string" && /^[0-9]{1,9}$/.test(v) ? Number(v) : null);

router.patch("/goals/:code/checkpoints/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const parsed = parsePatchCheckpointBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const goal = await findGoal(String(req.params["code"]));
  const id = parseId(req.params["id"]);
  if (!goal || id === null) return res.status(404).json({ message: "找不到這個檢查點" });
  const [cp] = await db.select().from(goalCheckpointsTable).where(and(eq(goalCheckpointsTable.id, id), eq(goalCheckpointsTable.goalId, goal.id))).limit(1);
  if (!cp) return res.status(404).json({ message: "找不到這個檢查點" });
  const set: Partial<typeof goalCheckpointsTable.$inferInsert> = {};
  if (parsed.text !== undefined) set.text = parsed.text;
  if (parsed.due !== undefined) set.due = parsed.due;
  if (parsed.done !== undefined) set.doneAt = parsed.done ? (cp.doneAt ?? new Date()) : null;
  const [row] = await db.update(goalCheckpointsTable).set(set).where(eq(goalCheckpointsTable.id, cp.id)).returning();
  return res.json(checkpointJson(row!));
});

router.delete("/goals/:code/checkpoints/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const goal = await findGoal(String(req.params["code"]));
  const id = parseId(req.params["id"]);
  if (!goal || id === null) return res.status(404).json({ message: "找不到這個檢查點" });
  const del = await db.delete(goalCheckpointsTable).where(and(eq(goalCheckpointsTable.id, id), eq(goalCheckpointsTable.goalId, goal.id))).returning({ id: goalCheckpointsTable.id });
  if (del.length === 0) return res.status(404).json({ message: "找不到這個檢查點" });
  return res.status(204).end();
});

// ── 根據（links） ───────────────────────────────────────────────────────
router.post("/goals/:code/links", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const parsed = parseLinkBody(req.body);
  if (typeof parsed === "string") return res.status(400).json({ message: parsed });
  const goal = await findGoal(String(req.params["code"]));
  if (!goal) return res.status(404).json({ message: "找不到這個目標" });
  const inserted = await db.insert(goalLinksTable).values({ goalId: goal.id, kind: parsed.kind, ref: parsed.ref, source: "user" }).onConflictDoNothing().returning();
  if (inserted.length === 0) return res.status(409).json({ message: "這個根據已經掛在目標上了" });
  return res.status(201).json(linkJson(inserted[0]!));
});

router.delete("/goals/:code/links/:id", async (req: Request, res: Response) => {
  if (!isAuthorized(req.headers["x-admin-password"])) return deny(res);
  const goal = await findGoal(String(req.params["code"]));
  const id = parseId(req.params["id"]);
  if (!goal || id === null) return res.status(404).json({ message: "找不到這個根據" });
  const del = await db.delete(goalLinksTable).where(and(eq(goalLinksTable.id, id), eq(goalLinksTable.goalId, goal.id))).returning({ id: goalLinksTable.id });
  if (del.length === 0) return res.status(404).json({ message: "找不到這個根據" });
  return res.status(204).end();
});

export default router;
