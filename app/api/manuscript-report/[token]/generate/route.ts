import { generateReport } from "@/server/manuscript-report";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[\w-]{20,40}$/.test(token)) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ result: await generateReport(token) });
}
