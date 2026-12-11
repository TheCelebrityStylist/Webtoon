import type { Report } from "@/lib/manuscript-report/ai";
import { PrintButton } from "./Live";
import styles from "./Report.module.css";

type Stored = Report & { chapterNotes?: { title: string; summary: string; pov: string; tension: number }[] };

const bare = (q: string) => q.trim().replace(/^["“„«]+|["”»]+$/g, "");

const sections = [
  ["verdict", "Verdict"], ["priorities", "Revision priorities"], ["continuity", "Continuity"], ["characters", "Characters"],
  ["unresolved", "Loose threads"], ["pacing", "Pacing"], ["opening", "Opening pages"], ["submission", "Synopsis, blurb & query"],
] as const;

function Copyable({ id, title, text }: { id: string; title: string; text: string }) {
  return (
    <article className={styles.copyBlock} id={id}>
      <h3>{title}</h3>
      {text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
    </article>
  );
}

export function FullReport({ report, title }: { report: Stored; title: string }) {
  const tension = report.chapterNotes ?? [];
  return (
    <div className={styles.fullReport}>
      <nav className={styles.toc} aria-label="Report sections">
        <strong>{title}</strong>
        {sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        <PrintButton />
      </nav>
      <div className={styles.reportBody}>
        <section id="verdict">
          <p className={styles.kicker}>Editorial report</p>
          <h2>Verdict</h2>
          {report.verdict.split(/\n{2,}/).map((p, i) => <p key={i} className={styles.lede}>{p}</p>)}
          <div className={styles.strengths}>{report.strengths.map((s, i) => <article key={i}><h3>{s.title}</h3><p>{s.detail}</p></article>)}</div>
        </section>

        <section id="priorities">
          <h2>Revision priorities</h2>
          <ol className={styles.priorities}>{report.priorities.map((p, i) => (
            <li key={i}><h3>{p.title}</h3><p>{p.why}</p><p className={styles.where}>Where: {p.where}</p><p className={styles.fix}><b>Fix:</b> {p.fix}</p></li>
          ))}</ol>
        </section>

        <section id="continuity">
          <h2>Continuity</h2>
          <p className={styles.note}>Each quote below was checked word for word against your manuscript.</p>
          {report.continuity.length === 0 ? <p>No verified contradictions between chapters. That’s rarer than it sounds.</p> : report.continuity.map((c, i) => (
            <article key={i} className={styles.contradiction}>
              <h3>{c.issue}</h3>
              <div><blockquote><cite>{c.first.chapter}</cite>“{bare(c.first.quote)}”</blockquote><blockquote><cite>{c.second.chapter}</cite>“{bare(c.second.quote)}”</blockquote></div>
              <p>{c.suggestion}</p>
            </article>
          ))}
        </section>

        <section id="characters">
          <h2>Characters</h2>
          <div className={styles.characterGrid}>{report.characters.map((c, i) => (
            <article key={i}><h3>{c.name}</h3><small>{c.role}</small><p>{c.arc}</p>{c.concern && <p className={styles.concern}>{c.concern}</p>}</article>
          ))}</div>
        </section>

        <section id="unresolved">
          <h2>Loose threads</h2>
          {report.unresolved.length === 0 ? <p>Every setup we tracked gets an answer.</p> : (
            <ul className={styles.threads}>{report.unresolved.map((u, i) => <li key={i}><b>{u.setup}</b><span>{u.chapter}</span><p>{u.note}</p></li>)}</ul>
          )}
        </section>

        <section id="pacing">
          <h2>Pacing</h2>
          {tension.length > 1 && (
            <div className={styles.tension} role="img" aria-label="Page-turn tension per chapter, 1 to 10">
              {tension.map((t, i) => <span key={i} style={{ height: `${t.tension * 10}%` }} title={`${t.title}: ${t.tension}/10 — ${t.summary}`} />)}
            </div>
          )}
          {report.pacing.map((p, i) => <article key={i} className={styles.pacingNote}><h3>{p.chapter}</h3><p>{p.note}</p></article>)}
        </section>

        <section id="opening">
          <h2>Opening pages</h2>
          <p className={styles.hook}><strong>{report.opening.hook}</strong>/10 hook strength</p>
          <p>{report.opening.assessment}</p>
          <p className={styles.fix}><b>Try:</b> {report.opening.suggestion}</p>
        </section>

        <section id="submission">
          <h2>Synopsis, blurb & query</h2>
          <p className={styles.note}>Drafts to edit, not to send as-is. Replace the bracketed placeholders.</p>
          <Copyable id="synopsis" title="Synopsis" text={report.synopsis} />
          <Copyable id="blurb" title="Back-cover blurb" text={report.blurb} />
          <Copyable id="query" title="Query letter" text={report.queryLetter} />
        </section>

        {tension.length > 0 && (
          <section id="chapters">
            <h2>Chapter map</h2>
            <ol className={styles.chapterMap}>{tension.map((t, i) => <li key={i}><b>{t.title}</b><span>{t.pov}</span><p>{t.summary}</p></li>)}</ol>
          </section>
        )}
      </div>
    </div>
  );
}
