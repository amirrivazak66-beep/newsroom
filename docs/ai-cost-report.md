# Per-operation AI cost report

The report replaces the bot's AI usage view and appears in the web admin's Telegram settings.

- Default conversion: USD 1 = 303,000 toman = 3,030,000 rial.
- Rates are editable estimates derived from the November 29 chart. Similar image/text tasks inherit a reference estimate, not an official model quote.
- Existing `cost_known` usage estimates take precedence. Otherwise a successful call, or a failed call with provider token usage, gets the per-task reference price. Rejections before provider usage are not billed in this report.
- Reservation rows are excluded. Unknown tasks and unknown web-search fees are explicitly unpriced, never assumed free.
- Each event snapshots its USD estimate and exchange rate. Rate edits affect subsequent events only. Historical backfill uses the initial reference rate and is approximate.
- A single user-reported USD 6 top-up is recorded at installation. Subsequent entries use a UUID idempotency key. This is a reporting ledger, not a payment action or authoritative OpenAI balance. Previous debt, other projects and unpriced costs are excluded from its estimated remaining amount.
- Date filters use UTC for reconciliation with OpenAI. Panel refreshes on opening, manually, and every 60 seconds while visible.

## Security

`radin-ai-costs` verifies the existing web-admin verified-email allowlist, AAL2 and live session before reporting or mutations. Report/settings RPCs and tables are service-role only, with RLS. No additional credentials are exposed. Telegram retains owner-only cost access and supports old usage keyboard text.

## Verification

`node --test tests/*.test.mjs`

`node tests/ai-cost-report-db.mjs`

UI tested in Chromium at widths 360, 390, 430, 768, 1440 with a mocked authorized report. No paid AI generation or public Telegram post was performed.

## Deployment status

SQL/report API and web-search call logging deployed. Production Telegram webhook replacement was blocked twice by automatic approval review because the deployment tool replaces its large bundled file; the scoped diff and reverse-byte-identity proof are in `/tmp/cost-hook-scoped.diff` and `/tmp/cost-hook-baseline.ts` during this workspace session. Do not retry via other credentials/tools without explicit approval. The current webhook remains v87 until approved.
