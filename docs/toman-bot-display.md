# Bot cost display in toman

Bot cost panels, budget controls/alerts, subtitle confirmation buttons, recovery quotes, Instagram provider caps, and infographic quotes display toman. Dollar limits and callback payloads remain unchanged for budget enforcement. New amounts use `ai_cost_settings.fx_toman`; if unavailable the panel explicitly says the toman amount is unknown, with no fallback zero. Quotes round up to a whole toman.

Historical reports use the stored `toman` totals and per-event conversions, not the current rate. Scheduled email reports retain the explicitly requested dollar/toman/rial columns.

Owner-only manual commands accept toman using `/budget set_toman daily 606000` or `/budget assistant_toman ID 606000`. Legacy `set` and `assistant` commands keep dollar semantics so existing commands and stale buttons cannot increase limits unexpectedly. Permissions and provider reservation caps are unchanged.

The display adapter changes only cost-panel message text and inline button labels. It does not modify callback data, file URLs, media captions, or provider requests. No AI or Telegram channel publication is needed to verify it.
