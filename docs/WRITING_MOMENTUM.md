# Writing momentum

Per-project progress at `/studio/projects/[projectId]/progress` (rail: Progress).

## Model

- `WritingGoal` (one per project, all fields optional): manuscript target, daily goal, deadline, rest days (0 = Sunday), writer timezone (auto-detected from the browser on first save).
- `WordCountSnapshot`: manuscript total per project per local day. Words written on a day = that day's total minus the previous snapshot — **net** words, so cuts count against a day.
- Manuscript = live scenes in live chapters, status not `ARCHIVED`. Branch overrides never count.

## Write paths

- `PUT /scenes/[sceneId]` and version restore update `Scene.wordCount` and today's snapshot in the same transaction (`recordSceneWords`).
- Every other path (Google import/sync/conflict resolution, duplication, merges) is reconciled when the progress page loads (`reconcileProjectWords`), so totals are always correct; only the day attribution of those changes falls on the reconcile day.
- With no history, a baseline for yesterday is written first, so existing text is never credited as today's output but the first day's new words are.

## Rules (pure, tested in `tests/momentum.test.ts`)

- Word counting is CJK-aware (each Han/Kana/Hangul character = one word).
- Streak: consecutive days meeting the daily goal (or > 0 words without one). An unfinished today and rest days neither break nor extend it; writing on a rest day counts.
- Projection: net words per writing day over the last 14 tracked days; finish date walks forward over writing days only; compared with the deadline, with the required daily words when behind.

## Not yet built

Reminders/notifications, per-session (sprint) timing, gross-vs-net split, multi-project dashboard.
