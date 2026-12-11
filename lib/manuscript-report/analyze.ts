/**
 * Deterministic manuscript diagnostics — instant, free, no AI. This is the teaser that sells the
 * full report, so every number must be explainable and every flag must point at real text.
 */
import { countWords } from "@/domain/momentum";

export const genres = {
  literary: { label: "Literary / upmarket", range: [80_000, 100_000] },
  commercial: { label: "Commercial / book club", range: [80_000, 100_000] },
  romance: { label: "Romance", range: [70_000, 100_000] },
  fantasy: { label: "Fantasy", range: [90_000, 120_000] },
  scifi: { label: "Science fiction", range: [90_000, 120_000] },
  thriller: { label: "Thriller / suspense", range: [70_000, 100_000] },
  mystery: { label: "Mystery / crime", range: [70_000, 90_000] },
  horror: { label: "Horror", range: [70_000, 90_000] },
  historical: { label: "Historical", range: [90_000, 110_000] },
  ya: { label: "Young adult", range: [60_000, 90_000] },
  mg: { label: "Middle grade", range: [30_000, 55_000] },
  memoir: { label: "Memoir", range: [70_000, 90_000] },
} as const;
export type GenreKey = keyof typeof genres;

export type Chapter = { index: number; title: string; text: string; words: number };
export type Flag = { kind: string; severity: "high" | "medium" | "low"; title: string; detail: string; examples: string[] };
export type ChapterStats = { index: number; title: string; words: number; dialogueShare: number; avgSentence: number };
export type ManuscriptStats = {
  language: "en" | "nl" | "de" | "es" | "pt" | "other";
  words: number;
  chapters: ChapterStats[];
  dialogueShare: number;
  avgSentence: number;
  readingMinutes: number;
  genre: { key: GenreKey; label: string; range: readonly [number, number]; verdict: "short" | "in-range" | "long" };
  crutchWords: { word: string; count: number; per1000: number }[];
  echoes: { phrase: string; count: number }[];
  flags: Flag[];
};

// Keyword headings need a number after the keyword ("Chapter 12", "Part Two", "Hoofdstuk drie: De sleutel"),
// so prose like "Part of her wanted to stay" is never mistaken for a heading.
const NUMBER = "(?:\\d{1,3}|[IVXLC]{1,7}|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thir|fif|twen|for|een|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf|twin|eins|zwei|vier|fünf|sechs|sieben|neun|zehn|zwölf|zwan|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|vein|um|dois|três|quatro|sete|oito|nove|dez)[\\p{L}-]*)";
const CHAPTER_HEADING = new RegExp(`^(?:#{1,3}\\s+.+|(?:chapter|hoofdstuk|kapitel|cap[ií]tulo|part|deel|teil|parte)\\s+${NUMBER}(?:\\s*[:.\\-–—]\\s*[^\\n]{1,80}|\\s*)|(?:prologue|epilogue|proloog|epiloog|prolog|epilog|pr[oó]logo|ep[ií]logo)(?![\\p{L}])[^\\n]{0,80}|(?:\\d{1,3}|[IVXLC]{1,7})\\.?)$`, "iu");
const MAX_CHUNK = 8_000;

export function normalize(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Splits on recognisable chapter headings; falls back to ~4,000-word parts at paragraph breaks. */
export function splitChapters(raw: string): Chapter[] {
  const text = normalize(raw);
  const lines = text.split("\n");
  const marks: { line: number; title: string }[] = [];
  lines.forEach((line, i) => {
    const t = line.trim();
    const isolated = (i === 0 || lines[i - 1].trim() === "") && (i === lines.length - 1 || lines[i + 1].trim() === "" || t.length < 60);
    if (t && t.length <= 90 && isolated && CHAPTER_HEADING.test(t)) marks.push({ line: i, title: t.replace(/^#+\s*/, "") });
  });
  let chapters: Omit<Chapter, "index">[] = [];
  if (marks.length >= 2) {
    const preface = lines.slice(0, marks[0].line).join("\n").trim();
    // A long preface is its own section; a short one (epigraph, cold open) belongs to the first chapter.
    const longPreface = countWords(preface) > 150;
    if (longPreface) chapters.push({ title: "Opening", text: preface, words: countWords(preface) });
    marks.forEach((m, k) => {
      let body = lines.slice(m.line + 1, k + 1 < marks.length ? marks[k + 1].line : lines.length).join("\n").trim();
      if (k === 0 && preface && !longPreface) body = `${preface}\n\n${body}`;
      chapters.push({ title: m.title, text: body, words: countWords(body) });
    });
    chapters = chapters.filter(c => c.words > 0);
  }
  if (chapters.length < 2) {
    const paragraphs = text.split(/\n\s*\n/);
    let current: string[] = [], words = 0;
    const flush = () => { if (current.length) { const body = current.join("\n\n"); chapters.push({ title: `Part ${chapters.length + 1}`, text: body, words: countWords(body) }); current = []; words = 0; } };
    chapters = [];
    for (const p of paragraphs) { current.push(p); words += countWords(p); if (words >= 4_000) flush(); }
    flush();
  }
  return chapters.map((c, index) => ({ ...c, index }));
}

/** Splits oversized chapters so each AI call stays focused. */
export function chunkChapter(chapter: Chapter): string[] {
  if (chapter.words <= MAX_CHUNK) return [chapter.text];
  const parts: string[] = [];
  let current: string[] = [], words = 0;
  for (const p of chapter.text.split(/\n\s*\n/)) {
    const w = countWords(p);
    if (words + w > MAX_CHUNK && current.length) { parts.push(current.join("\n\n")); current = []; words = 0; }
    current.push(p); words += w;
  }
  if (current.length) parts.push(current.join("\n\n"));
  return parts;
}

const STOPWORDS: Record<Exclude<ManuscriptStats["language"], "other">, string[]> = {
  en: ["the", "and", "was", "that", "she", "he", "his", "her", "with", "you", "had", "for", "they", "not", "but", "were"],
  nl: ["de", "het", "een", "en", "van", "dat", "zij", "hij", "niet", "was", "met", "maar", "zijn", "haar", "ik"],
  de: ["der", "die", "das", "und", "nicht", "ist", "war", "sie", "ich", "mit", "ein", "eine", "auf", "sich", "dass"],
  es: ["el", "la", "que", "los", "las", "con", "una", "por", "para", "pero", "como", "estaba", "su", "se", "del"],
  pt: ["o", "a", "que", "os", "as", "com", "uma", "por", "para", "mas", "como", "estava", "não", "se", "do"],
};

export function detectLanguage(text: string): ManuscriptStats["language"] {
  const sample = text.slice(0, 40_000).toLowerCase().match(/\p{L}+/gu) ?? [];
  const counts = new Map(sample.map(w => [w, 0]));
  for (const w of sample) counts.set(w, (counts.get(w) ?? 0) + 1);
  let best: ManuscriptStats["language"] = "other", score = 0;
  for (const [lang, words] of Object.entries(STOPWORDS) as [Exclude<ManuscriptStats["language"], "other">, string[]][]) {
    const s = words.reduce((sum, w) => sum + (counts.get(w) ?? 0), 0);
    if (s > score) { score = s; best = lang; }
  }
  return sample.length && score / sample.length > 0.08 ? best : "other";
}

const DIALOGUE = /“[^”]*”|"[^"\n]*"|„[^“”]*[“”]|«[^»]*»|^\s*[—–]\s?.*$/gmu;
export function dialogueShare(text: string): number {
  const total = countWords(text);
  if (!total) return 0;
  const spoken = (text.match(DIALOGUE) ?? []).reduce((sum, d) => sum + countWords(d), 0);
  return Math.min(1, spoken / total);
}

export function sentences(text: string): string[] {
  return text.replace(/\n+/g, " ").split(/(?<=[.!?…])["”»’]?\s+(?=["“«„'‘]?[\p{Lu}\d])/u).map(s => s.trim()).filter(s => countWords(s) > 0);
}

const CRUTCH: Record<string, number> = { // flagged above this many per 1,000 words (English)
  just: 2.5, really: 1.2, very: 1.5, suddenly: 0.5, "started to": 0.5, "began to": 0.6, seemed: 1.2, almost: 1, slightly: 0.8,
  nodded: 0.6, smiled: 0.9, sighed: 0.4, shrugged: 0.4, glanced: 0.6, realized: 0.5, noticed: 0.6, felt: 2.5, "could see": 0.4, "could hear": 0.4,
};
const FILTER_WORDS = ["felt", "saw", "heard", "noticed", "realized", "wondered", "watched", "seemed", "could see", "could hear"];

function countPhrase(lower: string, phrase: string) {
  return (lower.match(new RegExp(`\\b${phrase.replace(/ /g, "\\s+")}\\b`, "g")) ?? []).length;
}

function contextFor(text: string, phrase: string, limit = 2): string[] {
  const out: string[] = [];
  const re = new RegExp(`[^.!?\\n]{0,80}\\b${phrase.replace(/ /g, "\\s+")}\\b[^.!?\\n]{0,80}[.!?]?`, "gi");
  for (const m of text.matchAll(re)) { out.push(m[0].trim()); if (out.length >= limit) break; }
  return out;
}

const ECHO_STOP = new Set([...Object.values(STOPWORDS).flat(), "a", "an", "of", "to", "in", "it", "on", "at", "as", "is", "be", "i", "me", "my", "him", "them", "this", "there", "from", "into", "out", "up", "down", "back", "be", "been", "would", "could", "have", "said"]);
/**
 * Repeated phrases (with at least two content words) — the echoes readers notice and writers don't.
 * Windows never cross a sentence end, and overlapping windows of one repeated passage are merged
 * into the longest phrase that repeats about as often.
 */
export function echoes(text: string, min = 4, limit = 8) {
  const runs = text.toLowerCase().split(/[.!?…;:\n]+/).map(s => s.match(/[\p{L}\p{N}']+/gu) ?? []).filter(r => r.length >= 4);
  const counts = new Map<string, number>();
  const firstSeen = new Map<string, [number, number]>();
  runs.forEach((run, r) => {
    for (let i = 0; i + 4 <= run.length; i++) {
      const gram = run.slice(i, i + 4);
      if (gram.filter(w => !ECHO_STOP.has(w) && w.length > 2).length < 2) continue;
      const key = gram.join(" ");
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!firstSeen.has(key)) firstSeen.set(key, [r, i]);
    }
  });
  const top = [...counts].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1]);
  const picked: { phrase: string; count: number }[] = [];
  for (const [gram, count] of top) {
    if (picked.some(p => p.phrase.includes(gram))) continue;
    const [r, i] = firstSeen.get(gram)!;
    const run = runs[r];
    const repeats = (a: number) => a >= 0 && a + 4 <= run.length && (counts.get(run.slice(a, a + 4).join(" ")) ?? 0) >= count * 0.8;
    let left = i, right = i;
    while (repeats(left - 1)) left--;
    while (repeats(right + 1)) right++;
    const phrase = run.slice(left, Math.min(right + 4, left + 12)).join(" ");
    picked.push({ phrase, count });
    if (picked.length >= limit) break;
  }
  return picked;
}

const OPENING_CLICHES: [RegExp, string][] = [
  [/\b(alarm|woke|wake up|waking|opened (?:my|her|his) eyes)\b/i, "opens with a character waking up"],
  [/\b(dream|dreamt|dreamed|nightmare)\b/i, "opens in a dream"],
  [/\b(rain|sun rose|sunrise|weather|wind howled|storm|clouds)\b/i, "opens with weather"],
  [/\b(mirror|reflection)\b/i, "opens with a mirror description"],
];

export function analyze(raw: string, genre: GenreKey): { chapters: Chapter[]; stats: ManuscriptStats } {
  const text = normalize(raw);
  const chapters = splitChapters(text);
  const words = countWords(text);
  const language = detectLanguage(text);
  const allSentences = sentences(text);
  const avgSentence = allSentences.length ? words / allSentences.length : 0;
  const chapterStats: ChapterStats[] = chapters.map(c => {
    const s = sentences(c.text);
    return { index: c.index, title: c.title, words: c.words, dialogueShare: dialogueShare(c.text), avgSentence: s.length ? c.words / s.length : 0 };
  });
  const lower = text.toLowerCase();
  const g = genres[genre] ?? genres.commercial;
  const flags: Flag[] = [];

  // Length vs genre
  const verdict = words < g.range[0] ? "short" : words > g.range[1] ? "long" : "in-range";
  if (verdict !== "in-range" && words > 15_000) {
    const off = verdict === "short" ? g.range[0] - words : words - g.range[1];
    const sev = off / g.range[0] > 0.2 ? "high" : "medium";
    flags.push({ kind: "length", severity: sev, title: verdict === "short" ? `${off.toLocaleString("en-US")} words under the usual ${g.label.toLowerCase()} range` : `${off.toLocaleString("en-US")} words over the usual ${g.label.toLowerCase()} range`, detail: verdict === "long" ? "Long debuts are a common reason for a quick pass: they cost more to print and signal a draft that hasn't been cut. Look first at repeated beats and scenes without a turn." : "Short manuscripts often read as underdeveloped. Check whether subplots or secondary characters end before they pay off.", examples: [] });
  }

  // Chapter balance
  if (chapters.length >= 4) {
    const lens = chapters.map(c => c.words).sort((a, b) => a - b);
    const median = lens[Math.floor(lens.length / 2)];
    const outliers = chapterStats.filter(c => c.words > median * 2.2 || c.words < median * 0.3);
    if (outliers.length) flags.push({ kind: "balance", severity: outliers.length > chapters.length / 4 ? "medium" : "low", title: `${outliers.length} chapter${outliers.length === 1 ? "" : "s"} far off your typical length`, detail: `Your median chapter runs ${median.toLocaleString("en-US")} words. Big swings change the reading rhythm — fine when deliberate, costly when not.`, examples: outliers.slice(0, 4).map(c => `${c.title}: ${c.words.toLocaleString("en-US")} words`) });
  }

  // Dialogue balance per chapter
  const silent = chapterStats.filter(c => c.words > 1500 && c.dialogueShare < 0.04);
  if (silent.length >= Math.max(2, chapters.length / 5)) flags.push({ kind: "dialogue", severity: "low", title: `${silent.length} chapters with almost no dialogue`, detail: "Long stretches without a voice on the page can feel like summary. Check whether a key exchange is being reported instead of dramatised.", examples: silent.slice(0, 4).map(c => c.title) });

  // Sentence length
  const marathon = allSentences.filter(s => countWords(s) > 55);
  if (marathon.length > Math.max(5, allSentences.length * 0.01)) flags.push({ kind: "sentences", severity: "low", title: `${marathon.length} sentences over 55 words`, detail: "Long sentences can be a strength. In bulk they bury the action — especially in fight, chase and argument scenes.", examples: marathon.slice(0, 2).map(s => s.length > 220 ? `${s.slice(0, 220)}…` : s) });

  // English-only prose checks
  const crutchWords: ManuscriptStats["crutchWords"] = [];
  if (language === "en" && words > 2000) {
    for (const [word, threshold] of Object.entries(CRUTCH)) {
      const count = countPhrase(lower, word);
      const per1000 = (count / words) * 1000;
      if (per1000 > threshold) crutchWords.push({ word, count, per1000: Math.round(per1000 * 10) / 10 });
    }
    crutchWords.sort((a, b) => b.per1000 - a.per1000);
    if (crutchWords.length) flags.push({ kind: "crutch", severity: crutchWords.length > 5 ? "medium" : "low", title: `${crutchWords.length} overused word${crutchWords.length === 1 ? "" : "s"}`, detail: `Above the usual rate in edited fiction: ${crutchWords.slice(0, 5).map(c => `“${c.word}” ×${c.count}`).join(", ")}. Agents read the first pages fast; these are what make prose feel unedited.`, examples: contextFor(text, crutchWords[0].word) });
    const filterCount = FILTER_WORDS.reduce((s, w) => s + countPhrase(lower, w), 0);
    if ((filterCount / words) * 1000 > 6) flags.push({ kind: "filter", severity: "medium", title: `Filter words: ${filterCount.toLocaleString("en-US")} uses`, detail: "“She felt”, “he saw”, “she noticed” put a pane of glass between reader and character. Cutting most of them is one of the fastest line-level upgrades there is.", examples: contextFor(text, "felt") });
    const adverbs = (text.match(/\b\w{3,}ly\b/gi) ?? []).filter(w => !/^(only|really|family|early|likely|reply|supply|holy|ugly|lonely|lovely|friendly|daily|belly|jelly|fly|rally|ally|july|emily|lily|molly|holly|sally|kelly|italy|apply|imply|silly|bully|hilly|chilly|curly|elderly|assembly|anomaly|monopoly|melancholy|ugly)$/i.test(w)).length;
    if ((adverbs / words) * 1000 > 12) flags.push({ kind: "adverbs", severity: "low", title: `Heavy -ly adverb use (${adverbs.toLocaleString("en-US")})`, detail: "Not a sin on its own — but at this rate verbs are probably doing less work than they could.", examples: contextFor(text, "(?:quickly|slowly|softly|quietly|suddenly|angrily)") });
  }

  // Echoes
  const echoList = echoes(text, words > 40_000 ? 5 : 4);
  if (echoList.length) flags.push({ kind: "echoes", severity: echoList[0].count >= 8 ? "medium" : "low", title: `${echoList.length} repeated phrase${echoList.length === 1 ? "" : "s"}`, detail: "Phrases that recur across the book. Readers notice them by the third time.", examples: echoList.slice(0, 4).map(e => `“${e.phrase}” ×${e.count}`) });

  // Opening
  const opening = (chapters[0]?.text ?? text).split(/\s+/).slice(0, 250).join(" ");
  const openingHits = OPENING_CLICHES.filter(([re]) => re.test(opening)).map(([, label]) => label);
  if (openingHits.length) flags.push({ kind: "opening", severity: "high", title: `Your first page ${openingHits[0]}`, detail: "Agents and editors list this among the openings they see most. It may work — but it has to be far better than average to survive the first page.", examples: [sentences(opening).slice(0, 2).join(" ").slice(0, 300)] });

  const order = { high: 0, medium: 1, low: 2 };
  flags.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    chapters,
    stats: {
      language, words, chapters: chapterStats,
      dialogueShare: dialogueShare(text), avgSentence: Math.round(avgSentence * 10) / 10,
      readingMinutes: Math.round(words / 250),
      genre: { key: genre, label: g.label, range: g.range, verdict },
      crutchWords: crutchWords.slice(0, 10), echoes: echoList, flags,
    },
  };
}

/** Quotes from the model only survive if they actually occur in the manuscript. */
export function quoteExists(haystackNormalized: string, quote: string): boolean {
  const q = squash(quote).replace(/^[.…\s]+|[.…\s]+$/g, "");
  if (q.length < 8) return false;
  return haystackNormalized.includes(q);
}
export function squash(s: string) {
  return s.toLowerCase().replace(/[“”„«»"]/g, '"').replace(/[‘’`]/g, "'").replace(/[—–]/g, "-").replace(/\s+/g, " ").trim();
}
