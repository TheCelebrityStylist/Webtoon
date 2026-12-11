"use client";
import Link from "next/link";
import { useActionState, useMemo, useRef, useState } from "react";
import type { StartState } from "@/app/actions/projects";
import { structureFromOutline, summarize, templates, type TemplateKey } from "@/lib/project-start";
import { StoryIcon } from "./story-canvas/StoryIcon";
import styles from "./ProjectWizard.module.css";

const types = [
  { value: "NOVEL", label: "Novel", detail: "Chapters and scenes", icon: "chapter" },
  { value: "BOOK_SERIES", label: "Book series", detail: "One world, many books", icon: "library" },
  { value: "SCREENPLAY", label: "Screenplay", detail: "Acts and scenes", icon: "scene" },
  { value: "TV_SERIES", label: "TV series", detail: "Episodes and arcs", icon: "trace" },
  { value: "WEBTOON", label: "Webtoon", detail: "Episodes, beats, panels", icon: "map" },
  { value: "COMIC", label: "Comic", detail: "Pages and panels", icon: "map" },
  { value: "GAME_NARRATIVE", label: "Game narrative", detail: "Quests and choices", icon: "event" },
  { value: "CUSTOM", label: "Something else", detail: "Start flexible", icon: "plus" },
] as const;

const starts = [
  { value: "blank", label: "Blank page", detail: "One chapter, one empty scene. Just write.", icon: "scene" },
  { value: "upload", label: "Upload a manuscript", detail: "Word, Markdown or plain text. Chapters and scene breaks are kept.", icon: "docs" },
  { value: "outline", label: "Paste an outline", detail: "Headings become chapters, bullets become scenes.", icon: "library" },
  { value: "template", label: "Start from a structure", detail: "Three acts, Save the Cat or a mystery spine.", icon: "chapter" },
  { value: "google", label: "Import from Google Docs", detail: "Connect Google and pick a document.", icon: "drive" },
] as const;

const outlineExample = "# Act One\n- The clocks stop\n  Lena finds the empty frame.\n- Rowan House\n# Act Two\n- The silver key";

export function CommercialProjectWizard({ action }: { action: (state: StartState, data: FormData) => Promise<StartState> }) {
  const [state, submit, pending] = useActionState(action, {});
  const [step, setStep] = useState(0);
  const [type, setType] = useState<string>("NOVEL");
  const [method, setMethod] = useState<string>("blank");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [outline, setOutline] = useState("");
  const [template, setTemplate] = useState<TemplateKey>("three-act");
  const fileInput = useRef<HTMLInputElement>(null);

  const outlinePreview = useMemo(() => (outline.trim() ? summarize(structureFromOutline(outline)) : null), [outline]);
  const sourceReady = method === "upload" ? Boolean(file) : method === "outline" ? Boolean(outline.trim()) : true;
  const chooseFile = (next: File | null) => {
    setFile(next);
    if (next && !title) setTitle(next.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim());
  };
  const steps = ["Form", "Starting point", "Title"];

  return (
    <form className={styles.wizard} action={submit}>
      <input type="hidden" name="projectType" value={type} />
      <input type="hidden" name="startingMethod" value={method} />
      <input type="hidden" name="template" value={template} />
      {/* Kept mounted on every step so the chosen file is submitted with the form. */}
      <input ref={fileInput} className={styles.hiddenFile} type="file" name="file" accept=".docx,.txt,.md,.markdown" tabIndex={-1} onChange={event => chooseFile(event.target.files?.[0] ?? null)} />
      <textarea name="outline" value={outline} readOnly hidden />

      <header className={styles.header}>
        <Link href="/studio/projects" className={styles.close} aria-label="Cancel and go back to projects"><StoryIcon name="close" /></Link>
        <ol className={styles.progress} aria-label="Steps">
          {steps.map((label, i) => <li key={label} data-state={i < step ? "done" : i === step ? "current" : "todo"}><span>{i + 1}</span>{label}</li>)}
        </ol>
      </header>

      <section className={styles.body}>
        {step === 0 && (
          <>
            <h1>What are you writing?</h1>
            <p className={styles.lead}>This shapes the outline and the words Morrow uses. You can change it later.</p>
            <div className={styles.typeGrid} role="radiogroup" aria-label="Project form">
              {types.map(item => (
                <button type="button" role="radio" aria-checked={type === item.value} key={item.value} onClick={() => setType(item.value)} onDoubleClick={() => setStep(1)}>
                  <StoryIcon name={item.icon} width={22} height={22} />
                  <strong>{item.label}</strong>
                  <small>{item.detail}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1>How do you want to start?</h1>
            <p className={styles.lead}>Bring what you already have, or begin with a quiet page.</p>
            <div className={styles.startList} role="radiogroup" aria-label="Starting point">
              {starts.map(item => (
                <button type="button" role="radio" aria-checked={method === item.value} key={item.value} onClick={() => setMethod(item.value)}>
                  <span className={styles.startIcon}><StoryIcon name={item.icon} width={20} height={20} /></span>
                  <span><strong>{item.label}</strong><small>{item.detail}</small></span>
                  <i aria-hidden />
                </button>
              ))}
            </div>

            {method === "upload" && (
              <button type="button" className={styles.drop} data-has-file={Boolean(file) || undefined} onClick={() => fileInput.current?.click()}
                onDragOver={event => event.preventDefault()}
                onDrop={event => { event.preventDefault(); const dropped = event.dataTransfer.files[0]; if (dropped && fileInput.current) { const list = new DataTransfer(); list.items.add(dropped); fileInput.current.files = list.files; chooseFile(dropped); } }}>
                <strong>{file ? file.name : "Choose or drop your manuscript"}</strong>
                <small>{file ? `${(file.size / 1024).toFixed(0)} KB · click to change` : ".docx, .txt or .md · up to 20 MB"}</small>
              </button>
            )}
            {method === "outline" && (
              <div className={styles.outline}>
                <textarea value={outline} onChange={event => setOutline(event.target.value)} rows={8} placeholder={outlineExample} aria-label="Outline" />
                <small>{outlinePreview ? `${outlinePreview.chapters} chapter${outlinePreview.chapters === 1 ? "" : "s"} · ${outlinePreview.scenes} scene${outlinePreview.scenes === 1 ? "" : "s"}` : "Use # for chapters and - for scenes. Indented lines become scene notes."}</small>
              </div>
            )}
            {method === "template" && (
              <div className={styles.templates} role="radiogroup" aria-label="Structure">
                {(Object.entries(templates) as [TemplateKey, (typeof templates)[TemplateKey]][]).map(([key, item]) => (
                  <button type="button" role="radio" aria-checked={template === key} key={key} onClick={() => setTemplate(key)}>
                    <strong>{item.label}</strong><small>{item.detail}</small>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <h1>Name the story</h1>
            <p className={styles.lead}>A working title is enough.</p>
            <label className={styles.titleField}>
              <span className="sr-only">Project title</span>
              <input autoFocus name="title" value={title} onChange={event => setTitle(event.target.value)} placeholder="The Museum of Lost Hours" required minLength={2} maxLength={160} />
            </label>
            <dl className={styles.summary}>
              <div><dt>Form</dt><dd>{types.find(item => item.value === type)?.label}</dd></div>
              <div><dt>Starting from</dt><dd>{method === "upload" ? file?.name : method === "template" ? templates[template].label : method === "outline" && outlinePreview ? `Outline · ${outlinePreview.chapters} chapters, ${outlinePreview.scenes} scenes` : starts.find(item => item.value === method)?.label}</dd></div>
            </dl>
          </>
        )}
        {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      </section>

      <footer className={styles.footer}>
        {step > 0 ? <button type="button" className={styles.back} onClick={() => setStep(value => value - 1)}>Back</button> : <span />}
        {step < 2
          // Distinct keys: if React reused this element as the submit button, the click that advances to the
          // last step would also submit the form before the writer has seen the title field.
          ? <button key="continue" type="button" className={styles.next} disabled={step === 1 && !sourceReady} onClick={() => setStep(value => value + 1)}>Continue <StoryIcon name="chevron" /></button>
          : <button key="create" type="submit" className={styles.next} disabled={title.trim().length < 2 || pending}>{pending ? (method === "upload" ? "Reading your manuscript…" : "Creating…") : "Create project"} {!pending && <StoryIcon name="chevron" />}</button>}
      </footer>
    </form>
  );
}
