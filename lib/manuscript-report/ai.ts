/**
 * Full manuscript report: map each chapter (chunk) to structured notes, then reduce into one
 * editorial report. Every quote is checked against the manuscript; unverifiable quotes are dropped.
 */
import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { chunkChapter, quoteExists, squash, type Chapter, type ManuscriptStats } from "./analyze";

const quoted = z.string().describe("Exact words copied from the manuscript, 8–30 words. Never paraphrase.");

export const chapterNotesSchema = z.object({
  summary: z.string().describe("What happens, in 2–4 plain sentences."),
  pov: z.string().describe("Point-of-view character(s) and person, e.g. 'Lena, close third'."),
  tense: z.enum(["past", "present", "mixed"]),
  tension: z.number().int().min(1).max(10).describe("How much the reader needs to turn the page at the end of this section."),
  characters: z.array(z.object({ name: z.string(), doing: z.string().describe("Their role or change in this section.") })).max(12),
  facts: z.array(z.object({ subject: z.string().describe("Person, place or object."), fact: z.string().describe("A checkable detail: age, eye colour, date, distance, who knows what, where an object is."), quote: quoted })).max(20),
  setups: z.array(z.object({ setup: z.string().describe("A question, promise, Chekhov's gun or mystery the reader will expect paid off."), quote: quoted })).max(8),
  payoffs: z.array(z.object({ payoff: z.string(), resolves: z.string().describe("Which earlier setup this answers.") })).max(8),
  issues: z.array(z.object({ type: z.enum(["pov", "tense", "logic", "clarity", "pacing"]), note: z.string(), quote: quoted })).max(6),
});
export type ChapterNotes = z.infer<typeof chapterNotesSchema> & { chapter: number; title: string };

export const reportSchema = z.object({
  verdict: z.string().describe("Two short paragraphs. Honest, specific to this book, no flattery, no generic advice."),
  strengths: z.array(z.object({ title: z.string(), detail: z.string() })).min(2).max(4),
  priorities: z.array(z.object({ title: z.string(), why: z.string(), where: z.string().describe("Chapter titles where it shows."), fix: z.string().describe("A concrete revision move.") })).min(3).max(6),
  continuity: z.array(z.object({ issue: z.string(), first: z.object({ chapter: z.string(), quote: quoted }), second: z.object({ chapter: z.string(), quote: quoted }), suggestion: z.string() })).max(12),
  characters: z.array(z.object({ name: z.string(), role: z.string(), arc: z.string().describe("Start → end, in one line."), concern: z.string().describe("Where the arc is thin, stalls, or changes without cause. Empty if sound.") })).max(10),
  unresolved: z.array(z.object({ setup: z.string(), chapter: z.string(), note: z.string() })).max(10),
  pacing: z.array(z.object({ chapter: z.string(), note: z.string() })).max(8).describe("Only chapters that need attention."),
  opening: z.object({ hook: z.number().int().min(1).max(10), assessment: z.string(), suggestion: z.string() }),
  synopsis: z.string().describe("A one-page submission synopsis, present tense, third person, reveals the ending, 400–550 words."),
  blurb: z.string().describe("Back-cover copy, 120–180 words, does not reveal the ending."),
  queryLetter: z.string().describe("A query letter draft, 250–330 words: hook, story paragraph, stakes, [TITLE], word count, genre, and a [BIO] placeholder. No invented comparison titles: write [COMP TITLES] instead."),
});
export type Report = z.infer<typeof reportSchema>;

const MAP_SYSTEM = `You are a senior developmental editor reading one section of a novel manuscript.
Record only what is on the page. Quotes must be copied exactly, character for character, from the text you are given.
Facts are the details a continuity editor tracks: names, ages, physical traits, dates, times, distances, who knows what, where objects are.
Flag POV or tense slips only with the exact sentence where they happen. Write in the manuscript's language.`;

const REDUCE_SYSTEM = `You are a senior developmental editor writing a paid manuscript assessment for the author.
You have chapter-by-chapter notes and statistics; you did not see the prose itself, so quote only quotes present in the notes.
Be direct and specific. Name chapters. No praise you cannot point to. No generic writing advice.
Continuity issues must compare two facts that genuinely contradict each other, each with its exact quote from the notes.
Write the report in the manuscript's language; keep the JSON keys in English.`;

function client() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not configured");
  return createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

export async function mapChapters(chapters: Chapter[], onProgress: (done: number, total: number) => Promise<void>): Promise<ChapterNotes[]> {
  const openai = client();
  const model = openai(process.env.OPENAI_REPORT_MAP_MODEL ?? "gpt-4.1-mini");
  const jobs = chapters.flatMap(c => chunkChapter(c).map((text, part, all) => ({ c, text, label: all.length > 1 ? `${c.title} (part ${part + 1}/${all.length})` : c.title })));
  let done = 0;
  return pool(jobs, 6, async job => {
    const { object } = await generateObject({ model, schema: chapterNotesSchema, system: MAP_SYSTEM, prompt: `Section: ${job.label}\n\n${job.text}`, maxRetries: 2 });
    const haystack = squash(job.text);
    const verified: ChapterNotes = {
      ...object, chapter: job.c.index, title: job.label,
      facts: object.facts.filter(f => quoteExists(haystack, f.quote)),
      setups: object.setups.filter(s => quoteExists(haystack, s.quote)),
      issues: object.issues.filter(s => quoteExists(haystack, s.quote)),
    };
    await onProgress(++done, jobs.length);
    return verified;
  });
}

export async function reduceReport(notes: ChapterNotes[], stats: ManuscriptStats, meta: { title: string; genreLabel: string }, manuscript: string): Promise<Report> {
  const openai = client();
  const model = openai(process.env.OPENAI_REPORT_MODEL ?? "gpt-4.1");
  const factsBySubject = new Map<string, { chapter: string; fact: string; quote: string }[]>();
  for (const n of notes) for (const f of n.facts) {
    const key = f.subject.toLowerCase().trim();
    factsBySubject.set(key, [...(factsBySubject.get(key) ?? []), { chapter: n.title, fact: f.fact, quote: f.quote }]);
  }
  const input = {
    title: meta.title, genre: meta.genreLabel, words: stats.words, chapters: stats.chapters.length, dialogueShare: Math.round(stats.dialogueShare * 100),
    chapterNotes: notes.map(n => ({ chapter: n.title, summary: n.summary, pov: n.pov, tense: n.tense, tension: n.tension, characters: n.characters, setups: n.setups, payoffs: n.payoffs, issues: n.issues })),
    trackedFacts: Object.fromEntries([...factsBySubject].filter(([, list]) => list.length > 1)),
    openingText: manuscript.slice(0, 2500),
  };
  const { object } = await generateObject({ model, schema: reportSchema, system: REDUCE_SYSTEM, prompt: JSON.stringify(input), maxRetries: 2 });
  const haystack = squash(manuscript);
  return { ...object, continuity: object.continuity.filter(c => quoteExists(haystack, c.first.quote) && quoteExists(haystack, c.second.quote)) };
}
