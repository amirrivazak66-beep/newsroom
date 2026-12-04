# Banner/album infographic studio with explicit stage consent

Use `📊 اینفوگرافیک از بنر و آلبوم` or `/infographics` as an owner or active assistant in a private bot conversation. Existing infographic buttons route staff into this workflow. Photo albums and captionless single banners are collected without an AI call; captioned individual news images can also be opened from their existing infographic button.

## Flow

1. Collect up to ten images in the original Telegram message order. Replayed messages are deduplicated and edits change the snapshot. An eleventh image or an unsupported album attachment blocks the album with an explicit explanation. Opening waits for a short quiet period; later additions invalidate quotes, results and cached confirmations.
2. Quote reading separately. A one-use confirmation runs image-aware analysis using actual image bytes, not just captions. All expected slides must be returned with contiguous indices. Excerpts must appear in the model's transcribed slide text; important unreadable content is flagged rather than guessed. The complete extracted text is viewable alongside the summary.
3. The user approves or edits the summary via an actor/message-bound ForceReply. Edits are explicitly user-authored, require approval again, and invalidate previous research/design tickets. Unreadable slides block automatic approval; a manual user summary can resolve that decision explicitly.
4. After approval, choose source-only design or optional web research. Web research has its own quote and confirmation for both roles. It uses a smaller model, at most two non-preview search calls, real citations and the existing independent-source/prohibited-source validators. Its returned background facts and sources are shown before a separate design confirmation.
5. A design confirmation creates one private infographic. Long copy is rejected for editing before any image-generation request; no reviewed point is silently omitted. Original banner claims remain explicitly unverified. Channel publishing uses a separate exact-snapshot confirmation and standalone publication queue, also available to albums without an already published parent. The legacy reply-to-original flow remains supported separately.

Reading and research each have a $0.05 system-estimate cap; one image design has a $0.10 system-estimate cap. The bot labels these as estimates rather than official invoices. Reading/search token estimates use stored per-event rates ($0.40 input / $1.60 output per million tokens for gpt-4.1-mini); web estimates conservatively include two $0.01 tool calls at most and 8,000 search-content input tokens per call. Cached-token discounts are not assumed. Image costs remain under the existing reference/unknown-cost reporting rules. Unknown costs retain budget holds and are not changed to zero. See https://platform.openai.com/docs/pricing for the price basis; rates must be reviewed when changing models.

## Safety and implementation

- Service-only RLS tables hold albums, slides, source/analysis snapshots and consent tickets. Identity is established by the Telegram webhook and revalidated against active assistants by SQL. A new endpoint also requires both existing internal credentials, and computes owner status from server configuration.
- Tickets are actor/source/stamp bound, valid for 15 minutes and atomically consumed under row locks. Concurrent or repeated confirmations cannot start another provider call. Unknown or running stages are locked rather than automatically retried. Completed artifacts are reused.
- Source changes are checked on quote, run, completion and status. Missing slides, late album arrivals and unsupported attachments are not quietly ignored. Ten-image analysis allows up to 2 MiB per image and 12 MiB combined; owned storage paths or public-fetch/DNS guards protect downloads.
- All external calls use the existing AI budget guard. New `infographic_banner_read` and `infographic_studio_web` rows are recorded against the original news account and historical FX. Failed calls with known token costs remain charged; unknown provider outcomes preserve holds. Existing historical $0.085 research reference estimates are not rewritten.
- Existing source restrictions also apply to transcriptions, manually edited facts and web citations. Only generated Radin studio infographics receive the explicitly authorized branding footer. Ordinary poster/cover watermark rules, original-news receipts and separate video policies are unchanged.
- The legacy infographic endpoint returns only a complete validated cached output; all fresh paid work returns a consent-required response instead of performing automatic web research or design.

Validation uses local PostgreSQL/PGlite fixtures, mocked provider requests and authentication tests. No paid reading, research, image generation or live publication is performed for release testing. Actual recognition quality should be reviewed with a user-confirmed test album.

## Banner request validation and explicit retry

Banner extraction uses a strict Responses JSON schema and explicitly requests JSON in the user input. Safe provider diagnostics retain HTTP status, error code/type and parameter; raw error messages, images and keys are not copied into bot messages.

A fresh, consumed, actor-bound studio confirmation establishes a new manual retry window for that stage, analogous to an explicit new preview request. A quote alone does not reset retries. Exactly one provider reservation is permitted per confirmation. Existing held/unknown reservations block recovery; historical reservations and charges are preserved. Daily, monthly, assistant, minimum-balance and legacy request-count limits still run normally. No paid call is made by deploying the fix or inspecting a failed job.

Ticket retry timestamps use `expires_at - interval '15 minutes'`, matching the deployed table's fixed TTL (there is no ticket `created_at` column). The recovery regression test builds its ticket table directly from the production schema source to catch schema mismatches. Read-only production verification checks the helper without starting or reserving any provider operation.

## Recovering paraphrased extraction points

The full transcript and the selected quote points are validated separately. If all slides are present and valid but the model paraphrases its quote points, the system discards those points and selects only complete consecutive source lines locally (up to 180 normalized characters per slide). It preserves all slide transcripts, records the exact-line method in the extraction metadata, and leaves approval false. Unreadable slides remain subject to the existing manual-review gate. If complete excerpts cannot be obtained for the readable slides, validation still fails; partial summaries are not accepted. It never accepts unsupported numbers or silently treats paraphrases as exact quotes.

A stored failed response may be recovered without a second AI call only after validating it with the same code and verifying job state, source fingerprint/current snapshot, response event identity and exact stored response text. The state transition is conditional, audited, and does not alter the original paid receipt or approve/publish content.

## Existing image after a preflight denial

A budget or unresolved-receipt denial occurs before any provider call. If a valid design was already stored and a later stage is denied at this check, keep the job ready so its existing preview remains visible. Preserve the denial code and all monetary holds. Genuine network/provider uncertainty still produces an unknown state; it is not called a preflight denial. Restoring a cached preview is conditional on the current source, stored JPEG, successful design event and exact job state, with an audit entry and no provider call.

## Telegram preview delivery

A public storage URL is not sufficient proof that Telegram fetched the image. Ready previews download the job-bound JPEG from the project's own `radin-graphics` bucket, verify the expected infographic path, JPEG header and 8 MiB limit, then upload it as multipart `photo` bytes. No external URL download is followed by the bot.

The Telegram adapter preserves FormData and lets fetch set the multipart boundary; existing JSON messages are unchanged. Only a successful Telegram response with a message ID permits sending the output caption and publication controls. Rejection, download failure or uncertain delivery displays an explicit warning; no paid render or automatic upload retry occurs. A user-triggered status refresh can resend the same stored file without AI generation.

## Clean graphic titles and reviewed asset replacement

Workflow status such as “بنر ارسالی (تأیید نشده)” is not injected into the graphic title. Provenance and independent-verification status remain in the bot/caption; source-only content is not falsely marked independently verified.

The internal maintenance route accepts only `install_reviewed_asset` with the existing verified cron credential. It cannot run any AI action. It replaces a ready job's cached JPEG only when the expected current URL, fingerprint, full current source snapshot and row timestamp match. It uploads a separate content-hashed file, preserves captions, approvals, publication state and all budget holds, and writes an audit record. It does not overwrite the old object or send/publish anything.

## Radin logo on generated infographics

The owner explicitly enabled Radin branding for generated infographics only. Studio staff outputs receive the official logo after image generation through a deterministic JPEG/PNG compositor. Economic/paid news posters, covers and ordinary forwarded-video rules are not changed. Existing customer-brand rendering is preserved.

The original image occupies its exact pixel region. A small navy footer is appended, with an alpha-composited official logo on the right, outside all original titles, text, charts and source notes. No Cloudinary transformation or extra AI request is made. The official asset is embedded at a small size, derived from `bot/media_watermark/assets/radin-watermark.png`. JPEG comments carry the current infographic-footer version; applying it again returns the same bytes rather than adding a second footer. Input resolution and memory are bounded. The output cache key includes the branding version.

Internal `brand_existing_asset` uses the same compositor on an already stored ready image, with the same credential, expected-URL, source fingerprint and conditional-update checks as reviewed-asset replacement. Existing objects, monetary holds and publications are preserved; the new cached file is separately hashed and audited. No image-generation operation is invoked.

## Approved contact footer and standalone publication queue

The approved v2 footer adds the exact `@RadinNews | khabarradin.ir` labels with Telegram and web icons beside the official logo. Upgrading a v1 JPEG removes only the known old footer before adding v2, so the canvas does not grow again. Original infographic pixels remain outside the footer region.

A ready preview now offers `✅ تأیید و افزودن اینفوگرافیک به صف انتشار`, including for Telegram albums without a published parent story. Opening the preview creates only an expiring draft snapshot; it never queues or sends a post. The signed private staff callback confirms the exact stored image/caption/channel/source/stamp. Concurrent confirmations deduplicate; stale assets/channels and rejected parents fail closed. Owners can inspect all queue rows; assistants see and manage their own. The main queue panel links to `📊 صف انتشار اینفوگرافیک‌ها`, with Iran dates/times, state and cancellation before send.

A dedicated service-only queue is drained by the existing scheduled publisher under its existing global auto-publish switch. It does not modify the legacy reply-to-original publication path or original news publication receipts. Stored JPEGs are uploaded directly. Captions up to 1024 characters go with the photo; longer captions are kept complete and sent in one reply to the confirmed photo. The photo receipt is saved before the reply. A failed/uncertain reply locks the row unknown and never resends the photo automatically. Expired sending leases become unknown, never queued. No AI calls or budget changes are made by queueing or publication. Both SQL and worker recheck source/access/review status; the worker enforces the existing prohibited-source policy.

Release verification uses mocked Telegram sends and database fixtures. Live review creates at most an unconfirmed draft; it does not confirm a queue entry or invoke publication as a test.
