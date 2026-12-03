/**
 * Writing momentum: word counting, daily progress, streaks and finish-date projection.
 * Pure functions only — persistence lives in server/momentum.ts.
 *
 * Model: one snapshot per project per local calendar day holds the manuscript's total
 * word count at the last save that day. Words written on a day = that day's total minus
 * the most recent earlier total. Deletions therefore count against a day (net words),
 * which is the honest number for "how much longer did the book get".
 */

export type DayKey = string; // YYYY-MM-DD in the writer's timezone
export type Snapshot = { day: DayKey; totalWords: number };
export type MomentumGoal = {
  targetWords: number | null;
  dailyWords: number | null;
  deadline: DayKey | null;
  restDays: number[]; // 0 = Sunday … 6 = Saturday
};
export type DayProgress = { day: DayKey; words: number; rest: boolean; metGoal: boolean; tracked: boolean };

// CJK, Hiragana, Katakana and Hangul are written without spaces; count each character as a word.
const DENSE_SCRIPT = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/gu;

export function countWords(text: string): number {
  if (!text) return 0;
  const dense = text.match(DENSE_SCRIPT)?.length ?? 0;
  const spaced = text.replace(DENSE_SCRIPT, " ").split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length;
  return dense + spaced;
}

export function isValidTimeZone(timeZone: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone }); return true; } catch { return false; }
}

export function dayKey(date: Date, timeZone: string): DayKey {
  const zone = isValidTimeZone(timeZone) ? timeZone : "UTC";
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

const toUtc = (key: DayKey) => { const [y, m, d] = key.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const DAY_MS = 86_400_000;
export const addDays = (key: DayKey, days: number): DayKey => new Date(toUtc(key) + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: DayKey, to: DayKey) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
export const weekday = (key: DayKey) => new Date(toUtc(key)).getUTCDay();

/** Net words per day for the `days` days ending on `today` (oldest first). */
export function dailyProgress(snapshots: Snapshot[], today: DayKey, days: number, goal: MomentumGoal): DayProgress[] {
  const sorted = [...snapshots].sort((a, b) => a.day.localeCompare(b.day));
  const byDay = new Map(sorted.map(s => [s.day, s.totalWords]));
  const start = addDays(today, -(days - 1));
  const firstDay = sorted[0]?.day; // the baseline day; progress is only known after it
  // Baseline: last known total strictly before the window. The very first snapshot is a baseline, not output.
  let previous: number | null = null;
  for (const s of sorted) { if (s.day < start) previous = s.totalWords; else break; }
  const result: DayProgress[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(start, i);
    const total = byDay.get(day);
    let words = 0;
    if (total !== undefined) { words = previous === null ? 0 : total - previous; previous = total; }
    const rest = goal.restDays.includes(weekday(day));
    const threshold = goal.dailyWords && goal.dailyWords > 0 ? goal.dailyWords : 1;
    result.push({ day, words, rest, metGoal: words >= threshold, tracked: firstDay !== undefined && day > firstDay });
  }
  return result;
}

/**
 * Consecutive goal-meeting days ending today (or yesterday, if today is still open).
 * Rest days neither break nor extend a streak — unless the writer wrote anyway, which counts.
 */
export function currentStreak(progress: DayProgress[]): number {
  let streak = 0;
  for (let i = progress.length - 1; i >= 0; i--) {
    const day = progress[i];
    const isToday = i === progress.length - 1;
    if (day.metGoal) { streak++; continue; }
    if (day.rest || isToday) continue;
    break;
  }
  return streak;
}

export function longestStreak(progress: DayProgress[]): number {
  let best = 0, run = 0;
  for (const day of progress) {
    if (day.metGoal) { run++; best = Math.max(best, run); }
    else if (!day.rest) run = 0;
  }
  return best;
}

export function writingDaysBetween(from: DayKey, to: DayKey, restDays: number[]): number {
  let count = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (!restDays.includes(weekday(d))) count++;
  return count;
}

export type Projection =
  | { kind: "no-target" }
  | { kind: "complete" }
  | { kind: "no-pace"; remaining: number; requiredDaily: number | null }
  | { kind: "projected"; remaining: number; finish: DayKey; pacePerWritingDay: number; requiredDaily: number | null; slackDays: number | null };

/**
 * Projects a finish date from recent pace (net words per writing day across the last
 * `paceWindow` days, today included only if it already has words) and compares it to the deadline.
 */
export function project(totalWords: number, progress: DayProgress[], goal: MomentumGoal, today: DayKey, paceWindow = 14): Projection {
  if (!goal.targetWords || goal.targetWords <= 0) return { kind: "no-target" };
  const remaining = goal.targetWords - totalWords;
  if (remaining <= 0) return { kind: "complete" };
  // Only days after tracking began count, so a new project is not diluted by weeks it never existed.
  const window = progress.slice(-paceWindow).filter((d, i, all) => d.tracked && !(i === all.length - 1 && d.words <= 0));
  const writingDays = window.filter(d => !d.rest).length;
  const net = window.reduce((sum, d) => sum + d.words, 0);
  const pace = writingDays > 0 ? net / writingDays : 0;
  let requiredDaily: number | null = null;
  if (goal.deadline && goal.deadline >= today) {
    const left = writingDaysBetween(today, goal.deadline, goal.restDays);
    requiredDaily = left > 0 ? Math.ceil(remaining / left) : remaining;
  }
  if (pace <= 0) return { kind: "no-pace", remaining, requiredDaily };
  let needed = Math.ceil(remaining / pace), finish = today;
  // Walk forward over writing days only; guard against all-rest configurations.
  for (let guard = 0; needed > 0 && guard < 3660; guard++) { finish = addDays(finish, 1); if (!goal.restDays.includes(weekday(finish))) needed--; }
  const slackDays = goal.deadline ? daysBetween(finish, goal.deadline) : null;
  return { kind: "projected", remaining, finish, pacePerWritingDay: Math.round(pace), requiredDaily, slackDays };
}

export function summarize(snapshots: Snapshot[], totalWords: number, goal: MomentumGoal, today: DayKey) {
  const year = dailyProgress(snapshots, today, 7 * 18, goal); // ~4 months for streaks + heatmap
  const month = year.slice(-30), week = year.slice(-7);
  const todayProgress = year[year.length - 1];
  const best = month.reduce((top, d) => (d.words > top.words ? d : top), month[0]);
  return {
    today: todayProgress,
    week: week.reduce((s, d) => s + d.words, 0),
    month: month.reduce((s, d) => s + d.words, 0),
    bestDay: best && best.words > 0 ? best : null,
    currentStreak: currentStreak(year),
    longestStreak: longestStreak(year),
    days: month,
    heatmap: year,
    projection: project(totalWords, year, goal, today),
    percent: goal.targetWords ? Math.min(100, Math.round((totalWords / goal.targetWords) * 100)) : null,
  };
}
export type MomentumSummary = ReturnType<typeof summarize>;
