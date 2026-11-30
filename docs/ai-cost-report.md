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

SQL/report API, web-search call logging, web admin panel and Telegram webhook v88 are deployed. The webhook was released after explicit user approval on 2026-11-30. Verification: fetched deployed source equals the tested bundle; unsigned requests return HTTP 401; 116 regression tests and database cost-report tests pass. Prior webhook v87 is retained in `/tmp/cost-hook-baseline.ts` in this workspace for rollback. No paid AI generation or public Telegram message was sent during verification.

## Persistent charge memory

The initial USD 6 top-up is dated 1405/09/09 19:02 Asia/Tehran (2026-11-30T15:32:00Z), at 303,000 toman/USD: 1,818,000 toman / 18,180,000 rial. The default bot/panel report starts at this timestamp. All top-ups and per-operation costs persist; adding a top-up never clears prior costs. Top-ups also snapshot their FX rate. The panel shows all top-ups and the latest 100 priced/unpriced operations in the selected range, with the full count and retained aggregate. Date filters can inspect earlier operations. Estimated balance subtracts all tracked costs since the first funding entry, not only visible rows; unknown costs and other-project usage remain outside it. Webhook v89 and report API v2 implement the charge-memory view.
