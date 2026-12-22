// 🧭 目標 API 的純函式：body 驗證、code 產生、活躍上限、AI 提案查找與套用計畫。路由與測試共用，不碰資料庫。
// 契約見 docs/goals-api.md。驗證函式回正規化物件，或回錯誤訊息字串（路由回 400）。
export { parseAfter } from "./knowledgeCorrections";
import { GOAL_DIM_KEYS } from "./goalAlignment";

export const GOAL_STATUSES = ["active", "paused", "done", "dropped"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export const LINK_KINDS = ["view", "principle", "insight", "idea"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export const MAX_ACTIVE_GOALS = 3;

export const TITLE_MAX = 80;
export const DETAIL_MAX = 300;
export const CHECKPOINT_MAX = 80;

export const GOAL_CODE = /^G-[0-9]{2,3}$/;
const PROPOSAL_ID = /^[a-z0-9]{6,16}$/;
const DUE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const LINK_REF: Record<LinkKind, RegExp> = {
  view: /^V[0-9]{1,3}$/,
  principle: /^P[0-9]{1,4}$/,
  insight: /^INS-\d{4}-\d{2}-\d{2}-[0-9a-f]{8}$/,
  idea: /^IDEA-[0-9]{4,}$/,
};

const isObj = (b: unknown): b is Record<string, unknown> => !!b && typeof b === "object" && !Array.isArray(b);
const noExtra = (b: Record<string, unknown>, allowed: readonly string[]): string | null => {
  const extra = Object.keys(b).find((k) => !allowed.includes(k));
  return extra === undefined ? null : `不接受的欄位：${extra}`;
};
/** 以字（Unicode code point）計長度，中文與 emoji 都算 1。 */
const len = (s: string): number => [...s].length;

function parseTitle(v: unknown): string | { error: string } {
  if (typeof v !== "string") return { error: "title 必須是字串" };
  const t = v.trim();
  if (len(t) < 1 || len(t) > TITLE_MAX) return { error: `title 必須 1～${TITLE_MAX} 字` };
  return t;
}
function parseDetail(v: unknown): string | { error: string } {
  if (typeof v !== "string") return { error: "detail 必須是字串" };
  const t = v.trim();
  if (len(t) > DETAIL_MAX) return { error: `detail 最多 ${DETAIL_MAX} 字` };
  return t;
}
function parseDims(v: unknown): string[] | { error: string } {
  if (!Array.isArray(v)) return { error: "dims 必須是陣列" };
  const out: string[] = [];
  for (const d of v) {
    if (typeof d !== "string" || !(GOAL_DIM_KEYS as readonly string[]).includes(d)) return { error: `dims 只能是：${GOAL_DIM_KEYS.join("、")}` };
    if (!out.includes(d)) out.push(d);
  }
  return out;
}
/** 合法的 YYYY-MM-DD（含月日範圍與閏年檢查）。 */
export function isValidDate(s: string): boolean {
  if (!DUE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}
function parseDue(v: unknown): string | null | { error: string } {
  if (v === null) return null;
  if (typeof v !== "string" || !isValidDate(v)) return { error: "due 必須是 YYYY-MM-DD 或 null" };
  return v;
}
const isErr = (x: unknown): x is { error: string } => !!x && typeof x === "object" && !Array.isArray(x) && "error" in (x as object);

export interface CreateGoalBody { title: string; detail: string; dims: string[] }
export function parseCreateGoalBody(body: unknown): CreateGoalBody | string {
  if (!isObj(body)) return "body 必須是物件";
  const extra = noExtra(body, ["title", "detail", "dims"]);
  if (extra) return extra;
  if (body["title"] === undefined) return "title 必填";
  const title = parseTitle(body["title"]);
  if (isErr(title)) return title.error;
  let detail = "";
  if (body["detail"] !== undefined) {
    const d = parseDetail(body["detail"]);
    if (isErr(d)) return d.error;
    detail = d;
  }
  let dims: string[] = [];
  if (body["dims"] !== undefined) {
    const d = parseDims(body["dims"]);
    if (isErr(d)) return d.error;
    dims = d;
  }
  return { title, detail, dims };
}

export interface PatchGoalBody { title?: string; detail?: string; status?: GoalStatus; dims?: string[] }
export function parsePatchGoalBody(body: unknown): PatchGoalBody | string {
  if (!isObj(body)) return "body 必須是物件";
  const extra = noExtra(body, ["title", "detail", "status", "dims"]);
  if (extra) return extra;
  const out: PatchGoalBody = {};
  if (body["title"] !== undefined) {
    const t = parseTitle(body["title"]);
    if (isErr(t)) return t.error;
    out.title = t;
  }
  if (body["detail"] !== undefined) {
    const d = parseDetail(body["detail"]);
    if (isErr(d)) return d.error;
    out.detail = d;
  }
  if (body["status"] !== undefined) {
    if (typeof body["status"] !== "string" || !(GOAL_STATUSES as readonly string[]).includes(body["status"])) return `status 只能是：${GOAL_STATUSES.join("、")}`;
    out.status = body["status"] as GoalStatus;
  }
  if (body["dims"] !== undefined) {
    const d = parseDims(body["dims"]);
    if (isErr(d)) return d.error;
    out.dims = d;
  }
  if (Object.keys(out).length === 0) return "沒有要修改的欄位";
  return out;
}

export interface CreateCheckpointBody { text: string; due: string | null }
export function parseCreateCheckpointBody(body: unknown): CreateCheckpointBody | string {
  if (!isObj(body)) return "body 必須是物件";
  const extra = noExtra(body, ["text", "due"]);
  if (extra) return extra;
  const text = parseCheckpointText(body["text"]);
  if (isErr(text)) return text.error;
  let due: string | null = null;
  if (body["due"] !== undefined) {
    const d = parseDue(body["due"]);
    if (isErr(d)) return d.error;
    due = d;
  }
  return { text, due };
}
function parseCheckpointText(v: unknown): string | { error: string } {
  if (typeof v !== "string") return { error: "text 必須是字串" };
  const t = v.trim();
  if (len(t) < 1 || len(t) > CHECKPOINT_MAX) return { error: `text 必須 1～${CHECKPOINT_MAX} 字` };
  return t;
}

export interface PatchCheckpointBody { text?: string; due?: string | null; done?: boolean }
export function parsePatchCheckpointBody(body: unknown): PatchCheckpointBody | string {
  if (!isObj(body)) return "body 必須是物件";
  const extra = noExtra(body, ["text", "due", "done"]);
  if (extra) return extra;
  const out: PatchCheckpointBody = {};
  if (body["text"] !== undefined) {
    const t = parseCheckpointText(body["text"]);
    if (isErr(t)) return t.error;
    out.text = t;
  }
  if (body["due"] !== undefined) {
    const d = parseDue(body["due"]);
    if (isErr(d)) return d.error;
    out.due = d;
  }
  if (body["done"] !== undefined) {
    if (typeof body["done"] !== "boolean") return "done 必須是布林";
    out.done = body["done"];
  }
  if (Object.keys(out).length === 0) return "沒有要修改的欄位";
  return out;
}

export interface LinkBody { kind: LinkKind; ref: string }
export function parseLinkBody(body: unknown): LinkBody | string {
  if (!isObj(body)) return "body 必須是物件";
  const extra = noExtra(body, ["kind", "ref"]);
  if (extra) return extra;
  const { kind, ref } = body;
  if (typeof kind !== "string" || !(LINK_KINDS as readonly string[]).includes(kind)) return `kind 只能是：${LINK_KINDS.join("、")}`;
  if (typeof ref !== "string" || !LINK_REF[kind as LinkKind].test(ref)) return `ref 格式不符 ${kind}`;
  return { kind: kind as LinkKind, ref };
}

export interface VerdictBody { proposalId: string; goalCode: string; verdict: "yes" | "no" }
export function parseGoalVerdictBody(body: unknown): VerdictBody | string {
  if (!isObj(body)) return "body 必須是物件";
  const extra = noExtra(body, ["proposalId", "goalCode", "verdict"]);
  if (extra) return extra;
  const { proposalId, goalCode, verdict } = body;
  if (typeof proposalId !== "string" || !PROPOSAL_ID.test(proposalId)) return "proposalId 必須是 6～16 個小寫英數";
  if (typeof goalCode !== "string" || !GOAL_CODE.test(goalCode)) return "goalCode 必須是 G- 加 2～3 位數字";
  if (verdict !== "yes" && verdict !== "no") return "verdict 只能是 yes 或 no";
  return { proposalId, goalCode, verdict };
}

/** 依現有 code 產生下一個（G-01 起；取最大號 +1）。超過 G-999 回 null。 */
export function nextGoalCode(existing: readonly string[]): string | null {
  let max = 0;
  for (const c of existing) {
    const m = /^G-([0-9]{2,3})$/.exec(c);
    if (m) max = Math.max(max, Number(m[1]));
  }
  const n = max + 1;
  if (n > 999) return null;
  return `G-${String(n).padStart(2, "0")}`;
}

/** 新增或改回 active 前檢查：目前活躍數已達上限就不能再加。 */
export function wouldExceedActiveLimit(currentActiveCount: number): boolean {
  return currentActiveCount >= MAX_ACTIVE_GOALS;
}

// ── 出處的「不對」（goal-ai feed 的 evidence 沒有 id，用內容算一個） ──────────────
const fnv = (s: string, seed: number): string => {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
};
/** 目標代號＋日期＋內容 → 固定的 id（前端 goalsModel.ts 有同一份，兩邊的測試用同一組答案釘住） */
export function evidenceId(goalCode: string, e: { date: string; text: string }): string {
  const s = `${goalCode}|${e.date.trim()}|${e.text.trim()}`;
  return `ev${fnv(s, 0x811c9dc5)}${fnv(s, 0x9e3779b9).slice(0, 6)}`;
}
/** goal-ai feed 裡某目標底下有沒有這則出處 */
export function hasEvidence(payload: unknown, goalCode: string, id: string): boolean {
  if (!isObj(payload) || !Array.isArray(payload["goals"])) return false;
  return payload["goals"].some((g) => isObj(g) && g["code"] === goalCode && Array.isArray(g["evidence"])
    && g["evidence"].some((e) => isObj(e) && typeof e["date"] === "string" && typeof e["text"] === "string" && evidenceId(goalCode, { date: e["date"], text: e["text"] }) === id));
}

// ── AI 提案（goal-ai feed） ─────────────────────────────────────────────
export type GoalProposal =
  | { id: string; type: "root"; kind: LinkKind; ref: string; why: string }
  | { id: string; type: "retitle"; text: string; why: string };

/** 從 goal-ai feed 的 payload 找某目標的某個提案；找不到回 null（payload 形狀不對也回 null）。 */
export function findProposal(payload: unknown, goalCode: string, proposalId: string): GoalProposal | null {
  if (!isObj(payload) || !Array.isArray(payload["goals"])) return null;
  for (const g of payload["goals"]) {
    if (!isObj(g) || g["code"] !== goalCode || !Array.isArray(g["proposals"])) continue;
    for (const p of g["proposals"]) {
      if (!isObj(p) || p["id"] !== proposalId) continue;
      if (p["type"] === "root" && typeof p["kind"] === "string" && typeof p["ref"] === "string" && (LINK_KINDS as readonly string[]).includes(p["kind"]) && LINK_REF[p["kind"] as LinkKind].test(p["ref"])) {
        return { id: proposalId, type: "root", kind: p["kind"] as LinkKind, ref: p["ref"], why: typeof p["why"] === "string" ? p["why"] : "" };
      }
      if (p["type"] === "retitle" && typeof p["text"] === "string" && len(p["text"].trim()) >= 1 && len(p["text"].trim()) <= TITLE_MAX) {
        return { id: proposalId, type: "retitle", text: p["text"].trim(), why: typeof p["why"] === "string" ? p["why"] : "" };
      }
      return null; // 找到 id 但內容不合規＝當作不存在
    }
  }
  return null;
}

export type ProposalApplyPlan =
  | { op: "addLink"; kind: LinkKind; ref: string; source: "ai" }
  | { op: "retitle"; title: string; source: "ai" };

/** 使用者 ✓ 時要執行的動作（由路由在同一個交易裡做）。 */
export function planProposalApply(p: GoalProposal): ProposalApplyPlan {
  return p.type === "root" ? { op: "addLink", kind: p.kind, ref: p.ref, source: "ai" } : { op: "retitle", title: p.text, source: "ai" };
}

/** 面向分數：v4Dims 有值優先，否則用 *_Raw（0～100 clamp）。 */
export function dimScoresOfHistoryRow(row: {
  lifeFreedomRaw: number | null; fitnessHabitRaw: number | null; calmRaw: number | null; mindRaw: number | null; socialRaw: number | null; travelRaw: number | null;
  v4Dims?: Record<string, number | null> | null;
}): Record<(typeof GOAL_DIM_KEYS)[number], number | null> {
  const raws = { lifeFreedom: row.lifeFreedomRaw, fitness: row.fitnessHabitRaw, calm: row.calmRaw, mind: row.mindRaw, social: row.socialRaw, travel: row.travelRaw };
  const out = {} as Record<(typeof GOAL_DIM_KEYS)[number], number | null>;
  for (const k of GOAL_DIM_KEYS) {
    const v4 = row.v4Dims?.[k];
    const v = typeof v4 === "number" && Number.isFinite(v4) ? v4 : raws[k];
    out[k] = typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null;
  }
  return out;
}
