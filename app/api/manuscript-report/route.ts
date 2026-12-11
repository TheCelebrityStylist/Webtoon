import { z } from "zod";
import mammoth from "mammoth";
import { countWords } from "@/domain/momentum";
import { genres, type GenreKey } from "@/lib/manuscript-report/analyze";
import { createReport, MAX_WORDS, MIN_WORDS } from "@/server/manuscript-report";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;
const fields = z.object({
  title: z.string().trim().min(1, "Add a title").max(160),
  genre: z.enum(Object.keys(genres) as [GenreKey, ...GenreKey[]]),
});

async function readManuscript(form: FormData): Promise<string> {
  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) throw new Error("That file is over 15 MB. Save it as .docx without images and try again.");
    const name = file.name.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    if (name.endsWith(".docx")) return (await mammoth.extractRawText({ buffer })).value;
    if (/\.(txt|md|markdown|text|fountain)$/.test(name)) return buffer.toString("utf8");
    throw new Error("Upload a .docx, .txt or .md file. From Google Docs: File → Download → Microsoft Word.");
  }
  return String(form.get("text") ?? "");
}

export async function POST(request: Request) {
  let form: FormData;
  try { form = await request.formData(); } catch { return Response.json({ error: "The upload didn't arrive. Try again." }, { status: 400 }); }
  const parsed = fields.safeParse({ title: form.get("title"), genre: form.get("genre") });
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the form" }, { status: 400 });
  let text: string;
  try { text = await readManuscript(form); } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "We couldn't read that file." }, { status: 400 }); }
  const words = countWords(text);
  if (words < MIN_WORDS) return Response.json({ error: `The report needs at least ${MIN_WORDS.toLocaleString("en-US")} words — this has ${words.toLocaleString("en-US")}.` }, { status: 400 });
  if (words > MAX_WORDS) return Response.json({ error: `That's ${words.toLocaleString("en-US")} words. The limit is ${MAX_WORDS.toLocaleString("en-US")} — split it by book.` }, { status: 400 });
  const token = await createReport({ title: parsed.data.title, genre: parsed.data.genre, text });
  return Response.json({ token });
}
