import { describe, expect, it } from "vitest";
import { structureFromManuscript, structureFromOutline, summarize, templates } from "@/lib/project-start";

const para = (s: string) => Array.from({ length: 40 }, () => s).join(" ");

describe("structureFromManuscript", () => {
  it("keeps chapters and splits scenes at scene-break markers", () => {
    const text = `Chapter One\n\n${para("Lena ran.")}\n\n* * *\n\n${para("Later, Tomas.")}\n\nChapter Two\n\n${para("Morning came.")}`;
    const result = structureFromManuscript(text);
    expect(result.map(c => c.title)).toEqual(["Chapter One", "Chapter Two"]);
    expect(result[0].scenes.map(s => s.title)).toEqual(["Scene 1", "Scene 2"]);
    expect(result[0].scenes[1].text.startsWith("Later, Tomas.")).toBe(true);
    expect(summarize(result)).toMatchObject({ chapters: 2, scenes: 3 });
  });
});

describe("structureFromOutline", () => {
  it("turns headings into chapters, bullets into scenes and indented lines into notes", () => {
    const result = structureFromOutline("# Act One\n- The clocks stop\n  Lena finds the empty frame.\n- Rowan House\nChapter 2: Flight\n1. The station\n2) The train");
    expect(result.map(c => c.title)).toEqual(["Act One", "Chapter 2: Flight"]);
    expect(result[0].scenes).toEqual([
      { title: "The clocks stop", text: "", purpose: "Lena finds the empty frame." },
      { title: "Rowan House", text: "", purpose: "" },
    ]);
    expect(result[1].scenes.map(s => s.title)).toEqual(["The station", "The train"]);
  });
  it("accepts a plain list of scene ideas without headings", () => {
    const result = structureFromOutline("The storm\nThe letter");
    expect(result).toHaveLength(1);
    expect(result[0].scenes.map(s => s.title)).toEqual(["The storm", "The letter"]);
  });
});

describe("templates", () => {
  it("every template produces chapters with purposeful scenes", () => {
    for (const template of Object.values(templates)) {
      const structure = template.build();
      expect(structure.length).toBeGreaterThan(1);
      expect(structure.every(c => c.scenes.length > 0 && c.scenes.every(s => s.purpose.length > 10))).toBe(true);
    }
  });
});
