import { describe, expect, it } from "vitest";
import { bandOfAngle, computeAlignment, dayDiff, ideaAdvanced, type AlignmentInput } from "./goalAlignment";

const TODAY = "2026-12-14";
const day = (n: number) => {
  const d = new Date(Date.UTC(2026, 11, 14) - n * 86_400_000);
  return d.toISOString().slice(0, 10);
};
/** 近 7 天分數 recent、前 14 天分數 before */
const hist = (recent: number, before: number, dim = "fitness") =>
  Array.from({ length: 21 }, (_, i) => ({ date: day(i), scores: { [dim]: i < 7 ? recent : before } }));
const base = (over: Partial<AlignmentInput> = {}): AlignmentInput => ({
  today: TODAY, dims: ["fitness"], history: [], ideas: [], evidence: [], ...over,
});

describe("dayDiff", () => {
  it("counts calendar days", () => {
    expect(dayDiff("2026-12-14", "2026-12-13")).toBe(1);
    expect(dayDiff("2026-12-01", "2026-11-30")).toBe(1);
    expect(dayDiff("2026-12-14", "2026-12-14")).toBe(0);
  });
});

describe("computeAlignment", () => {
  it("all aligned: every part +1 → angle 0, band aligned", () => {
    const r = computeAlignment(base({
      history: hist(80, 60),
      ideas: [{ advanced: true }],
      evidence: [{ date: day(1), stance: "aligned" }, { date: day(3), stance: "aligned" }],
    }));
    expect(r.parts).toEqual({ dims: 1, ideas: 1, checkpoints: null, evidence: 1 });
    expect(r.angle).toBe(0);
    expect(r.band).toBe("aligned");
  });

  it("all drifting: every part -1 → angle 45, band off", () => {
    const r = computeAlignment(base({
      history: hist(40, 60),
      ideas: [{ advanced: false }],
      evidence: [{ date: day(1), stance: "drift" }],
    }));
    expect(r.parts).toEqual({ dims: -1, ideas: -1, checkpoints: null, evidence: -1 });
    expect(r.angle).toBe(45);
    expect(r.band).toBe("off");
  });

  it("no data at all → unknown, angle 0", () => {
    const r = computeAlignment(base());
    expect(r).toMatchObject({ angle: 0, band: "unknown", parts: { dims: null, ideas: null, checkpoints: null, evidence: null } });
  });

  it("no linked ideas: weight 0.1 is redistributed (dims +1, evidence -1 → only 0.4/0.3 used)", () => {
    const r = computeAlignment(base({
      history: hist(80, 60),
      evidence: [{ date: day(1), stance: "drift" }],
    }));
    expect(r.parts.ideas).toBeNull();
    // score = (0.4*1 + 0.3*-1) / 0.7 = 1/7 ≈ 0.1429 → deviation = round((1-0.1429)/2*45) = 19
    expect(r.angle).toBe(19);
    expect(r.band).toBe("drift");
  });

  it("dims: level + trend, needs both windows; dims outside the goal are ignored", () => {
    const r = computeAlignment(base({ dims: ["fitness"], history: hist(65, 60) }));
    expect(r.parts.dims).toBe(0.75); // 水準 (65−60)/20＝0.25 ＋ 趨勢 5/10＝0.5
    const none = computeAlignment(base({ dims: ["calm"], history: hist(90, 10, "fitness") }));
    expect(none.parts.dims).toBeNull();
    expect(none.band).toBe("unknown");
  });

  it("evidence older than 14 days is ignored", () => {
    const r = computeAlignment(base({ evidence: [{ date: day(20), stance: "drift" }] }));
    expect(r.parts.evidence).toBeNull();
    expect(r.band).toBe("unknown");
  });

  it("angle is an integer within [-45,45]", () => {
    const r = computeAlignment(base({
      history: hist(63, 60),
      ideas: [{ advanced: true }, { advanced: false }, { advanced: false }], evidence: [{ date: day(2), stance: "aligned" }, { date: day(2), stance: "drift" }, { date: day(2), stance: "drift" }],
    }));
    expect(Number.isInteger(r.angle)).toBe(true);
    expect(r.angle).toBeLessThanOrEqual(45);
    expect(r.angle).toBeGreaterThanOrEqual(0);
  });

  it("holding a high score is aligned, and a 0.1 dip does not flip the needle", () => {
    const flat = computeAlignment(base({ history: hist(85, 85) }));
    const dip = computeAlignment(base({ history: hist(84.9, 85) }));
    expect(flat).toMatchObject({ angle: 0, band: "aligned" });
    expect(Math.abs(flat.angle - dip.angle)).toBeLessThanOrEqual(1);
    // 中間水準（60 分）上下 0.1 也不跳
    expect(Math.abs(computeAlignment(base({ history: hist(60, 60) })).angle - computeAlignment(base({ history: hist(59.9, 60) })).angle)).toBeLessThanOrEqual(1);
  });

  it("contrib adds up to the score and is null where data is missing", () => {
    const r = computeAlignment(base({ history: hist(80, 60), evidence: [{ date: day(1), stance: "drift" }] }));
    expect(r.contrib.ideas).toBeNull();
    expect(r.contrib.dims).toBeCloseTo(0.57, 2);
    expect(r.contrib.evidence).toBeCloseTo(-0.43, 2);
    expect(computeAlignment(base()).contrib).toEqual({ dims: null, ideas: null, checkpoints: null, evidence: null });
  });
});

describe("bandOfAngle", () => {
  it("thresholds 10 / 25", () => {
    expect(bandOfAngle(10)).toBe("aligned");
    expect(bandOfAngle(-11)).toBe("drift");
    expect(bandOfAngle(25)).toBe("drift");
    expect(bandOfAngle(26)).toBe("off");
  });
});

describe("ideaAdvanced", () => {
  it("recent history or lastMentioned within 14 days", () => {
    expect(ideaAdvanced({ lastMentioned: "2026-12-10T00:00:00+08:00", history: [] }, TODAY)).toBe(true);
    expect(ideaAdvanced({ lastMentioned: "2026-11-01", history: [{ at: "2026-12-12T10:00:00+08:00" }] }, TODAY)).toBe(true);
    expect(ideaAdvanced({ lastMentioned: "2026-11-01", history: [{ at: "2026-11-02" }] }, TODAY)).toBe(false);
  });
});
