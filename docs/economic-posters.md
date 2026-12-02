# Economic default poster

`news_items.poster_style` defaults to `economic`. It uses the original source raster photograph, a Persian Gemini headline and a local SVG/PNG template at 1080x1350. The whole photo is preserved with contain-fit; the headline is balanced in up to three lines in a separate white panel. The rest of the text remains in the Telegram caption. Customer color/channel is retained for trials; no stock bot logo or fabricated image is added.

There is no OpenAI translation, image generation, image editing or AI quality review in this default branch, even if an OpenAI key is configured. A previously manually edited headline can still be preserved. Gemini billing/free allowance depends on the configured Google project; this feature never switches to OpenAI when Gemini is unavailable. Missing source photo, unavailable Gemini and oversized text fail explicitly rather than invoking a paid fallback. Existing AI budget and cancellation controls remain in force.

Creative AI remains available only through the explicitly labelled paid creative-poster button or paid image-edit prompt. Per-story choices are persisted and ownership checks cover both variants. No old cancelled queue is resumed by enabling the default.

Validation: full worker tests mock every network call and assert zero OpenAI calls, no summary/caption overwrite, failure before headline when no photo, and no paid fallback when Gemini fails. Resvg was also used to render a real local PNG from a source photo without a model call; this internal layout artifact is not a published news item. All 133 Node tests pass. Published worker v89, webhook v91, preview queue v7 were read back and matched the release bundles. No paid production-generation test or public-channel test post was performed.


## Mandatory choice and shared staff sample template (2026-12-01)

Every new bot submission explicitly saves `poster_style=pending` with a per-submission nonce. No generation starts until the private-chat owner chooses economic or paid creative. Service-only `choose_radin_poster` atomically selects and enqueues once. Enqueue, queue claim and worker all reject pending material. The database default remains economic for existing non-bot callers.

Owners and active assistants now have `🎨 قالب اقتصادی مشترک` and `/economic_template`. Reply to the bot prompt with a PNG/JPEG/WebP photo up to 1 MiB within 30 minutes. Exactly one asynchronous, budget-guarded Gemini analysis extracts bounded design tokens: palette, top/bottom photo placement, photo height/radius and headline alignment. This approximates a safe editorial layout, not arbitrary pixel-perfect reconstruction. It never copies sample captions, faces, logos, URLs or markup into new stories, and has no paid provider fallback. The sample bytes are not retained in the database.

An explicit confirmation activates the proposed shared template with compare-and-swap revision protection. New drafts, failed analysis, expired cards and stale concurrent approvals cannot overwrite the active template. Tables and activation RPC are service-only with RLS and explicit service policies. Trial-user branding and existing ready posters stay unchanged. Subsequent economic renders use the saved layout locally, the current story photo and the usual Gemini headline; no extra per-story design AI call is added.

Release verification: 141 unit tests, isolated database tests for both choice and shared-template activation, real local PNG rendering for both layouts, syntax checks, live permissions checks, and exact deployed bundle readback. Webhook v93 and worker v91 active. No paid production test, real Gemini sample analysis, public-channel post or old cancelled-job resumption was performed. To test: `/start`, `/economic_template`, reply with sample, approve, forward a fresh story, select economic.


## Retry-limit incident correction (2026-12-01)

Observed last failed preview reason was `ai_budget_retry_limit`, following two zero-estimate Gemini text reservations with unknown outcomes. Daily limit was already 2 USD; recorded/reserved spend approximately 0.5850 USD and calculated balance 5.4150 USD, so increasing monetary limits could not clear the exhausted story retry scope. `reserve_ai_budget` now scopes failed/unknown counts to the same provider and the most recent explicit preview request (`requested_at`), in addition to the last successful operation. Internal queue retries never update that timestamp. Fresh manual requests can retry without deleting historic costs, unknown holds or cancellation markers; daily/monthly/assistant/minimum controls remain unchanged.

Gemini headline timeout raised from 8 to 20 seconds, still at most two attempts under the current policy. Queue failure messages now distinguish daily/monthly/assistant/minimum/request-count/retry limits. Isolated budget tests verify fresh-manual retry, exhaustion inside the same window, provider isolation and no monetary bypass; 142 unit tests pass. Worker v92 and preview queue v8 verified against deployment readback. No paid request or automatic requeue of failed stories was performed.


## Assistant paid-poster quantity cap (2026-12-01)

Added a shared policy of 30 paid creative poster images per active assistant per Iran calendar day, enforced before both worker image-generation and image-edit calls. Atomic slots count successful images and in-flight/unknown outcomes; explicit rejection or monetary-budget denial releases the quantity slot. Text, QA, economical poster rendering, infographic and Instagram exports are outside this poster quantity scope. Monetary budgets and unknown financial holds are preserved.

Historical successful poster image usage counts toward the current day; new usage records link `_radin_poster_slot` to avoid counting both reservation and usage. Each paid regeneration/image edit counts as another image. Scope uses the story Telegram owner verified against active assistants and does not rely on mutable poster_style for authorization. Owners/trials are unaffected. Slot tables/policy/RPCs have service-only privileges and RLS policies.

The owner-only `/budget` panel reports per-assistant count and offers `/budget set posters 30` (0..500). Dollar limits were deliberately left unchanged pending user preference: assistant 1 USD/day, global 2 USD/day, monthly 30 USD, minimum balance 1 USD. Reaching either monetary or quantity limit stops production.

146 unit tests and isolated database tests passed, including concurrent 30th/31st requests, legacy counts, no slot/usage double count, failed release, Iran-day rollover, economic rendering without paid calls, safe monetary denial and private-owner controls. Live bundles verified: webhook v94, worker v93, queue v9. No paid production test, public post or failed-job resumption was performed.


User subsequently explicitly selected 2 USD/day and 30 paid creative posters. Default assistant monetary limit and all currently active assistant overrides were set to 2 USD through the audited policy RPC; quantity policy confirmed at 30. Global daily remains 2 USD, monthly remains 30 USD, minimum remains 1 USD. Verified readback: current assistant 14/30 images, approximately 0.5603/2 USD; quantity and money are independent stop conditions.
