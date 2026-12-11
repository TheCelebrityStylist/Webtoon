import type { Metadata } from "next";
import { MarketingShell } from "@/components/MarketingShell";
import { UploadForm } from "@/components/manuscript-report/UploadForm";
import { reportPrice } from "@/server/manuscript-report";
import { absoluteUrl } from "@/lib/seo";
import styles from "@/components/manuscript-report/Report.module.css";

export const metadata: Metadata = {
  title: "Manuscript Report — know what an agent will see before you query",
  description: "Upload your novel. Get continuity errors with exact quotes, character arcs, pacing, loose threads, plus a synopsis, blurb and query letter draft. Free diagnostics in seconds.",
  alternates: { canonical: absoluteUrl("/manuscript-report") },
};

const includes = [
  ["Continuity, with receipts", "Eye colours that change, timelines that can't work, characters who know things too early — each with both quotes, verified against your text."],
  ["Revision priorities", "The three to six changes that will move the book most, where they show, and the concrete fix. Not a wall of notes."],
  ["Character arcs", "Where each major character starts and ends, and where the change happens without a cause."],
  ["Loose threads", "Every promise the book makes to the reader that never gets paid off."],
  ["Pacing map", "Page-turn tension chapter by chapter, with notes on the stretches where readers put the book down."],
  ["Submission package", "A one-page synopsis, back-cover blurb and query letter draft, written from your actual plot."],
] as const;

const faqs = [
  ["Is a person reading my book?", "No. Morrow's editorial model reads every chapter, tracks the facts, and writes the report. It's not a replacement for a good human editor — it's what you do before you pay one, or before your first query."],
  ["Is my manuscript used to train AI?", "No. Your text is processed to write your report and isn't used to train models. Your rights stay entirely yours."],
  ["Which languages?", "Stories in English, Dutch, German, Spanish and Portuguese. Line-level prose checks in the free diagnostics are English-only for now."],
  ["How long is the wait?", "Usually 5 to 12 minutes, depending on length. Up to 250,000 words."],
  ["What if something goes wrong?", "If your report can't be produced, you get your money back. Reply to your receipt email."],
] as const;

export default function ManuscriptReportLanding() {
  const { cents, currency } = reportPrice();
  const price = new Intl.NumberFormat("en-IE", { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
  return (
    <MarketingShell>
      <main className={styles.landing}>
        <section className={styles.hero}>
          <div>
            <p className={styles.kicker}>Manuscript Report</p>
            <h1>Know what an agent will see — before you query.</h1>
            <p className={styles.heroLede}>Upload your manuscript. In minutes you get the continuity slips, flat arcs, sagging chapters and dropped threads that get books rejected on page one — with the exact passages — plus a synopsis, blurb and query letter draft.</p>
            <ul className={styles.heroPoints}><li>Free diagnostics in seconds</li><li>Full report {price}, once — no subscription</li><li>Every quote checked against your text</li></ul>
          </div>
          <UploadForm />
        </section>

        <section className={styles.sample} aria-labelledby="sample-heading">
          <p className={styles.kicker}>Example finding</p>
          <h2 id="sample-heading">The kind of mistake no beta reader catches.</h2>
          <article className={styles.contradiction}>
            <h3>Tomas couldn’t know about the key yet</h3>
            <div>
              <blockquote><cite>Chapter 4</cite>“Lena slid the silver key into her coat pocket and told no one, not even Tomas.”</blockquote>
              <blockquote><cite>Chapter 7</cite>“You still have the key, don’t you?” Tomas asked, without looking up from the frame.</blockquote>
            </div>
            <p>Nothing between chapters 4 and 7 tells Tomas. Either add a moment where he sees it, or make his question the reveal that he’s been watching her.</p>
          </article>
        </section>

        <section className={styles.includes} aria-labelledby="includes-heading">
          <h2 id="includes-heading">What the full report covers</h2>
          <div>{includes.map(([title, body]) => <article key={title}><h3>{title}</h3><p>{body}</p></article>)}</div>
        </section>

        <section className={styles.faq} aria-labelledby="faq-heading">
          <h2 id="faq-heading">Questions</h2>
          {faqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </section>
      </main>
    </MarketingShell>
  );
}
