"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./Report.module.css";

export function BuyButton({ token, price }: { token: string; price: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function buy() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/manuscript-report/${token}/checkout`, { method: "POST" });
      const body = await response.json();
      if (!response.ok || !body.url) throw new Error(body.error ?? "Checkout is unavailable right now.");
      window.location.href = body.url;
    } catch (e) { setError(e instanceof Error ? e.message : "Checkout is unavailable right now."); setBusy(false); }
  }
  return (
    <>
      <button className={styles.primary} onClick={buy} disabled={busy}>{busy ? "Opening secure checkout…" : `Get the full report — ${price}`}</button>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </>
  );
}

const STAGES = [[0, "Reading chapter by chapter"], [40, "Tracking characters, facts and promises"], [86, "Cross-checking continuity and writing your report"], [97, "Finishing"]] as const;

/** Drives generation (one request owns the work) and polls until the report is ready. */
export function ReportProgress({ token, initial, failed }: { token: string; initial: number; failed: boolean }) {
  const router = useRouter();
  const [progress, setProgress] = useState(initial);
  const [state, setState] = useState(failed ? "FAILED" : "GENERATING");
  const kicked = useRef(0);
  useEffect(() => {
    let alive = true;
    const kick = () => { kicked.current = Date.now(); fetch(`/api/manuscript-report/${token}/generate`, { method: "POST" }).catch(() => undefined); };
    kick();
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/manuscript-report/${token}/status`, { cache: "no-store" });
        const body = await res.json();
        if (!alive) return;
        setProgress(body.progress ?? 0); setState(body.status);
        if (body.status === "READY") { clearInterval(timer); router.refresh(); }
        // A stalled or failed run is reclaimed server-side; re-kick at most once a minute.
        if ((body.status === "FAILED" || body.status === "PAID") && Date.now() - kicked.current > 65_000) kick();
      } catch { /* keep polling */ }
    }, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, [token, router]);
  const stage = [...STAGES].reverse().find(([at]) => progress >= at)?.[1] ?? STAGES[0][1];
  return (
    <section className={styles.progress} aria-live="polite">
      <p className={styles.kicker}>Payment received</p>
      <h2>{state === "FAILED" ? "A step failed — retrying automatically." : "Your report is being written."}</h2>
      <div className={styles.progressBar}><span style={{ width: `${Math.max(4, progress)}%` }} /></div>
      <p>{stage} · {progress}%</p>
      <small>Usually 5–12 minutes. You can close this tab: <strong>bookmark this page</strong> — its link is your access key.</small>
    </section>
  );
}

export function PrintButton() {
  return <button className={styles.secondary} onClick={() => window.print()}>Download as PDF</button>;
}
