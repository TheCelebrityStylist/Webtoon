import type { ManuscriptStats } from "@/lib/manuscript-report/analyze";
import styles from "./Report.module.css";

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function Diagnostics({ stats }: { stats: ManuscriptStats }) {
  const { genre } = stats;
  const [lo, hi] = genre.range;
  const scaleMax = Math.max(hi * 1.35, stats.words * 1.05);
  const maxChapter = Math.max(...stats.chapters.map(c => c.words), 1);
  return (
    <section className={styles.diagnostics} aria-labelledby="diag-heading">
      <header><p className={styles.kicker}>Free diagnostics</p><h2 id="diag-heading">What the numbers already say</h2></header>

      <div className={styles.lengthCard}>
        <div><span>Manuscript</span><strong>{n(stats.words)} words</strong><em>{stats.chapters.length} chapters · {n(stats.readingMinutes / 60)} hours to read · {pct(stats.dialogueShare)} dialogue</em></div>
        <div className={styles.lengthScale} aria-label={`Typical ${genre.label} range ${n(lo)}–${n(hi)} words`}>
          <span className={styles.lengthBand} style={{ left: `${(lo / scaleMax) * 100}%`, width: `${((hi - lo) / scaleMax) * 100}%` }}><small>{n(lo / 1000)}k–{n(hi / 1000)}k typical for {genre.label.toLowerCase()}</small></span>
          <i style={{ left: `${Math.min(100, (stats.words / scaleMax) * 100)}%` }} data-verdict={genre.verdict} />
        </div>
      </div>

      {stats.flags.length > 0 ? (
        <ol className={styles.flags}>
          {stats.flags.map((f, i) => (
            <li key={i} data-severity={f.severity}>
              <span className={styles.badge}>{f.severity === "high" ? "Fix first" : f.severity === "medium" ? "Worth a pass" : "Polish"}</span>
              <h3>{f.title}</h3>
              <p>{f.detail}</p>
              {f.examples.length > 0 && <ul>{f.examples.map((e, k) => <li key={k}>{e}</li>)}</ul>}
            </li>
          ))}
        </ol>
      ) : <p className={styles.clean}>No mechanical red flags. That puts the weight on story — which is exactly what the full report reads for.</p>}

      <div className={styles.chapterBars}>
        <h3>Chapter rhythm</h3>
        <p>Length per chapter; the darker part is dialogue.</p>
        <div role="img" aria-label="Words per chapter">
          {stats.chapters.map(c => (
            <span key={c.index} style={{ height: `${Math.max(3, (c.words / maxChapter) * 100)}%` }} title={`${c.title}: ${n(c.words)} words, ${pct(c.dialogueShare)} dialogue`}>
              <b style={{ height: `${c.dialogueShare * 100}%` }} />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
