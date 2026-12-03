import type { MomentumView } from "@/server/momentum";
import type { DayProgress, Projection } from "@/domain/momentum";
import styles from "./Momentum.module.css";

const n = (value: number) => value.toLocaleString("en-US");
const signed = (value: number) => (value > 0 ? `+${n(value)}` : n(value));
const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekdayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const plural = (count: number, word: string) => `${n(count)} ${word}${count === 1 ? "" : "s"}`;

export function headline(view: MomentumView): string {
  const words = view.summary.today.words;
  if (words > 0) return `${plural(words, "word")} today.`;
  if (words < 0) return `${n(-words)} words cut today.`;
  return view.summary.today.rest ? "A rest day." : "Nothing new on the page yet today.";
}

export function projectionLine(p: Projection, dailyGoal: number | null): string | null {
  switch (p.kind) {
    case "no-target": return null;
    case "complete": return "You've reached your target. Everything from here is revision or bonus.";
    case "no-pace": return p.requiredDaily
      ? `${plural(p.remaining, "word")} to go. ${n(p.requiredDaily)} a writing day gets you there by the deadline.`
      : `${plural(p.remaining, "word")} to go. Write for a few days and Morrow will project a finish date.`;
    case "projected": {
      const pace = `At your recent pace of about ${n(p.pacePerWritingDay)} words a writing day, you finish on ${longDate(p.finish)}`;
      if (p.slackDays === null) return `${pace}.`;
      if (p.slackDays >= 0) return `${pace} — ${plural(p.slackDays, "day")} before your deadline.`;
      const need = p.requiredDaily && (!dailyGoal || p.requiredDaily !== dailyGoal) ? ` ${n(p.requiredDaily)} a writing day closes the gap.` : "";
      return `${pace} — ${plural(-p.slackDays, "day")} after your deadline.${need}`;
    }
  }
}

function streakLine(current: number, longest: number) {
  if (current === 0) return longest > 0 ? `Longest streak this season: ${plural(longest, "day")}.` : "Your streak starts with the next sentence.";
  return current >= longest ? `${plural(current, "day")} in a row — your best run yet.` : `${plural(current, "day")} in a row. Best: ${n(longest)}.`;
}

function DailyChart({ days, goal }: { days: DayProgress[]; goal: number | null }) {
  const W = 720, H = 180, pad = 22, gap = 4;
  const top = Math.max(goal ?? 0, ...days.map(d => d.words), 1);
  const bottom = Math.min(0, ...days.map(d => d.words));
  const scale = (H - pad * 2) / (top - bottom || 1);
  const zero = pad + top * scale;
  const bar = (W - gap * (days.length - 1)) / days.length;
  const goalY = goal ? zero - goal * scale : null;
  return (
    <svg className={styles.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Words written per day over the last ${days.length} days`}>
      {days.map((d, i) => {
        const h = Math.max(Math.abs(d.words) * scale, d.words === 0 ? 0 : 2);
        const y = d.words >= 0 ? zero - h : zero;
        return (
          <g key={d.day}>
            {d.rest && <rect x={i * (bar + gap)} y={pad / 2} width={bar} height={H - pad} className={styles.restBand} />}
            <rect x={i * (bar + gap)} y={y} width={bar} height={h} rx={2} className={d.words < 0 ? styles.barCut : d.metGoal && goal ? styles.barMet : styles.bar}>
              <title>{`${weekdayName(d.day)} ${shortDate(d.day)}: ${signed(d.words)} words${d.rest ? " (rest day)" : ""}`}</title>
            </rect>
          </g>
        );
      })}
      <line x1={0} x2={W} y1={zero} y2={zero} className={styles.axis} />
      {goalY !== null && <line x1={0} x2={W} y1={goalY} y2={goalY} className={styles.goalLine} />}
      <text x={0} y={H - 3} className={styles.tick}>{shortDate(days[0].day)}</text>
      <text x={W} y={H - 3} textAnchor="end" className={styles.tick}>Today</text>
    </svg>
  );
}

function Heatmap({ days, goal }: { days: DayProgress[]; goal: number | null }) {
  // Columns are weeks starting Monday; pad the first column so weekdays line up.
  const offset = (new Date(`${days[0].day}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (DayProgress | null)[] = [...Array(offset).fill(null), ...days];
  const reference = Math.max(goal ?? 0, ...days.map(d => d.words), 1);
  const level = (d: DayProgress) => (d.words <= 0 ? 0 : Math.min(4, Math.ceil((d.words / reference) * 4)));
  return (
    <div className={styles.heatmap} role="img" aria-label="Writing days over the last eighteen weeks">
      {cells.map((d, i) => d
        ? <span key={d.day} data-level={level(d)} data-rest={d.rest || undefined} title={`${shortDate(d.day)}: ${signed(d.words)} words`} />
        : <span key={`pad-${i}`} data-empty />)}
    </div>
  );
}

export function MomentumDashboard({ view }: { view: MomentumView }) {
  const { summary, goal, total, chapters } = view;
  const daily = goal.dailyWords;
  const todayWords = Math.max(0, summary.today.words);
  const projection = projectionLine(summary.projection, daily);
  const largestChapter = Math.max(1, ...chapters.map(c => c.words));
  return (
    <div className={styles.dashboard}>
      <header className={styles.hero}>
        <p className="eyebrow">PROGRESS</p>
        <h1>{headline(view)}</h1>
        <p className={styles.lead}>{streakLine(summary.currentStreak, summary.longestStreak)}</p>
        {daily && !summary.today.rest && (
          <div className={styles.todayMeter} aria-label={`${n(todayWords)} of ${n(daily)} words today`}>
            <span style={{ width: `${Math.min(100, (todayWords / daily) * 100)}%` }} />
            <small>{todayWords >= daily ? "Daily goal met" : `${n(daily - todayWords)} to today's goal`}</small>
          </div>
        )}
      </header>

      <section className={styles.manuscript} aria-label="Manuscript length">
        <div>
          <span>Manuscript</span>
          <strong>{n(total)}<small> words</small></strong>
          {goal.targetWords && <em>of {n(goal.targetWords)} · {summary.percent}%</em>}
        </div>
        {goal.targetWords && <div className={styles.targetBar}><span style={{ width: `${summary.percent}%` }} /></div>}
        {projection && <p>{projection}</p>}
      </section>

      <section className={styles.tiles} aria-label="Writing totals">
        <article><span>This week</span><strong>{signed(summary.week)}</strong></article>
        <article><span>Last 30 days</span><strong>{signed(summary.month)}</strong></article>
        <article><span>Streak</span><strong>{n(summary.currentStreak)}</strong><small>longest {n(summary.longestStreak)}</small></article>
        <article><span>Best day</span><strong>{summary.bestDay ? n(summary.bestDay.words) : "—"}</strong>{summary.bestDay && <small>{shortDate(summary.bestDay.day)}</small>}</article>
      </section>

      <section className={styles.panel}>
        <header><h2>Last 30 days</h2><p>Net words per day — cuts show below the line.{daily ? ` The dashed line is your ${n(daily)}-word goal.` : ""}{goal.restDays.length > 0 && " Shaded days are rest days."}</p></header>
        <DailyChart days={summary.days} goal={daily} />
      </section>

      <div className={styles.split}>
        <section className={styles.panel}>
          <header><h2>Writing days</h2><p>Eighteen weeks. Rest days never break a streak.</p></header>
          <Heatmap days={summary.heatmap} goal={daily} />
        </section>
        <section className={styles.panel}>
          <header><h2>By chapter</h2><p>Where the words live.</p></header>
          {chapters.length === 0 ? <p className={styles.empty}>No chapters yet.</p> : (
            <ol className={styles.chapters}>
              {chapters.map(c => <li key={c.id}><span>{c.title}</span><i><b style={{ width: `${(c.words / largestChapter) * 100}%` }} /></i><em>{n(c.words)}</em></li>)}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
