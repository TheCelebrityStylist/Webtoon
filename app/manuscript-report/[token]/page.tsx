import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingShell } from "@/components/MarketingShell";
import { Diagnostics } from "@/components/manuscript-report/Diagnostics";
import { FullReport } from "@/components/manuscript-report/FullReport";
import { BuyButton, ReportProgress } from "@/components/manuscript-report/Live";
import type { ManuscriptStats } from "@/lib/manuscript-report/analyze";
import type { Report } from "@/lib/manuscript-report/ai";
import { confirmFromRedirect, findReport, reportPrice } from "@/server/manuscript-report";
import styles from "@/components/manuscript-report/Report.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your manuscript report", robots: { index: false, follow: false } };

export default async function ReportPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ session_id?: string }> }) {
  const { token } = await params;
  const { session_id } = await searchParams;
  let report = await findReport(token);
  if (!report) notFound();
  if (session_id && report.status === "DRAFT") { try { await confirmFromRedirect(token, session_id); report = await findReport(token); } catch { /* webhook will catch up */ } }
  if (!report) notFound();
  const stats = report.stats as unknown as ManuscriptStats;
  const { cents, currency } = reportPrice();
  const price = new Intl.NumberFormat("en-IE", { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
  const paid = report.status !== "DRAFT";

  return (
    <MarketingShell>
      <main className={styles.reportPage}>
        <header className={styles.reportHeader}>
          <p className={styles.kicker}>{paid ? "Manuscript report" : "Free diagnostics"}</p>
          <h1>{report.title}</h1>
          <p>{stats.words.toLocaleString("en-US")} words · {stats.genre.label}{report.email ? ` · ${report.email}` : ""}</p>
        </header>

        {report.status === "READY" && report.report ? <FullReport report={report.report as unknown as Report} title={report.title} /> : (
          <>
            {(report.status === "PAID" || report.status === "GENERATING" || report.status === "FAILED") && <ReportProgress token={token} initial={report.progress} failed={report.status === "FAILED"} />}
            <div className={styles.draftLayout}>
              <Diagnostics stats={stats} />
              {!paid && (
                <aside className={styles.paywall}>
                  <p className={styles.kicker}>Full report</p>
                  <h2>The numbers are the surface. The story is underneath.</h2>
                  <ul>
                    <li>Continuity errors across all {stats.chapters.length} chapters, with both quotes</li>
                    <li>3–6 revision priorities, ranked, with the fix</li>
                    <li>Character arcs and where they break</li>
                    <li>Setups you never paid off</li>
                    <li>Chapter-by-chapter pacing map</li>
                    <li>Opening-page hook score</li>
                    <li>Synopsis, blurb and query letter draft</li>
                  </ul>
                  <BuyButton token={token} price={price} />
                  <small>One payment. Ready in about 10 minutes. Secure checkout by Stripe — card, iDEAL and more.</small>
                </aside>
              )}
            </div>
          </>
        )}
        <p className={styles.footerNote}>Keep this link private — anyone with it can open the report. <Link href="/manuscript-report">Check another manuscript</Link></p>
      </main>
    </MarketingShell>
  );
}
