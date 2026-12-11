import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { analyze, genres, splitChapters, type GenreKey, type ManuscriptStats } from "@/lib/manuscript-report/analyze";
import { mapChapters, reduceReport } from "@/lib/manuscript-report/ai";

export const MAX_WORDS = 250_000;
export const MIN_WORDS = 5_000;
const STALE_MS = 8 * 60_000;

export function reportPrice() {
  const cents = Number(process.env.MANUSCRIPT_REPORT_PRICE_CENTS ?? 4900);
  return { cents: Number.isFinite(cents) && cents >= 100 ? Math.round(cents) : 4900, currency: (process.env.MANUSCRIPT_REPORT_CURRENCY ?? "eur").toLowerCase() };
}

export function stripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not configured");
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

export async function createReport(input: { title: string; genre: GenreKey; text: string }) {
  const { stats } = analyze(input.text, input.genre);
  const token = randomBytes(18).toString("base64url");
  await prisma.manuscriptReport.create({ data: { token, title: input.title, genre: input.genre, language: stats.language, text: input.text, stats: stats as unknown as object } });
  return token;
}

export async function findReport(token: string) {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  return prisma.manuscriptReport.findUnique({ where: { token }, select: { id: true, token: true, title: true, genre: true, stats: true, status: true, progress: true, report: true, error: true, email: true, paidAt: true, completedAt: true } });
}

export async function createCheckout(token: string, origin: string) {
  const report = await prisma.manuscriptReport.findUnique({ where: { token }, select: { title: true, status: true, stats: true } });
  if (!report) return { error: "Report not found" as const };
  if (report.status !== "DRAFT") return { url: `${origin}/manuscript-report/${token}` };
  const { cents, currency } = reportPrice();
  const words = (report.stats as unknown as ManuscriptStats).words;
  const session = await stripeClient().checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency, unit_amount: cents, product_data: { name: "Morrow Manuscript Report", description: `Full editorial report for “${report.title.slice(0, 80)}” · ${words.toLocaleString("en-US")} words` } } }],
    allow_promotion_codes: true,
    customer_creation: "if_required",
    invoice_creation: { enabled: true },
    success_url: `${origin}/manuscript-report/${token}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/manuscript-report/${token}`,
    metadata: { kind: "manuscript_report", report_token: token },
    payment_intent_data: { metadata: { kind: "manuscript_report", report_token: token } },
    custom_text: { submit: { message: "Your report starts the moment payment clears. Keep the page link — it is your access key." } },
  }, { idempotencyKey: `manuscript-report:${token}:${new Date().toISOString().slice(0, 13)}` });
  return { url: session.url! };
}

/** Idempotent: safe to call from the webhook and from the success redirect. */
export async function markPaid(session: Stripe.Checkout.Session) {
  const token = session.metadata?.report_token;
  if (session.metadata?.kind !== "manuscript_report" || !token || session.payment_status !== "paid") return false;
  await prisma.manuscriptReport.updateMany({
    where: { token, status: "DRAFT" },
    data: { status: "PAID", paidAt: new Date(), stripeSessionId: session.id, email: session.customer_details?.email ?? null, amountTotal: session.amount_total, currency: session.currency },
  });
  return true;
}

export async function confirmFromRedirect(token: string, sessionId: string) {
  if (!/^cs_[\w]+$/.test(sessionId)) return;
  const session = await stripeClient().checkout.sessions.retrieve(sessionId);
  if (session.metadata?.report_token === token) await markPaid(session);
}

/**
 * Claims a paid (or stalled) report and generates it. Returns immediately if another worker owns it.
 * Designed to be driven by the report page's poller so no background queue is required.
 */
export async function generateReport(token: string) {
  const claimed = await prisma.manuscriptReport.updateMany({
    where: { token, OR: [{ status: "PAID" }, { status: "GENERATING", startedAt: { lt: new Date(Date.now() - STALE_MS) } }, { status: "FAILED", paidAt: { not: null }, updatedAt: { lt: new Date(Date.now() - 60_000) } }] },
    data: { status: "GENERATING", startedAt: new Date(), progress: 2, error: null },
  });
  if (claimed.count === 0) return "busy" as const;
  const record = await prisma.manuscriptReport.findUniqueOrThrow({ where: { token } });
  try {
    const chapters = splitChapters(record.text);
    const stats = record.stats as unknown as ManuscriptStats;
    const notes = await mapChapters(chapters, (done, total) => prisma.manuscriptReport.update({ where: { token }, data: { progress: Math.round(5 + (done / total) * 80), startedAt: new Date() } }).then(() => undefined));
    await prisma.manuscriptReport.update({ where: { token }, data: { progress: 88 } });
    const report = await reduceReport(notes, stats, { title: record.title, genreLabel: genres[record.genre as GenreKey]?.label ?? record.genre }, record.text);
    await prisma.manuscriptReport.update({ where: { token }, data: { status: "READY", progress: 100, report: { ...report, chapterNotes: notes.map(n => ({ title: n.title, summary: n.summary, pov: n.pov, tension: n.tension })) }, completedAt: new Date() } });
    return "ready" as const;
  } catch (error) {
    await prisma.manuscriptReport.update({ where: { token }, data: { status: "FAILED", error: error instanceof Error ? error.message.slice(0, 500) : "Unknown error" } });
    return "failed" as const;
  }
}
