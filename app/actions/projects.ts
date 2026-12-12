"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { projectInput, characterInput, locationInput, worldRuleInput } from "@/domain/contracts";
import { requireUser } from "@/server/session";
import { requireProjectAccess, requireWorkspaceRole } from "@/server/authorization";
import type { FormState } from "./auth";
import { countWords } from "@/domain/momentum";
import { manuscriptFromText } from "@/lib/story-canvas/manuscript";
import { MAX_START_WORDS, structureFromManuscript, structureFromOutline, summarize, templates, type StartChapter, type TemplateKey } from "@/lib/project-start";

const values = (data: FormData) => Object.fromEntries(data.entries());
const slugify = (title: string) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
export async function createProject(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser(); const parsed = projectInput.safeParse(values(data));
  if (!parsed.success) return { error: "Please correct the project details.", fields: parsed.error.flatten().fieldErrors };
  const membership = await prisma.workspaceMember.findFirst({ where: { userId: user.id, role: "OWNER" } });
  if (!membership) return { error: "An owner workspace is required." };
  const project = await prisma.series.create({ data: { ...parsed.data, slug: `${slugify(parsed.data.title)}-${Date.now().toString(36)}`, workspaceId: membership.workspaceId } });
  redirect(`/studio/projects/${project.id}/overview`);
}
export type StartState = { error?: string };
const projectTypes: Record<string, string> = { BOOK_SERIES: "NOVEL", TV_SERIES: "SERIAL_FICTION", GAME_NARRATIVE: "NARRATIVE_DESIGN", CUSTOM: "NOVEL" };
const firstChapterTitle = (type: string) => type === "SCREENPLAY" ? "Act One" : type === "WEBTOON" || type === "SERIAL_FICTION" ? "Episode One" : "Chapter One";

async function readStartFile(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw new StartError("That file is over 20 MB. Save it as .docx without images and try again.");
  const name = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  if (name.endsWith(".docx")) { const mammoth = (await import("mammoth")).default; return (await mammoth.extractRawText({ buffer })).value; }
  if (/\.(txt|md|markdown|text|fountain)$/.test(name)) return buffer.toString("utf8");
  throw new StartError("Upload a .docx, .txt or .md file. From Google Docs: File → Download → Microsoft Word (.docx).");
}
class StartError extends Error {}

export async function createCommercialProject(_: StartState, data: FormData): Promise<StartState> {
  const user = await requireUser();
  const title = String(data.get("title") ?? "").trim();
  const type = String(data.get("projectType") ?? "NOVEL");
  const method = String(data.get("startingMethod") ?? "blank");
  if (title.length < 2) return { error: "Give the project a title." };
  const projectType = projectTypes[type] ?? type;
  if (!["NOVEL", "SCREENPLAY", "WEBTOON", "SERIAL_FICTION", "COMIC", "NARRATIVE_DESIGN"].includes(projectType)) return { error: "Choose a supported project type." };
  const membership = await prisma.workspaceMember.findFirst({ where: { userId: user.id, role: "OWNER" } });
  if (!membership) return { error: "Your workspace isn't set up yet. Sign out and in again." };

  let structure: StartChapter[] = [{ title: firstChapterTitle(projectType), scenes: [{ title: "Untitled scene", text: "", purpose: "" }] }];
  try {
    if (method === "upload") {
      const file = data.get("file");
      if (!(file instanceof File) || file.size === 0) return { error: "Choose the manuscript file to upload." };
      const text = await readStartFile(file);
      if (countWords(text) === 0) return { error: "That file has no text we could read." };
      if (countWords(text) > MAX_START_WORDS) return { error: "That manuscript is over 400,000 words. Split it into separate books." };
      structure = structureFromManuscript(text);
    } else if (method === "outline") {
      const outline = String(data.get("outline") ?? "");
      if (!outline.trim()) return { error: "Paste your outline first." };
      structure = structureFromOutline(outline);
    } else if (method === "template") {
      const key = String(data.get("template") ?? "") as TemplateKey;
      if (!templates[key]) return { error: "Choose a template." };
      structure = templates[key].build();
    }
  } catch (error) {
    return { error: error instanceof StartError ? error.message : "We couldn't read that file. Try saving it again as .docx." };
  }

  const result = await prisma.$transaction(async (tx) => {
    const project = await tx.series.create({ data: { title, slug: `${slugify(title)}-${Date.now().toString(36)}`, workspaceId: membership.workspaceId, projectType: projectType as "NOVEL", logline: "", synopsis: "", premise: "", genre: "DRAMA", language: "en", audience: "General", regionalVariant: "en-US", pointOfView: "THIRD_LIMITED", narrativeTense: "PAST" } });
    let firstSceneId = "";
    for (const [c, chapter] of structure.entries()) {
      const created = await tx.chapter.create({ data: { seriesId: project.id, title: chapter.title.slice(0, 160), number: c + 1, position: c } });
      for (const [i, scene] of chapter.scenes.entries()) {
        const row = await tx.scene.create({ data: { chapterId: created.id, title: scene.title.slice(0, 160), position: i, purpose: scene.purpose, manuscriptText: scene.text, manuscriptJson: manuscriptFromText(scene.text, `${created.id}-${i}`) as never, wordCount: countWords(scene.text) } });
        firstSceneId ||= row.id;
      }
    }
    await tx.importJob.create({ data: { seriesId: project.id, userId: user.id, provider: method, sourceId: `onboarding:${method}`, status: method === "google" ? "PENDING" : "COMPLETED", result: { startingMethod: method, ...summarize(structure) } } });
    return { project, firstSceneId };
  }, { timeout: 60_000 });
  redirect(method === "google" ? `/studio/projects/${result.project.id}/chapters/${result.firstSceneId}?panel=sync` : `/studio/projects/${result.project.id}/chapters/${result.firstSceneId}`);
}
export async function updateProject(projectId: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser(); await requireProjectAccess(user.id, projectId, ["OWNER", "WRITER", "EDITOR"]);
  const parsed = projectInput.safeParse(values(data)); if (!parsed.success) return { error: "Please correct the project details.", fields: parsed.error.flatten().fieldErrors };
  await prisma.series.update({ where: { id: projectId }, data: parsed.data }); revalidatePath(`/studio/projects/${projectId}`); return { success: "Project saved." };
}
export async function deleteProject(projectId: string) {
  const user = await requireUser(); const project = await requireProjectAccess(user.id, projectId, ["OWNER"]); await requireWorkspaceRole(user.id, project.workspaceId, ["OWNER"]);
  await prisma.series.update({ where: { id: projectId }, data: { deletedAt: new Date() } }); redirect("/studio/projects");
}
export async function createLocation(projectId: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser(); await requireProjectAccess(user.id, projectId, ["OWNER", "WRITER", "EDITOR"]); const parsed = locationInput.safeParse(values(data));
  if (!parsed.success) return { error: "Check the location fields.", fields: parsed.error.flatten().fieldErrors }; await prisma.location.create({ data: { ...parsed.data, seriesId: projectId } }); revalidatePath(`/studio/projects/${projectId}/bible`); return { success: "Location added." };
}
export async function createWorldRule(projectId: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser(); await requireProjectAccess(user.id, projectId, ["OWNER", "WRITER", "EDITOR"]); const parsed = worldRuleInput.safeParse(values(data));
  if (!parsed.success) return { error: "Check the world rule fields.", fields: parsed.error.flatten().fieldErrors }; await prisma.worldRule.create({ data: { ...parsed.data, seriesId: projectId } }); revalidatePath(`/studio/projects/${projectId}/bible`); return { success: "World rule added." };
}
export async function createCharacter(projectId: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser(); await requireProjectAccess(user.id, projectId, ["OWNER", "WRITER", "EDITOR"]); const parsed = characterInput.safeParse(values(data));
  if (!parsed.success) return { error: "Check the character fields.", fields: parsed.error.flatten().fieldErrors };
  if (parsed.data.locationId && !(await prisma.location.findFirst({ where: { id: parsed.data.locationId, seriesId: projectId, deletedAt: null } }))) return { error: "The selected location does not belong to this project." };
  await prisma.character.create({ data: { ...parsed.data, locationId: parsed.data.locationId || null, seriesId: projectId } }); revalidatePath(`/studio/projects/${projectId}/bible`); return { success: "Character added." };
}
export async function updateCharacter(projectId: string, characterId: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser(); await requireProjectAccess(user.id, projectId, ["OWNER", "WRITER", "EDITOR"]); const parsed = characterInput.safeParse(values(data));
  if (!parsed.success) return { error: "Check the character fields.", fields: parsed.error.flatten().fieldErrors };
  if (!(await prisma.character.findFirst({ where: { id: characterId, seriesId: projectId, deletedAt: null } }))) return { error: "Character not found in this project." };
  if (parsed.data.locationId && !(await prisma.location.findFirst({ where: { id: parsed.data.locationId, seriesId: projectId, deletedAt: null } }))) return { error: "The selected location does not belong to this project." };
  await prisma.character.update({ where: { id: characterId }, data: { ...parsed.data, locationId: parsed.data.locationId || null } }); revalidatePath(`/studio/projects/${projectId}/bible`); return { success: "Character saved." };
}
