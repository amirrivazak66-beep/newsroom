# Private assistant AI dashboard and alerts — 2026-12-02

Assistants can open «💳 هزینه کارهای AI» in their private chat, or `/my_ai_costs`. The owner retains the existing full cost report. Assistant view contains only own daily budget consumption/reservations, cap, remaining budget, creative-poster produced/reserved count, cap and remaining slots. Refresh uses `assistantcost:refresh` with no target ID. Monetary values are estimates, not official OpenAI credit balances. Global limits still apply but global balances and other assistants are never returned.

The webhook derives the actor and active-assistant flag from the signed Telegram update and current DB state, requires private chat ID == actor, calls only `assistant_ai_cost_status(p_actor)`, verifies the returned actor, and intercepts the scoped page before the general owner-only callback guard. A forged target suffix, group/nonstaff request, mismatched actor or unreadable data cannot expose a global report or fabricated zero values. Only the cost-button suppression was removed from the assistant menu; owner settings and budget editing stay restricted.

`assistant_ai_cost_status` is service-role-only, SECURITY INVOKER, empty search path. It checks active membership and uses the existing per-assistant `ai_budget_spend`/`assistant_poster_used` calculations and individual budget override. Iran-day boundaries are computed by Postgres in Asia/Tehran. No charging/counting policy was changed.

## Notifications

Two independent daily metrics (budget consumption/reservations and creative-poster produced/reserved slots) warn at 25/50/75/95 percent. Unique `(assistant_id,period_start,metric,threshold)` rows prevent duplicates. If startup or one usage jump crosses multiple thresholds, only the highest currently crossed unsent level is queued; lower levels become `superseded` instead of sending a burst. Future days have their own keys.

New table `assistant_ai_budget_alerts` has RLS, service-only grants/policy. `queue_assistant_ai_alerts` is service-only. Each delivery atomically claims pending -> sending, rechecks active membership and current own metrics/day, suppresses stale thresholds after cap increases/released reservations, and sends only to that assistant's private ID. Telegram HTTP+JSON success is required before marking sent. Network uncertainty becomes unknown and is not automatically resent. Stale sending rows become unknown after five minutes. Existing owner alerts are untouched.

Dedicated `radin-assistant-budget-alerts` v1 accepts paired internal credentials or a DB-verified cron secret. It only queues/reads warnings and sends Telegram private messages: no AI generation, publication, payment or budget writes. Minute cron `radin-assistant-ai-alerts-every-minute` queues thresholds in SQL and invokes the Edge Function only when pending alerts exist, avoiding idle Edge invocations.

## Verification

Handler/menu/privacy tests, notification claim/recheck/unknown-outcome tests, endpoint-auth tests, existing budget and forwarding regressions passed. PGlite verified own-only metrics and overrides, Iran-day boundaries, incremental 25/50/75/95 levels for both metrics, deduplication/coalescing, inactive denial, and anonymous/authenticated RPC/table denial.

Live own-status totals matched the independently checked budget/quota values. Public RPC execution was denied and the cron was active. Initial warnings were verified from persisted delivery states set only after Telegram success. No AI request or channel publication was used for testing.

Webhook v109 and new alert endpoint v1 were read back with exact release matches. Existing webhook code is byte-identical outside the own-cost menu change, scoped handler route and new helper module. Security advisor reported only the pre-existing unrelated leaked-password warning. No Git commit.

به‌روزرسانی صف، بسته و هزینهٔ مستقل هر حساب: [راهنما](instagram-queue-and-own-costs.md).
