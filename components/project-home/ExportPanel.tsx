"use client";
import { useState } from "react";
import styles from "./ProjectHome.module.css";

const formats = [
  { key: "docx", label: "Word", detail: "Standard manuscript, .docx", method: "POST" },
  { key: "pdf", label: "PDF", detail: "Print-ready", method: "POST" },
  { key: "markdown", label: "Markdown", detail: "Plain text with headings", method: "GET" },
  { key: "json", label: "Full backup", detail: "Everything, re-importable", method: "GET" },
] as const;

export function ExportPanel({ projectId, empty }: { projectId: string; empty: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function download(format: (typeof formats)[number]) {
    setBusy(format.key); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/export/${format.key}`, { method: format.method });
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? `manuscript.${format.key}`;
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { setError("That export didn't work. Try again in a moment."); }
    finally { setBusy(null); }
  }
  return (
    <section className={styles.panel} aria-labelledby="export-heading">
      <header><h2 id="export-heading">Export</h2><p>{empty ? "Write something first — exports include every chapter." : "Your words are always yours. Take them anywhere."}</p></header>
      <div className={styles.exports}>
        {formats.map(format => (
          <button key={format.key} onClick={() => download(format)} disabled={busy !== null || (empty && format.key !== "json")}>
            <strong>{busy === format.key ? "Preparing…" : format.label}</strong><small>{format.detail}</small>
          </button>
        ))}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </section>
  );
}
