import { prisma } from "@/lib/prisma";
import { requireProjectAccess } from "@/server/authorization";

export async function requireStoryworldAccess(userId: string, projectId: string, roles?: Array<"OWNER" | "WRITER" | "EDITOR">) {
  await requireProjectAccess(userId, projectId, roles);
  return ensureStoryworld(projectId);
}

/**
 * Every project has a storyworld with a Main branch. New projects get them on first use instead of
 * answering 404 until someone runs the migration script.
 */
export async function ensureStoryworld(projectId: string): Promise<{ id: string }> {
  try { return await createStoryworld(projectId); }
  catch (error) {
    // Two first requests can race on the unique keys; the loser simply reads what the winner made.
    if (error instanceof Error && "code" in error && error.code === "P2002") return createStoryworld(projectId);
    throw error;
  }
}

async function createStoryworld(projectId: string) {
  const universe = await prisma.canonUniverse.upsert({ where: { seriesId: projectId }, create: { seriesId: projectId }, update: {}, select: { id: true } });
  await prisma.canonBranch.upsert({
    where: { universeId_name: { universeId: universe.id, name: "Main" } },
    create: { universeId: universe.id, name: "Main", forkSequence: 0, forkManuscriptSequence: 0, active: true, status: "ACTIVE" },
    update: {},
  });
  return universe;
}

export async function requireStoryworldBranch(userId: string, projectId: string, branchId: string, roles?: Array<"OWNER" | "WRITER" | "EDITOR">) {
  const universe = await requireStoryworldAccess(userId, projectId, roles);
  // "main" is the client's alias for the project's Main branch before it knows the branch id.
  const branch = await prisma.canonBranch.findFirst({ where: branchId === "main" ? { universeId: universe.id, name: "Main" } : { id: branchId, universeId: universe.id } });
  if (!branch) throw Object.assign(new Error("Branch not found"), { code: "BRANCH_NOT_FOUND", status: 404 });
  return { universe, branch };
}

export function storyworldError(error: unknown) {
  const code = error instanceof Error && "code" in error ? String(error.code) : "STORYWORLD_FAILED";
  const status = error instanceof Error && "status" in error && typeof error.status === "number" ? error.status : code.includes("NOT_FOUND") ? 404 : code.includes("STALE") ? 409 : 500;
  const messages: Record<string, string> = {
    STORYWORLD_NOT_FOUND: "Storyworld not found",
    BRANCH_NOT_FOUND: "Branch not found",
    CHECKPOINT_NOT_FOUND: "Checkpoint not found",
    STALE_BRANCH: "The branch changed before this operation completed",
  };
  return Response.json({ error: { code, message: messages[code] ?? "Storyworld operation failed" } }, { status });
}
