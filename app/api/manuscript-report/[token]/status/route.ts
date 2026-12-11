import { findReport } from "@/server/manuscript-report";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const report = await findReport(token);
  if (!report) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ status: report.status, progress: report.progress });
}
