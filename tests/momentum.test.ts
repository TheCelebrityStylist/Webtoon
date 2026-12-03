import { describe, expect, it } from "vitest";
import { addDays, countWords, currentStreak, dailyProgress, dayKey, longestStreak, project, summarize, type MomentumGoal, type Snapshot } from "@/domain/momentum";
import { headline, projectionLine } from "@/components/momentum/MomentumDashboard";

const goal = (overrides: Partial<MomentumGoal> = {}): MomentumGoal => ({ targetWords: null, dailyWords: null, deadline: null, restDays: [], ...overrides });
// 2026-12-04 is a Friday.
const TODAY = "2026-12-04";
const series = (start: string, totals: number[]): Snapshot[] => totals.map((totalWords, i) => ({ day: addDays(start, i), totalWords }));

describe("countWords", () => {
  it("counts spaced scripts and ignores punctuation-only tokens", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  She opened the door — slowly.  ")).toBe(5);
    expect(countWords("Ze liep naar huis; het regende.")).toBe(6);
  });
  it("counts each CJK character as a word, alongside Latin words", () => {
    expect(countWords("東京へ行く")).toBe(5);
    expect(countWords("Lena said 你好 twice")).toBe(5);
  });
});

describe("dayKey", () => {
  it("uses the writer's timezone, not UTC", () => {
    const lateNight = new Date("2026-12-04T23:30:00Z");
    expect(dayKey(lateNight, "UTC")).toBe("2026-12-04");
    expect(dayKey(lateNight, "Europe/Amsterdam")).toBe("2026-12-05");
    expect(dayKey(lateNight, "Not/AZone")).toBe("2026-12-04");
  });
});

describe("dailyProgress", () => {
  it("treats the first snapshot as a baseline and credits later deltas to their day", () => {
    const days = dailyProgress(series("2026-12-01", [1000, 1500, 1500, 1800]), TODAY, 4, goal());
    expect(days.map(d => d.words)).toEqual([0, 500, 0, 300]);
  });
  it("uses the last snapshot before the window as the baseline and records cuts as negative", () => {
    const snaps = [{ day: "2026-11-01", totalWords: 900 }, { day: "2026-12-03", totalWords: 700 }, { day: TODAY, totalWords: 1000 }];
    expect(dailyProgress(snaps, TODAY, 2, goal()).map(d => d.words)).toEqual([-200, 300]);
  });
  it("marks days without a save as zero", () => {
    const days = dailyProgress([{ day: "2026-11-30", totalWords: 100 }, { day: TODAY, totalWords: 400 }], TODAY, 5, goal());
    expect(days.map(d => d.words)).toEqual([0, 0, 0, 0, 300]);
  });
});

describe("streaks", () => {
  it("does not break the streak for an unfinished today", () => {
    const days = dailyProgress(series("2026-11-30", [0, 100, 200, 300, 300]), TODAY, 4, goal());
    expect(currentStreak(days)).toBe(3);
  });
  it("skips rest days without breaking the run, and respects the daily goal threshold", () => {
    // Sat 28 Nov + Sun 29 Nov are rest days with no writing.
    const totals = [0, 500, 500, 500, 1000, 1500, 2000, 2100, 2600];
    const days = dailyProgress(series("2026-11-26", totals), TODAY, 8, goal({ dailyWords: 500, restDays: [0, 6] }));
    // Fri ✓, Sat rest, Sun rest, Mon ✓, Tue ✓, Wed ✓, Thu ✗ (100 < goal), Fri (today) ✓.
    expect(days.map(d => d.words)).toEqual([500, 0, 0, 500, 500, 500, 100, 500]);
    expect(currentStreak(days)).toBe(1);
    expect(longestStreak(days)).toBe(4);
  });
});

describe("project", () => {
  const days = dailyProgress(series("2026-11-20", Array.from({ length: 15 }, (_, i) => 10_000 + i * 1000)), TODAY, 14, goal());
  it("returns no projection without a target and completion when reached", () => {
    expect(project(20_000, days, goal(), TODAY).kind).toBe("no-target");
    expect(project(20_000, days, goal({ targetWords: 15_000 }), TODAY).kind).toBe("complete");
  });
  it("projects a finish date from recent pace and compares it to the deadline", () => {
    const result = project(24_000, days, goal({ targetWords: 30_000, deadline: "2026-12-31" }), TODAY);
    expect(result).toMatchObject({ kind: "projected", remaining: 6000, pacePerWritingDay: 1000, finish: "2026-12-10" });
    if (result.kind === "projected") expect(result.slackDays).toBe(21);
  });
  it("reports the daily words needed when behind", () => {
    const result = project(24_000, days, goal({ targetWords: 60_000, deadline: "2026-12-13" }), TODAY);
    expect(result.kind).toBe("projected");
    if (result.kind === "projected") { expect(result.slackDays).toBeLessThan(0); expect(result.requiredDaily).toBe(3600); }
  });
  it("skips rest days when walking to the finish date", () => {
    const result = project(24_000, days, goal({ targetWords: 26_000, restDays: [0, 6] }), TODAY);
    // Pace counts writing days only; Sat/Sun after Friday are skipped → Mon 7, Tue 8.
    if (result.kind !== "projected") throw new Error("expected projection");
    expect(result.finish).toBe("2026-12-08");
  });
  it("asks for more writing before projecting when there is no pace", () => {
    const flat = dailyProgress(series("2026-12-01", [500, 500, 500, 500]), TODAY, 14, goal());
    expect(project(500, flat, goal({ targetWords: 1000 }), TODAY)).toMatchObject({ kind: "no-pace", remaining: 500 });
  });
});

describe("summary copy", () => {
  it("writes plain, specific sentences", () => {
    const summary = summarize(series("2026-12-02", [1000, 1200, 1450]), 1450, goal({ targetWords: 2000 }), TODAY);
    expect(summary.today.words).toBe(250);
    expect(summary.week).toBe(450);
    const view = { summary, goal: goal(), total: 1450, timezone: "UTC", today: TODAY, chapters: [] };
    expect(headline(view)).toBe("250 words today.");
    expect(projectionLine({ kind: "no-pace", remaining: 1, requiredDaily: null }, null)).toBe("1 word to go. Write for a few days and Morrow will project a finish date.");
    expect(projectionLine(summary.projection, null)).toMatch(/^At your recent pace of about 225 words a writing day, you finish on/);
  });
});
