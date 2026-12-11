import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/session";
import styles from "./Library.module.css";

const typeLabel: Record<string, string> = { NOVEL: "Novel", SCREENPLAY: "Screenplay", WEBTOON: "Webtoon", SERIAL_FICTION: "Series", COMIC: "Comic", NARRATIVE_DESIGN: "Game narrative" };
const n = (v: number) => v.toLocaleString("en-US");

function ago(date: Date) {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = await prisma.series.findMany({
    where: { deletedAt: null, workspace: { members: { some: { userId: user.id } } } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true, title: true, logline: true, projectType: true, updatedAt: true,
      writingGoal: { select: { targetWords: true } },
      chapters: { where: { deletedAt: null }, select: { scenes: { where: { deletedAt: null }, select: { id: true, wordCount: true, lastEditedAt: true } } } },
    },
  });
  const cards = projects.map(p => {
    const scenes = p.chapters.flatMap(c => c.scenes);
    const words = scenes.reduce((s, sc) => s + sc.wordCount, 0);
    const latest = scenes.reduce<(typeof scenes)[number] | null>((top, sc) => (!top || sc.lastEditedAt > top.lastEditedAt ? sc : top), null);
    const edited = latest && latest.lastEditedAt > p.updatedAt ? latest.lastEditedAt : p.updatedAt;
    return { ...p, words, chaptersCount: p.chapters.length, latest, edited, target: p.writingGoal?.targetWords ?? null };
  }).sort((a, b) => b.edited.getTime() - a.edited.getTime());
  const [first, ...rest] = cards;

  return (
    <main className={styles.library}>
      <header className={styles.heading}>
        <div><p>Your library</p><h1>{cards.length ? "Pick up where you left off." : "Your first story starts here."}</h1></div>
        {cards.length > 0 && <Link className={styles.primary} href="/studio/projects/new">New project</Link>}
      </header>

      {!first ? (
        <section className={styles.empty}>
          <p>Start from a blank page, upload a manuscript you already have, paste an outline, or begin with a proven structure.</p>
          <Link className={styles.primary} href="/studio/projects/new">Create your first project</Link>
        </section>
      ) : (
        <>
          <Link className={styles.feature} href={first.latest ? `/studio/projects/${first.id}/chapters/${first.latest.id}` : `/studio/projects/${first.id}/overview`}>
            <div>
              <span className={styles.type}>{typeLabel[first.projectType] ?? "Story"} · edited {ago(first.edited)}</span>
              <h2>{first.title}</h2>
              {first.logline && <p>{first.logline}</p>}
            </div>
            <dl>
              <div><dt>Words</dt><dd>{n(first.words)}</dd></div>
              <div><dt>Chapters</dt><dd>{first.chaptersCount}</dd></div>
              {first.target && <div><dt>Target</dt><dd>{Math.min(100, Math.round((first.words / first.target) * 100))}%</dd></div>}
            </dl>
            {first.target && <i className={styles.bar}><b style={{ width: `${Math.min(100, (first.words / first.target) * 100)}%` }} /></i>}
            <span className={styles.cta}>Continue writing →</span>
          </Link>
          {rest.length > 0 && (
            <ul className={styles.grid}>
              {rest.map(p => (
                <li key={p.id}>
                  <Link href={p.latest ? `/studio/projects/${p.id}/chapters/${p.latest.id}` : `/studio/projects/${p.id}/overview`}>
                    <span className={styles.type}>{typeLabel[p.projectType] ?? "Story"}</span>
                    <strong>{p.title}</strong>
                    <small>{n(p.words)} words · {p.chaptersCount} chapter{p.chaptersCount === 1 ? "" : "s"}</small>
                    <em>Edited {ago(p.edited)}</em>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
