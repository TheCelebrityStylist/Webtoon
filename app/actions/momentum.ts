"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/session";
import { requireProjectAccess } from "@/server/authorization";
import { isValidTimeZone } from "@/domain/momentum";

export type GoalState = { ok?: boolean; error?: string };

const optionalInt = (max: number) => z.preprocess(v => (v === "" || v == null ? null : Number(String(v).replace(/[^\d]/g, ""))), z.number().int().min(1).max(max).nullable());
const goalInput = z.object({
  targetWords: optionalInt(5_000_000),
  dailyWords: optionalInt(100_000),
  deadline: z.preprocess(v => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
  timezone: z.string().refine(isValidTimeZone, "Unknown timezone"),
  restDays: z.array(z.coerce.number().int().min(0).max(6)).max(6, "Keep at least one writing day"),
});

export async function saveWritingGoal(projectId: string, _: GoalState, data: FormData): Promise<GoalState> {
  const user = await requireUser();
  try { await requireProjectAccess(user.id, projectId, ["OWNER", "WRITER", "EDITOR"]); } catch { return { error: "You can't change goals on this project." }; }
  const parsed = goalInput.safeParse({
    targetWords: data.get("targetWords"), dailyWords: data.get("dailyWords"), deadline: data.get("deadline"),
    timezone: data.get("timezone") || "UTC", restDays: data.getAll("restDays"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message === "Keep at least one writing day" ? "Keep at least one writing day in the week." : "Check the numbers and the date, then save again." };
  const { deadline, restDays, ...rest } = parsed.data;
  const values = { ...rest, restDays: [...new Set(restDays)].sort(), deadline: deadline ? new Date(`${deadline}T00:00:00.000Z`) : null };
  await prisma.writingGoal.upsert({ where: { seriesId: projectId }, create: { seriesId: projectId, ...values }, update: values });
  revalidatePath(`/studio/projects/${projectId}/progress`);
  return { ok: true };
}
