"use client";
import { useActionState, useEffect, useState } from "react";
import type { GoalState } from "@/app/actions/momentum";
import type { MomentumGoal } from "@/domain/momentum";
import styles from "./Momentum.module.css";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]] as const;

export function GoalForm({ action, goal, timezone }: { action: (state: GoalState, data: FormData) => Promise<GoalState>; goal: MomentumGoal; timezone: string }) {
  const [state, submit, pending] = useActionState(action, {});
  // Default to the browser's timezone so "today" matches the writer's day, not the server's.
  const [zone, setZone] = useState(timezone);
  useEffect(() => { if (timezone === "UTC") { const local = Intl.DateTimeFormat().resolvedOptions().timeZone; if (local) setZone(local); } }, [timezone]);
  return (
    <form action={submit} className={styles.goalForm} aria-labelledby="goal-heading">
      <header><h2 id="goal-heading">Goals</h2><p>All optional. Set only what helps.</p></header>
      <label>Manuscript target<input name="targetWords" inputMode="numeric" placeholder="e.g. 85,000" defaultValue={goal.targetWords ?? ""} /><small>words</small></label>
      <label>Daily goal<input name="dailyWords" inputMode="numeric" placeholder="e.g. 750" defaultValue={goal.dailyWords ?? ""} /><small>words a writing day</small></label>
      <label>Deadline<input name="deadline" type="date" defaultValue={goal.deadline ?? ""} /></label>
      <fieldset>
        <legend>Rest days</legend>
        <div className={styles.restDays}>
          {DAYS.map(([value, label]) => (
            <label key={value}><input type="checkbox" name="restDays" value={value} defaultChecked={goal.restDays.includes(value)} /><span>{label}</span></label>
          ))}
        </div>
        <small>Rest days don&apos;t break your streak and aren&apos;t counted in the finish-date projection.</small>
      </fieldset>
      <input type="hidden" name="timezone" value={zone} />
      <footer>
        <small>Days follow {zone.replaceAll("_", " ")}.</small>
        <button className="button" disabled={pending}>{pending ? "Saving…" : "Save goals"}</button>
      </footer>
      <p role="status" className={state.error ? styles.formError : styles.formOk}>{state.error ?? (state.ok ? "Saved." : "")}</p>
    </form>
  );
}
