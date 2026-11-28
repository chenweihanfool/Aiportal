import { describe, expect, it } from "vitest";
import { computeHappinessComponents } from "./happinessIndex";
import { todayDeltaOf } from "./summarySources";

const result = computeHappinessComponents({ lifeFreedomScore: 60, fitnessHabitScore: 60, busynessScore: 40, mindScore: 60, travelScore: 68, socialScore: null });
const prior = { date: "2026-11-30", displayedScore: 70, configVersion: "v", lifeFreedomRaw: 60, fitnessHabitRaw: null, calmRaw: 60, mindRaw: 62, travelRaw: 60, socialRaw: 50 };

describe("todayDeltaOf", () => {
  it("同一套公式：總分差＋各面向差，任一邊缺的面向不列", () => {
    expect(todayDeltaOf(73, result, prior, "v")).toEqual({
      since: "2026-11-30", previous: 70, delta: 3, components: { lifeFreedom: 0, calm: 0, mind: -2, travel: 8 },
    });
  });
  it("前一筆是舊公式、或沒有前一筆＝null，不拿兩把尺相減", () => {
    expect(todayDeltaOf(73, result, prior, "other")).toBeNull();
    expect(todayDeltaOf(73, result, null, "v")).toBeNull();
  });
});
