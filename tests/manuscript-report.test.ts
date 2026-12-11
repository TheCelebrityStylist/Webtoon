import { describe, expect, it } from "vitest";
import { analyze, chunkChapter, detectLanguage, dialogueShare, echoes, quoteExists, splitChapters, squash } from "@/lib/manuscript-report/analyze";

const para = (seed: string, words = 120) => Array.from({ length: words }, (_, i) => (i % 17 === 16 ? `${seed}.` : i % 5 === 0 ? "the" : `${seed}${i % 13}`)).join(" ");
const chapter = (title: string, paragraphs: number, seed = "word") => `${title}\n\n${Array.from({ length: paragraphs }, () => para(seed)).join("\n\n")}`;

describe("splitChapters", () => {
  it("splits on common heading styles", () => {
    const text = [chapter("Chapter 1", 3), chapter("CHAPTER TWO", 3), chapter("# The Archive", 3), chapter("Epilogue", 2)].join("\n\n");
    const chapters = splitChapters(text);
    expect(chapters.map(c => c.title)).toEqual(["Chapter 1", "CHAPTER TWO", "The Archive", "Epilogue"]);
    expect(chapters[0].words).toBe(360);
  });
  it("recognises Dutch and bare-number headings", () => {
    expect(splitChapters([chapter("Hoofdstuk 1", 2), chapter("Hoofdstuk 2", 2)].join("\n\n")).length).toBe(2);
    expect(splitChapters([chapter("1", 2), chapter("2", 2), chapter("3", 2)].join("\n\n")).map(c => c.title)).toEqual(["1", "2", "3"]);
  });
  it("does not treat a sentence that starts with 'Part' as a heading", () => {
    const text = `Chapter 1\n\n${para("a")}\n\nPart of her wanted to stay, but the train was already moving and she knew it.\n\n${para("b")}\n\nChapter 2\n\n${para("c")}`;
    expect(splitChapters(text).map(c => c.title)).toEqual(["Chapter 1", "Chapter 2"]);
  });
  it("falls back to ~4,000-word parts when there are no headings", () => {
    const text = Array.from({ length: 80 }, () => para("x")).join("\n\n"); // 9,600 words
    const parts = splitChapters(text);
    expect(parts.length).toBe(3);
    expect(parts[0].title).toBe("Part 1");
  });
  it("chunks oversized chapters at paragraph breaks", () => {
    const [big] = splitChapters(chapter("Chapter 1", 150) + "\n\n" + chapter("Chapter 2", 1));
    const chunks = chunkChapter(big);
    expect(chunks.length).toBe(3);
    expect(chunks.join("\n\n")).toBe(big.text);
  });
});

describe("preface handling", () => {
  it("keeps a short cold open with the first chapter instead of dropping it", () => {
    const chapters = splitChapters(`The alarm went off at six.\n\n${chapter("Chapter 1", 2)}\n\n${chapter("Chapter 2", 2)}`);
    expect(chapters.length).toBe(2);
    expect(chapters[0].text.startsWith("The alarm went off at six.")).toBe(true);
  });
});

describe("prose signals", () => {
  it("measures dialogue across quote styles", () => {
    expect(dialogueShare("“Come here,” she said. He waited.")).toBeCloseTo(2 / 6, 2);
    expect(dialogueShare("— Kom hier, zei ze.\nHij wachtte.")).toBeGreaterThan(0.5);
  });
  it("detects the manuscript language", () => {
    expect(detectLanguage("She opened the door and he was not there, but the house was warm and the lights were on.")).toBe("en");
    expect(detectLanguage("Ze opende de deur en hij was er niet, maar het huis was warm en het licht was aan.")).toBe("nl");
  });
  it("finds repeated phrases with real content words", () => {
    const text = Array.from({ length: 5 }, (_, i) => `Day ${i}. Her heart skipped a beat when the bell rang.`).join(" ");
    const found = echoes(text);
    expect(found[0]).toMatchObject({ phrase: expect.stringContaining("heart skipped"), count: 5 });
    expect(found.length).toBe(1); // overlapping windows of the same sentence count once
  });
});

describe("analyze", () => {
  it("flags length against the genre range and a waking-up opening", () => {
    const opening = "The alarm screamed at six and Mara woke with her face in the pillow.";
    const body = [chapter("Chapter 1", 45), chapter("Chapter 2", 45), chapter("Chapter 3", 45)].join("\n\n");
    const { stats } = analyze(`${opening}\n\n${body}`, "fantasy");
    expect(stats.genre.verdict).toBe("short");
    expect(stats.flags.find(f => f.kind === "opening")?.severity).toBe("high");
    expect(stats.flags.some(f => f.kind === "length" && f.severity === "high")).toBe(true);
  });
  it("counts crutch and filter words in English manuscripts", () => {
    const sentence = "She felt that he just really seemed tired, and she just nodded because she felt it too.";
    const text = `Chapter 1\n\n${Array.from({ length: 200 }, () => sentence).join(" ")}\n\nChapter 2\n\n${Array.from({ length: 200 }, () => sentence).join(" ")}`;
    const { stats } = analyze(text, "commercial");
    expect(stats.crutchWords.map(c => c.word)).toEqual(expect.arrayContaining(["just", "felt", "really"]));
    expect(stats.flags.some(f => f.kind === "filter")).toBe(true);
  });
});

describe("quote verification", () => {
  const manuscript = squash("Lena slid the silver key into her coat pocket and told no one, not even Tomas.");
  it("accepts exact quotes regardless of curly quotes and spacing", () => {
    expect(quoteExists(manuscript, "silver key into her  coat pocket")).toBe(true);
  });
  it("rejects paraphrases and fragments too short to mean anything", () => {
    expect(quoteExists(manuscript, "Lena put the silver key in her pocket")).toBe(false);
    expect(quoteExists(manuscript, "key")).toBe(false);
  });
});
