/**
 * Turns a starting point (uploaded manuscript, pasted outline, template) into chapters and scenes.
 * Pure — no database, no I/O — so every path the new-project wizard offers is testable.
 */
import { countWords } from "@/domain/momentum";
import { normalize, splitChapters } from "@/lib/manuscript-report/analyze";

export type StartScene = { title: string; text: string; purpose: string };
export type StartChapter = { title: string; scenes: StartScene[] };

const SCENE_BREAK = /^\s*(?:\*\s*\*\s*\*|#\s*#\s*#|⁂|~{3,}|-{3,}|\*{3,}|#)\s*$/;

/** A manuscript becomes chapters (by heading) and scenes (by scene-break markers such as *** or #). */
export function structureFromManuscript(raw: string): StartChapter[] {
  return splitChapters(normalize(raw)).map(chapter => {
    const scenes: string[][] = [[]];
    for (const paragraph of chapter.text.split(/\n\s*\n/)) {
      if (SCENE_BREAK.test(paragraph)) { if (scenes[scenes.length - 1].length) scenes.push([]); continue; }
      scenes[scenes.length - 1].push(paragraph.trim());
    }
    const filled = scenes.filter(s => s.length);
    return {
      title: chapter.title,
      scenes: (filled.length ? filled : [[""]]).map((paragraphs, i) => ({ title: `Scene ${i + 1}`, text: paragraphs.join("\n\n"), purpose: "" })),
    };
  });
}

const CHAPTER_LINE = /^(?:#\s+(.+)|(?:chapter|hoofdstuk|kapitel|cap[ií]tulo|act|part|episode)\b[\s.:-]*(.*))$/i;
const SCENE_LINE = /^(?:#{2,}\s+(.+)|[-*•]\s+(.+)|\d{1,3}[.)]\s+(.+))$/;

/**
 * Headings ("# The Fall", "Chapter 3: Flight", "Act Two") start chapters. Sub-headings, bullets and
 * numbered lines become scenes, and so does any other unindented line. Indented lines are notes on the scene above.
 */
export function structureFromOutline(outline: string): StartChapter[] {
  const chapters: StartChapter[] = [];
  const current = () => chapters[chapters.length - 1] ?? (chapters.push({ title: "Chapter 1", scenes: [] }), chapters[0]);
  for (const rawLine of outline.replace(/\r/g, "").split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const chapter = line.match(CHAPTER_LINE);
    if (chapter && !/^\s/.test(rawLine)) { chapters.push({ title: (chapter[1] ?? line).trim() || line, scenes: [] }); continue; }
    const scene = line.match(SCENE_LINE);
    if (scene) { current().scenes.push({ title: (scene[1] ?? scene[2] ?? scene[3]).trim().slice(0, 120), text: "", purpose: "" }); continue; }
    const target = current();
    const last = target.scenes[target.scenes.length - 1];
    // Indented lines are notes on the scene above; anything else is a scene of its own.
    if (last && /^\s/.test(rawLine)) last.purpose = [last.purpose, line].filter(Boolean).join(" ").slice(0, 500);
    else target.scenes.push({ title: line.slice(0, 120), text: "", purpose: "" });
  }
  return chapters.map(c => ({ ...c, scenes: c.scenes.length ? c.scenes : [{ title: "Untitled scene", text: "", purpose: "" }] }));
}

const beats = (...items: [string, string][]) => items.map(([title, purpose]) => ({ title, text: "", purpose }));
export const templates = {
  "three-act": {
    label: "Three-act structure", detail: "Setup, confrontation, resolution — 12 scenes",
    build: (): StartChapter[] => [
      { title: "Act One", scenes: beats(["Ordinary world", "Show who the protagonist is and what they want before anything changes."], ["Inciting incident", "Something happens that the protagonist cannot ignore."], ["Debate", "They resist, weigh the cost, or try the easy way."], ["Point of no return", "They commit. The old life closes behind them."]) },
      { title: "Act Two", scenes: beats(["New rules", "The protagonist learns how this new situation works — often the hard way."], ["Rising pressure", "Allies and enemies take shape; every win costs something."], ["Midpoint", "A reveal or reversal that changes what the story is about."], ["Closing in", "The opposition gets stronger, inner flaws get louder."], ["All is lost", "The lowest point. The plan fails; something is lost for good."]) },
      { title: "Act Three", scenes: beats(["Realisation", "The protagonist understands what they actually need."], ["Climax", "The final confrontation, won with what they learned."], ["New normal", "Show how the world — and the protagonist — has changed."]) },
    ],
  },
  "save-the-cat": {
    label: "Save the Cat beats", detail: "Blake Snyder's 15 beats",
    build: (): StartChapter[] => [
      { title: "Act One", scenes: beats(["Opening image", "A snapshot of the protagonist's world before the story."], ["Theme stated", "Someone hints at what the protagonist must learn."], ["Setup", "Their world, their flaw, what's missing."], ["Catalyst", "The event that sets the story in motion."], ["Debate", "Should they go? What will it cost?"]) },
      { title: "Act Two A", scenes: beats(["Break into two", "They choose the new world."], ["B story", "A relationship that carries the theme."], ["Fun and games", "The promise of the premise, delivered."], ["Midpoint", "False victory or false defeat; stakes rise."]) },
      { title: "Act Two B", scenes: beats(["Bad guys close in", "External pressure and internal doubt."], ["All is lost", "The opposite of the midpoint."], ["Dark night of the soul", "They sit with the loss."]) },
      { title: "Act Three", scenes: beats(["Break into three", "The insight that shows the way."], ["Finale", "They apply the lesson and win — or lose meaningfully."], ["Final image", "The mirror of the opening image."]) },
    ],
  },
  mystery: {
    label: "Mystery", detail: "Crime, clues, suspects and the reveal — 10 scenes",
    build: (): StartChapter[] => [
      { title: "The crime", scenes: beats(["Before", "Establish the victim, the place, and what's at stake."], ["Discovery", "The crime is found. The detective is drawn in."], ["First look", "The scene, the first clue, the first lie."]) },
      { title: "The investigation", scenes: beats(["Suspects", "Introduce everyone with motive, means or opportunity."], ["Red herring", "A convincing wrong answer."], ["Second crime", "The killer acts again — the stakes become personal."], ["The clue that changes everything", "Something the reader saw earlier means something else."]) },
      { title: "The reveal", scenes: beats(["Confrontation", "The detective tests the theory."], ["Reveal", "Who, how and why — every clue fairly paid off."], ["Aftermath", "What justice costs."]) },
    ],
  },
} as const;
export type TemplateKey = keyof typeof templates;

export function summarize(structure: StartChapter[]) {
  return { chapters: structure.length, scenes: structure.reduce((s, c) => s + c.scenes.length, 0), words: structure.reduce((s, c) => s + c.scenes.reduce((w, sc) => w + countWords(sc.text), 0), 0) };
}

export const MAX_START_WORDS = 400_000;
