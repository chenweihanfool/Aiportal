import { describe, expect, it } from "vitest";
import {
  dimScoresOfHistoryRow, evidenceId, findProposal, hasEvidence, nextGoalCode, parseCreateCheckpointBody, parseCreateGoalBody, parseGoalVerdictBody, parseLinkBody,
  parsePatchCheckpointBody, parsePatchGoalBody, planProposalApply, wouldExceedActiveLimit,
} from "./goals";

describe("parseCreateGoalBody", () => {
  it("accepts minimal and full bodies, trims, dedupes dims", () => {
    expect(parseCreateGoalBody({ title: " 活得更自由 " })).toEqual({ title: "活得更自由", detail: "", dims: [] });
    expect(parseCreateGoalBody({ title: "x", detail: "d", dims: ["fitness", "fitness", "calm"] })).toEqual({ title: "x", detail: "d", dims: ["fitness", "calm"] });
  });
  it("rejects bad input", () => {
    for (const b of [null, [], "x", {}, { title: "" }, { title: "   " }, { title: "字".repeat(81) }, { title: "a", detail: "字".repeat(301) }, { title: "a", dims: ["nope"] }, { title: "a", dims: "fitness" }, { title: "a", extra: 1 }, { title: 5 }]) {
      expect(typeof parseCreateGoalBody(b)).toBe("string");
    }
    expect(typeof parseCreateGoalBody({ title: "字".repeat(80) })).toBe("object");
  });
});

describe("parsePatchGoalBody", () => {
  it("accepts partial updates and requires at least one field", () => {
    expect(parsePatchGoalBody({ status: "paused" })).toEqual({ status: "paused" });
    expect(parsePatchGoalBody({ title: "新", dims: [] })).toEqual({ title: "新", dims: [] });
    expect(typeof parsePatchGoalBody({})).toBe("string");
    expect(typeof parsePatchGoalBody({ status: "gone" })).toBe("string");
    expect(typeof parsePatchGoalBody({ code: "G-02" })).toBe("string");
  });
});

describe("checkpoint bodies", () => {
  it("create: text 1～80, due date valid", () => {
    expect(parseCreateCheckpointBody({ text: "跑 5K", due: "2026-12-31" })).toEqual({ text: "跑 5K", due: "2026-12-31" });
    expect(parseCreateCheckpointBody({ text: "a" })).toEqual({ text: "a", due: null });
    expect(typeof parseCreateCheckpointBody({ text: "" })).toBe("string");
    expect(typeof parseCreateCheckpointBody({ text: "a", due: "2026-02-30" })).toBe("string");
    expect(typeof parseCreateCheckpointBody({ text: "a", due: "12/31" })).toBe("string");
  });
  it("patch: done must be boolean; due null allowed", () => {
    expect(parsePatchCheckpointBody({ done: true })).toEqual({ done: true });
    expect(parsePatchCheckpointBody({ due: null })).toEqual({ due: null });
    expect(typeof parsePatchCheckpointBody({ done: "yes" })).toBe("string");
    expect(typeof parsePatchCheckpointBody({})).toBe("string");
  });
});

describe("parseLinkBody", () => {
  it("validates ref format per kind", () => {
    expect(parseLinkBody({ kind: "view", ref: "V2" })).toEqual({ kind: "view", ref: "V2" });
    expect(parseLinkBody({ kind: "principle", ref: "P12" })).toEqual({ kind: "principle", ref: "P12" });
    expect(parseLinkBody({ kind: "insight", ref: "INS-2026-12-01-0123abcd" })).toEqual({ kind: "insight", ref: "INS-2026-12-01-0123abcd" });
    expect(parseLinkBody({ kind: "idea", ref: "IDEA-0007" })).toEqual({ kind: "idea", ref: "IDEA-0007" });
    expect(typeof parseLinkBody({ kind: "view", ref: "P1" })).toBe("string");
    expect(typeof parseLinkBody({ kind: "idea", ref: "IDEA-7" })).toBe("string");
    expect(typeof parseLinkBody({ kind: "x", ref: "V1" })).toBe("string");
  });
});

describe("parseGoalVerdictBody", () => {
  it("accepts a valid body, rejects the rest", () => {
    expect(parseGoalVerdictBody({ proposalId: "a1b2c3d4", goalCode: "G-01", verdict: "yes" })).toEqual({ proposalId: "a1b2c3d4", goalCode: "G-01", verdict: "yes" });
    expect(typeof parseGoalVerdictBody({ proposalId: "A1", goalCode: "G-01", verdict: "yes" })).toBe("string");
    expect(typeof parseGoalVerdictBody({ proposalId: "a1b2c3d4", goalCode: "G-1", verdict: "yes" })).toBe("string");
    expect(typeof parseGoalVerdictBody({ proposalId: "a1b2c3d4", goalCode: "G-01", verdict: "maybe" })).toBe("string");
  });
});

describe("nextGoalCode / active limit", () => {
  it("starts at G-01 and uses max+1", () => {
    expect(nextGoalCode([])).toBe("G-01");
    expect(nextGoalCode(["G-01", "G-02"])).toBe("G-03");
    expect(nextGoalCode(["G-01", "G-09"])).toBe("G-10");
    expect(nextGoalCode(["G-99"])).toBe("G-100");
    expect(nextGoalCode(["G-999"])).toBeNull();
  });
  it("max 3 active", () => {
    expect(wouldExceedActiveLimit(2)).toBe(false);
    expect(wouldExceedActiveLimit(3)).toBe(true);
  });
});

describe("findProposal / planProposalApply", () => {
  const payload = {
    generatedAt: "2026-12-14T00:00:00Z",
    goals: [
      { code: "G-01", proposals: [{ id: "a1b2c3d4", type: "root", kind: "view", ref: "V2", why: "w" }, { id: "e5f6g7h8", type: "retitle", text: " 新方向句 ", why: "w" }, { id: "bad00001", type: "root", kind: "view", ref: "X" }], evidence: [] },
      { code: "G-02", proposals: [{ id: "zzzzzz01", type: "root", kind: "idea", ref: "IDEA-0001", why: "" }], evidence: [] },
    ],
  };
  it("finds proposals by goal + id", () => {
    const root = findProposal(payload, "G-01", "a1b2c3d4")!;
    expect(planProposalApply(root)).toEqual({ op: "addLink", kind: "view", ref: "V2", source: "ai" });
    const re = findProposal(payload, "G-01", "e5f6g7h8")!;
    expect(planProposalApply(re)).toEqual({ op: "retitle", title: "新方向句", source: "ai" });
  });
  it("returns null for wrong goal, unknown id, malformed content, bad payload", () => {
    expect(findProposal(payload, "G-02", "a1b2c3d4")).toBeNull();
    expect(findProposal(payload, "G-01", "nope0000")).toBeNull();
    expect(findProposal(payload, "G-01", "bad00001")).toBeNull();
    expect(findProposal(null, "G-01", "a1b2c3d4")).toBeNull();
    expect(findProposal({ goals: "x" }, "G-01", "a1b2c3d4")).toBeNull();
  });
});

describe("dimScoresOfHistoryRow", () => {
  it("prefers v4Dims, falls back to raws, clamps, null stays null", () => {
    const s = dimScoresOfHistoryRow({ lifeFreedomRaw: 50, fitnessHabitRaw: 120, calmRaw: null, mindRaw: 40, socialRaw: 30, travelRaw: 20, v4Dims: { mind: 77, social: null } });
    expect(s).toEqual({ lifeFreedom: 50, fitness: 100, calm: null, mind: 77, social: 30, travel: 20 });
  });
});

describe("goal-ai feed schema", () => {
  const ok = {
    generatedAt: "2026-12-14T01:00:00Z",
    goals: [{
      code: "G-01",
      proposals: [
        { id: "a1b2c3d4", type: "root", kind: "view", ref: "V2", why: "w" },
        { id: "e5f6g7h8", type: "retitle", text: "新方向句", why: "w" },
      ],
      evidence: [{ date: "2026-12-10", stance: "aligned", dim: null, text: "跑步", source: "diary" }],
    }],
  };
  it("accepts a valid payload and empty goals; rejects mismatched kind/ref and extra keys", async () => {
    const { validateFeedRequest } = await import("./feedValidate");
    expect(validateFeedRequest("goal-ai", { schemaVersion: 1, generatedAt: "2026-12-14", payload: ok }).ok).toBe(true);
    expect(validateFeedRequest("goal-ai", { schemaVersion: 1, generatedAt: "2026-12-14", payload: { generatedAt: ok.generatedAt, goals: [] } }).ok).toBe(true);
    const bad = (p: unknown) => validateFeedRequest("goal-ai", { schemaVersion: 1, generatedAt: "2026-12-14", payload: p }).ok;
    expect(bad({ ...ok, goals: [{ ...ok.goals[0], proposals: [{ id: "a1b2c3d4", type: "root", kind: "view", ref: "P1", why: "" }] }] })).toBe(false);
    expect(bad({ ...ok, goals: [{ ...ok.goals[0], proposals: [{ id: "a1b2c3d4", type: "retitle", text: "x", why: "", extra: 1 }] }] })).toBe(false);
    expect(bad({ ...ok, goals: [{ ...ok.goals[0], evidence: [{ date: "2026-12-10", stance: "maybe", dim: null, text: "x", source: "diary" }] }] })).toBe(false);
    // 6.0.0 選填欄位：知識庫的一句結論、出處的 id
    const more = (o: object, e: object = {}) => bad({ ...ok, goals: [{ ...ok.goals[0], evidence: [{ ...ok.goals[0]!.evidence[0], ...e }], ...o }] });
    expect(more({ conclusion: { text: "有在走", date: "2026-12-14" } }, { ref: "INS-2026-12-10-a1b2c3d4" })).toBe(true);
    expect(more({ conclusion: { text: "" , date: "2026-12-14" } })).toBe(false);
    expect(more({ conclusion: { text: "x" } })).toBe(false);
    expect(more({}, { ref: "" })).toBe(false);
  });
});

describe("evidence ids (使用者說「不對」的出處)", () => {
  const e = { date: "2026-12-20", text: "週末把報告做完" };
  it("matches the frontend copy and the verdict id format", () => {
    expect(evidenceId("G-01", e)).toBe("evce8c32226c40b9");
    expect(evidenceId("G-02", e)).toBe("evaf3fa5154ad7e8");
    // 前端讀 feed 時會去頭尾空白，編號不能因此不同
    expect(evidenceId("G-01", { date: e.date, text: ` ${e.text}\n` })).toBe("evce8c32226c40b9");
    expect(typeof parseGoalVerdictBody({ proposalId: evidenceId("G-01", e), goalCode: "G-01", verdict: "no" })).toBe("object");
  });
  it("hasEvidence only finds evidence of that goal and tolerates bad payloads", () => {
    const p = { goals: [null, { code: "G-01", evidence: [null, { ...e, stance: "aligned" }] }, { code: "G-02", evidence: "x" }] };
    expect(hasEvidence(p, "G-01", evidenceId("G-01", e))).toBe(true);
    expect(hasEvidence(p, "G-02", evidenceId("G-02", e))).toBe(false);
    for (const bad of [null, [], {}, { goals: 1 }]) expect(hasEvidence(bad, "G-01", evidenceId("G-01", e))).toBe(false);
  });
});
