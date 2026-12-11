# Manuscript Report (paid, one-off)

`/manuscript-report` — upload a finished manuscript (.docx/.txt/.md or paste), get free instant diagnostics, pay once for a full AI editorial report. No account needed; the secret page URL is the access key.

## Flow
1. `POST /api/manuscript-report` parses the file (mammoth for .docx), runs `lib/manuscript-report/analyze.ts` (deterministic: chapters, length vs genre, opening clichés, crutch/filter words, echoes, dialogue, chapter balance) and stores a `ManuscriptReport` (status `DRAFT`).
2. `POST /api/manuscript-report/[token]/checkout` → Stripe Checkout, `mode: payment`, inline `price_data` (no Stripe product setup needed).
3. Paid is confirmed twice, idempotently: on the success redirect (`session_id`) and by the webhook (`checkout.session.completed`).
4. Generation (`server/manuscript-report.ts`): claims the record (`PAID → GENERATING`; stalled runs are reclaimed after 8 min, failed paid runs retried), maps every chapter with `gpt-4.1-mini`, reduces with `gpt-4.1`. Started by the webhook (`after()`) and by the report page's poller, whichever is first.
5. Every quote the model returns is verified against the manuscript; unverifiable quotes and contradictions are dropped.

## Environment
| Variable | Required | Default |
|---|---|---|
| `STRIPE_SECRET_KEY` | yes | — |
| `STRIPE_WEBHOOK_SECRET` | yes | — |
| `OPENAI_API_KEY` | yes | — |
| `MANUSCRIPT_REPORT_PRICE_CENTS` | no | `4900` |
| `MANUSCRIPT_REPORT_CURRENCY` | no | `eur` |
| `OPENAI_REPORT_MAP_MODEL` / `OPENAI_REPORT_MODEL` | no | `gpt-4.1-mini` / `gpt-4.1` |

Webhook: add `checkout.session.completed` and `checkout.session.async_payment_succeeded` to the existing endpoint `/api/stripe/webhook`. Generation needs function duration ≥ 300 s (Vercel Pro, or Fluid compute on Hobby).

## Cost per report
≈ 120k–200k input tokens on the mini model plus one reduce call: roughly €0.15–€0.60 per manuscript at current list prices. Margin on €49 is ~98% before Stripe fees.

## Known gaps
- No email delivery of the report link (Stripe receipt only). Add Resend/Postmark next.
- No automatic deletion of stored manuscripts yet; add a 30-day purge before promising it publicly.
- Refunds are manual from the Stripe dashboard.
