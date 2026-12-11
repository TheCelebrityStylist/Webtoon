import { createCheckout } from "@/server/manuscript-report";
import { publicAppUrl } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const result = await createCheckout(token, publicAppUrl(request));
    if ("error" in result) return Response.json({ error: result.error }, { status: 404 });
    return Response.json({ url: result.url });
  } catch {
    return Response.json({ error: "Checkout is unavailable right now. Try again in a minute." }, { status: 503 });
  }
}
