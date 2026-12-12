import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/session";
import { requireProjectAccess } from "@/server/authorization";
import { loadMomentum } from "@/server/momentum";
import { ExportPanel } from "@/components/project-home/ExportPanel";
import styles from "@/components/project-home/ProjectHome.module.css";

export const dynamic = "force-dynamic";
const n = (v: number) => v.toLocaleString("en-US");
const typeLabel: Record<string, string> = { NOVEL: "Novel", SCREENPLAY: "Screenplay", WEBTOON: "Webtoon", SERIAL_FICTION: "Series", COMIC: "Comic", NARRATIVE_DESIGN: "Game narrative" };

export default async function Overview({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const user = await requireUser();
  try { await requireProjectAccess(user.id, projectId); } catch { notFound(); }
  const [project, momentum] = await Promise.all([
    prisma.series.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true, title: true, logline: true, premise: true, projectType: true,
        _count: { select: { characters: { where: { deletedAt: null } }, locations: { where: { deletedAt: null } }, storyObjects: { where: { deletedAt: null } } } },
        chapters: { where: { deletedAt: null }, orderBy: [{ position: "asc" }, { number: "asc" }], select: { id: true, title: true, scenes: { where: { deletedAt: null }, orderBy: { position: "asc" }, select: { id: true, title: true, purpose: true, wordCount: true, lastEditedAt: true } } } },
      },
    }),
    loadMomentum(projectId),
  ]);
  if (!project) notFound();
  const scenes = project.chapters.flatMap(c => c.scenes);
  const latest = scenes.reduce<(typeof scenes)[number] | null>((top, s) => (!top || s.lastEditedAt > top.lastEditedAt ? s : top), null);
  const base = `/studio/projects/${project.id}`;
  const today = momentum.summary.today.words;
  const largest = Math.max(1, ...project.chapters.map(c => c.scenes.reduce((s, sc) => s + sc.wordCount, 0)));

  return (
    <main className={`studio-content ${styles.home}`}>
      <section className={styles.hero}>
        <div>
          <p className={styles.meta}>{typeLabel[project.projectType] ?? "Story"}</p>
          <h1>{project.title}</h1>
          {project.logline ? <p className={styles.logline}>{project.logline}</p> : <Link className={styles.addLogline} href={`${base}/settings`}>Add a one-line pitch</Link>}
        </div>
        <div className={styles.heroActions}>
          {latest && <Link className="m-btn" href={`${base}/chapters/${latest.id}`}>Continue writing</Link>}
          <Link className="m-btn-quiet" href={`${base}/settings`}>Edit details</Link>
        </div>
      </section>

      <section className={styles.stats} aria-label="At a glance">
        <Link href={`${base}/progress`}><span>Words</span><strong>{n(momentum.total)}</strong><small>{momentum.goal.targetWords ? `${momentum.summary.percent}% of ${n(momentum.goal.targetWords)}` : "Set a target"}</small></Link>
        <Link href={`${base}/progress`} data-today={today > 0 || undefined}><span>Today</span><strong>{today > 0 ? `+${n(today)}` : n(today)}</strong><small>{momentum.summary.currentStreak > 0 ? `${momentum.summary.currentStreak}-day streak` : "Start a streak"}</small></Link>
        <Link href={`${base}/plan`}><span>Chapters</span><strong>{project.chapters.length}</strong><small>{scenes.length} scene{scenes.length === 1 ? "" : "s"}</small></Link>
        <Link href={`${base}/characters`}><span>Story world</span><strong>{project._count.characters + project._count.locations + project._count.storyObjects}</strong><small>{project._count.characters} {project._count.characters === 1 ? "person" : "people"}, {project._count.locations} {project._count.locations === 1 ? "place" : "places"}</small></Link>
      </section>

      <div className={styles.columns}>
        <section className={styles.panel} aria-labelledby="chapters-heading">
          <header><h2 id="chapters-heading">Chapters</h2><Link href={`${base}/plan`}>Open plan</Link></header>
          <ol className={styles.chapters}>
            {project.chapters.map((chapter, i) => {
              const words = chapter.scenes.reduce((s, sc) => s + sc.wordCount, 0);
              const first = chapter.scenes[0];
              return (
                <li key={chapter.id}>
                  <Link href={first ? `${base}/chapters/${first.id}` : `${base}/plan`}>
                    <span className={styles.index}>{i + 1}</span>
                    <span className={styles.chapterText}><strong>{chapter.title}</strong><small>{chapter.scenes.length} scene{chapter.scenes.length === 1 ? "" : "s"}{first?.purpose ? ` · ${first.purpose}` : ""}</small></span>
                    <i aria-hidden><b style={{ width: `${(words / largest) * 100}%` }} /></i>
                    <em>{n(words)}</em>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
        <div className={styles.side}>
          <ExportPanel projectId={project.id} empty={momentum.total === 0} />
          <section className={styles.panel}>
            <header><h2>More</h2></header>
            <ul className={styles.links}>
              <li><Link href={`${base}/progress`}>Goals & progress</Link></li>
              <li><Link href={`${base}/characters`}>Characters</Link></li>
              <li><Link href={`${base}/timeline`}>Timeline</Link></li>
              <li><Link href="/manuscript-report">Get a manuscript report</Link></li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
