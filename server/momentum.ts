import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { addDays, countWords, dayKey, summarize, type DayKey, type MomentumGoal } from "@/domain/momentum";

type Tx = Prisma.TransactionClient;

// Scenes that make up the manuscript: live scene, live chapter, not archived. Branch overrides never count.
const manuscriptScenes = (seriesId: string): Prisma.SceneWhereInput => ({ deletedAt: null, status: { not: "ARCHIVED" }, chapter: { seriesId, deletedAt: null } });
const asDate = (day: DayKey) => new Date(`${day}T00:00:00.000Z`);
const asKey = (date: Date) => date.toISOString().slice(0, 10);

async function writerTimeZone(db: Tx | typeof prisma, seriesId: string) {
  const goal = await db.writingGoal.findUnique({ where: { seriesId }, select: { timezone: true } });
  return goal?.timezone ?? "UTC";
}

async function manuscriptTotal(db: Tx | typeof prisma, seriesId: string) {
  const sum = await db.scene.aggregate({ where: manuscriptScenes(seriesId), _sum: { wordCount: true } });
  return sum._sum.wordCount ?? 0;
}

/**
 * Upserts today's snapshot. When the project has no history yet, a baseline for yesterday is written
 * first so the words of this first save are credited to today instead of disappearing into the baseline.
 */
async function writeSnapshot(db: Tx, seriesId: string, totalWords: number, totalBeforeChange: number) {
  const today = dayKey(new Date(), await writerTimeZone(db, seriesId));
  const existing = await db.wordCountSnapshot.count({ where: { seriesId } });
  if (existing === 0) await db.wordCountSnapshot.create({ data: { seriesId, day: asDate(addDays(today, -1)), totalWords: totalBeforeChange } });
  await db.wordCountSnapshot.upsert({ where: { seriesId_day: { seriesId, day: asDate(today) } }, create: { seriesId, day: asDate(today), totalWords }, update: { totalWords } });
}

/** Call inside the transaction that has just written a scene's manuscript text. */
export async function recordSceneWords(tx: Tx, input: { sceneId: string; previousText: string; text: string }) {
  const scene = await tx.scene.findUnique({ where: { id: input.sceneId }, select: { status: true, deletedAt: true, chapter: { select: { seriesId: true, deletedAt: true } } } });
  if (!scene) return;
  const words = countWords(input.text);
  await tx.scene.update({ where: { id: input.sceneId }, data: { wordCount: words } });
  if (scene.deletedAt || scene.chapter.deletedAt || scene.status === "ARCHIVED") return;
  const total = await manuscriptTotal(tx, scene.chapter.seriesId);
  await writeSnapshot(tx, scene.chapter.seriesId, total, total - words + countWords(input.previousText));
}

/**
 * Brings every scene's stored word count in line with its text (other write paths — imports, Google sync,
 * merges — may not maintain it) and refreshes today's snapshot. Run when progress is viewed.
 */
export async function reconcileProjectWords(seriesId: string) {
  const scenes = await prisma.scene.findMany({ where: { chapter: { seriesId } }, select: { id: true, manuscriptText: true, wordCount: true } });
  const stale = scenes.map(s => ({ id: s.id, words: countWords(s.manuscriptText), stored: s.wordCount })).filter(s => s.words !== s.stored);
  await prisma.$transaction(async tx => {
    for (const s of stale) await tx.scene.update({ where: { id: s.id }, data: { wordCount: s.words } });
    const total = await manuscriptTotal(tx, seriesId);
    const today = dayKey(new Date(), await writerTimeZone(tx, seriesId));
    // Without history, yesterday gets today's total as a baseline: words already on the page were not
    // written today, but anything added from now on is.
    if ((await tx.wordCountSnapshot.count({ where: { seriesId } })) === 0) await tx.wordCountSnapshot.create({ data: { seriesId, day: asDate(addDays(today, -1)), totalWords: total } });
    await tx.wordCountSnapshot.upsert({ where: { seriesId_day: { seriesId, day: asDate(today) } }, create: { seriesId, day: asDate(today), totalWords: total }, update: { totalWords: total } });
  });
}

export async function loadMomentum(seriesId: string) {
  await reconcileProjectWords(seriesId);
  const [goalRecord, snapshots, total, chapters] = await Promise.all([
    prisma.writingGoal.findUnique({ where: { seriesId } }),
    prisma.wordCountSnapshot.findMany({ where: { seriesId, day: { gte: new Date(Date.now() - 400 * 86_400_000) } }, orderBy: { day: "asc" }, select: { day: true, totalWords: true } }),
    manuscriptTotal(prisma, seriesId),
    prisma.chapter.findMany({ where: { seriesId, deletedAt: null }, orderBy: [{ position: "asc" }, { number: "asc" }], select: { id: true, title: true, scenes: { where: { deletedAt: null, status: { not: "ARCHIVED" } }, select: { wordCount: true } } } }),
  ]);
  const timezone = goalRecord?.timezone ?? "UTC";
  const goal: MomentumGoal = {
    targetWords: goalRecord?.targetWords ?? null,
    dailyWords: goalRecord?.dailyWords ?? null,
    deadline: goalRecord?.deadline ? asKey(goalRecord.deadline) : null,
    restDays: goalRecord?.restDays ?? [],
  };
  const today = dayKey(new Date(), timezone);
  return {
    goal, timezone, today, total,
    summary: summarize(snapshots.map(s => ({ day: asKey(s.day), totalWords: s.totalWords })), total, goal, today),
    chapters: chapters.map(c => ({ id: c.id, title: c.title, words: c.scenes.reduce((sum, s) => sum + s.wordCount, 0) })),
  };
}
export type MomentumView = Awaited<ReturnType<typeof loadMomentum>>;
