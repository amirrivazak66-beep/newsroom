# Instagram public-post import

Implemented for verified owners and active Telegram assistants in private chats. The integration is deployed but **disabled until the owner configures an Apify account**. No real Apify request, paid AI test, purchase or public Telegram test post has been performed.

## Connect

1. Create an account at https://console.apify.com/.
2. In Settings → API & Integrations → Personal API tokens, create a dedicated token. Never send the token in Telegram or this conversation.
3. In the project's Supabase Edge Functions → Secrets, store it as `APIFY_API_TOKEN`.
4. As the main owner, run `/instagram` to inspect limits and `/instagram enable` to enable. `/instagram disable` stops new imports and background processing without changing Telegram/RSS or publication settings.
5. Send a direct public `https://www.instagram.com/p/SHORTCODE/` or `/reel/SHORTCODE/` link. After all media are received, choose original repost or poster. A poster requires selecting a slide and then economic/paid creative mode. No AI generation starts merely on receiving the URL.

The actor is Apify's maintained `apify/instagram-scraper`, using one canonical direct URL and `resultsLimit:1`. Start requests use a bearer token in the header, never in the query string. A returned run ID is persisted and polled; unknown starts are not automatically submitted again. Provider pricing is account-dependent: its public page currently advertises from $1.50/1,000 results; earlier free-plan examples quote $2.70/1,000. At the user's illustrative 303,000 toman/USD this is approximately 455–818 toman/result, before storage, transformations and AI charges. Verify the signed-in actor price before enabling.

Alternative evaluated: Bright Data's Instagram Scraper API has public-post/reel datasets and pay-per-result plans, with price depending on tier/promotions. It needs a different adapter and account; it has not been connected. Neither service is paid from the user's OpenAI credit balance.

Official references:
- https://apify.com/apify/instagram-scraper/pricing
- https://docs.apify.com/integrations/api
- https://brightdata.com/products/web-scraper/instagram
- https://developers.facebook.com/documentation/instagram-platform/overview
- https://core.telegram.org/bots/api#sendmediagroup

## Limits and behavior

- Provider budget: max $0.01 per run and $0.10/day overall. Queued and unknown costs conservatively reserve the per-run maximum; known charges are stored separately. `/instagram` shows known provider costs and the number of unpriced outcomes. Provider settings do not debit or reset the OpenAI ledger.
- Import admission: 30 jobs/actor/day and 100 overall, additionally constrained by the provider-dollar budget. Duplicate shared links from the same actor reuse the job; tracking parameters and selected-slide offsets do not create new paid imports.
- Paid creative posters remain subject to the existing assistant limit of 30/day, assistant/global $2/day, monthly $30, minimum balance and retry policy. Original reposts do not create an AI image request.
- Up to 20 ordered mixed photo/video slides. Photos max 8 MiB, MP4 video max 40 MiB, album incl. thumbnails max 80 MiB. Media type is checked using file signatures. CDN hosts are restricted to Instagram/Facebook media domains; prohibited redirects, private addresses and oversized bodies are rejected.
- Private accounts, stories, profile URLs and general share/redirect URLs are unsupported. No Instagram password/cookie is accepted or stored.
- Missing captions require text from the sender; no invented claims, automatic OCR or speech transcription is added. A source publication date is retained when available; the receipt time is used only when the provider supplies no publication date.
- Known aliases for the user's prohibited outlets are rejected before downloads. Existing named-source checks also apply. Original album publication revalidates the final caption/source.
- Imported media live in the private `instagram-imports` bucket. Source files are uploaded to the sender's private bot conversation to obtain stable bot-specific Telegram file IDs. They are never published before an explicit approved/current revision or immediate owner action.
- The existing news `source_url` uniqueness rule is retained. Imports use an internal unique URI; original URL and author remain in the private import job. Public-source deduplication never overwrites another account's private draft.

## Queue and publication safety

`instagram_import_jobs` is a distinct durable queue. A gated minute cron polls existing runs and resumes bounded batches; it does not submit a second run for the same registered job. Manual status refresh uses the same queue and never causes an automatic paid retry. Disabled settings prevent queue processing.

Original media and mode are included in the existing sealed editorial version/hash. Changing media, slide selection or output mode invalidates approval/scheduling. Publication still claims a single story through `claim_editorial_publication_v2` and starts through the existing atomic send gate.

Albums use groups of 2–10; 11 slides split into 9+2. All groups remain one queue item. Long captions are preserved in reply messages rather than silently discarded. Every publication part stores its Telegram message IDs; the first message remains the primary receipt, so infographic replies can refer to the original story. Any ambiguous/partial result stops as unknown and is not automatically repeated. An explicit first-send 429, before any media have been sent, may use the existing safe retry mechanism.

Original/derived sources stay private until publication. After a successful publication, the public site's `image_url` is updated to a durable public preview; it does not depend on an expiring source URL. Thumbnail failure does not repeat channel publication.

## Files and deployed state

- Shared modules: `instagram-media.mjs`, `instagram-provider.mjs`, `instagram-import.mjs`, `instagram-bot.mjs`, `instagram-album-publication.mjs`.
- New function: `radin-instagram-import`.
- Narrow integration points: Telegram webhook, shared preview, graphic worker, publication function, assistant callback whitelist, redirect-error handling in the bounded fetch helper, optional editorial payload types.
- SQL: `instagram-import.sql`, `instagram-editorial.sql`, `instagram-scheduler.sql`.
- Service-only tables, functions and explicit RLS policies; no new public/client secret or anonymous queue access.

Verified releases: webhook v97, graphic worker v94, publication v49, import worker v3. Existing preview queue, money caps, quota policy and source flows retained. No Git commit was made.

## Validation and remaining dependency

159 unit tests pass, including original Telegram/publication coverage and new URL/author filters, carousel order, duplicate identities, bounded billing, private role denial, original/creative choices, safe long captions, first-send 429 versus partial-send uncertainty, stable site thumbnails and disabled-worker authentication. Isolated PGlite tests cover private schema/RPC permissions, serialized provider holds, actor-bound deduplication, single materialization and immutable album approval. Existing budget-policy tests pass.

The real project passed a rollback-only import/materialization/seal smoke test without retaining any sample job/story. Live endpoints reject unauthenticated POSTs; webhook health is 200. Release bundles were read back for verification. Database advisors show no new warnings; the existing unrelated leaked-password-protection warning remains.

The final timing-only optimization was initially rejected by automatic approval review. A comparison proved all code outside the two Instagram import functions identical; the scoped retry was accepted. Source-alias additions were similarly compared to live code before release.

**Remaining:** the user must register/configure the provider account. Real provider parsing, download reliability and delivery with a genuine public Instagram photo/reel/mixed carousel cannot be validated until that credential and test content are available. Keep the feature disabled until then. Account-specific actor schema/pricing or media delivery differences may require a small adapter adjustment; end-to-end availability is not yet asserted.


Credential probe follow-up: import worker v4 adds a read-only configuration probe after existing internal authorization. It returns only booleans and Apify HTTP status, never secret values or account data; `/v2/users/me` is used only when a nonempty token exists. Test confirms unauthorized requests cannot reach it. A live probe reported bot_configured=true and provider_configured=false, even after worker refresh. The screenshot confirms the spelling of the secret name but does not establish that it was saved in project gtbrkufbsllbosdyogfx. No paid Actor request or feature activation occurred.

به‌روزرسانی صف، بسته و هزینهٔ مستقل هر حساب: [راهنما](instagram-queue-and-own-costs.md).
