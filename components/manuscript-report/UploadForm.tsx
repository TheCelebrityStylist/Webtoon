"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { genres } from "@/lib/manuscript-report/analyze";
import styles from "./Report.module.css";

export function UploadForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    if (mode === "file") { if (!file) return setError("Choose your manuscript file first."); data.set("file", file); data.delete("text"); }
    setBusy(true);
    try {
      const response = await fetch("/api/manuscript-report", { method: "POST", body: data });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Something went wrong.");
      router.push(`/manuscript-report/${body.token}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); setBusy(false); }
  }

  return (
    <form className={styles.upload} onSubmit={submit}>
      <div className={styles.modeSwitch} role="tablist" aria-label="How to add your manuscript">
        <button type="button" role="tab" aria-selected={mode === "file"} onClick={() => setMode("file")}>Upload a file</button>
        <button type="button" role="tab" aria-selected={mode === "paste"} onClick={() => setMode("paste")}>Paste text</button>
      </div>
      {mode === "file" ? (
        <button type="button" className={styles.drop} data-dragging={dragging || undefined} onClick={() => input.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}>
          <strong>{file ? file.name : "Drop your manuscript here"}</strong>
          <span>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB · click to change` : ".docx, .txt or .md · Google Docs: File → Download → Word"}</span>
          <input ref={input} type="file" accept=".docx,.txt,.md,.markdown" hidden onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </button>
      ) : (
        <textarea name="text" rows={9} placeholder="Paste the full manuscript. Chapter headings like “Chapter 1” help the report follow your structure." />
      )}
      <div className={styles.fieldRow}>
        <label>Title<input name="title" required maxLength={160} placeholder="The Silver Key" /></label>
        <label>Genre<select name="genre" defaultValue="commercial">{Object.entries(genres).map(([key, g]) => <option key={key} value={key}>{g.label}</option>)}</select></label>
      </div>
      <button className={styles.primary} disabled={busy}>{busy ? "Reading your manuscript…" : "Run free diagnostics"}</button>
      <p className={styles.fine}>Free and instant. You only pay if you want the full report.</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </form>
  );
}
