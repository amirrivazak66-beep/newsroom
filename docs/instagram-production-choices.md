# Instagram: original media, optional watermark, and poster reproduction

## Release status (2026-12-05)

The three-option Telegram UI is **activated** after the user explicitly approved installation of the reviewed complete main bot file. The webhook v148 and importer v18 were deployed and read back byte-for-byte. The previously blocked release is retained under `supabase/deployments/pending/radin-telegram-webhook/index.ts` as the reviewed activation artifact; it now matches the active webhook. The automatic review rejection was resolved with the user's explicit approval, without an alternate deployment path.

For existing completed imports, use the existing Instagram status/refresh button to display the new three-option menu. New completed imports show it directly. No paid generation, quota-consuming watermark test or channel publication was used for activation. Thirty-one activation checks passed, covering module boot, archived snapshots, signed webhook routing, ownership, staff gating and explicit consent.

Installed components:

- Migration `20261205105751_explicit_instagram_original_watermark_and_poster_choices`.
- `radin-instagram-production` v5: server-authenticated staff endpoint with CPU-bounded render checkpoints.
- `radin-media-watermark` v19: explicit no-watermark choices and safe external-band transform.
- `radin-instagram-import` v18 and `radin-telegram-webhook` v148: three-choice menu activated for private active managers and assistants.

## Reviewed user flow

Active managers and assistants can choose independently for their own Instagram news item:

1. **Original media and caption:** restores the private import's original media IDs and order, drops generated video covers, and disables added watermarking. No new OCR, image generation or Cloudinary transform. The original Instagram import may already have incurred its separate provider fee. The existing revision-bound preview provides scheduling and approval for the publication queue. Choosing a route never publishes or schedules automatically.
2. **Optional watermark:** first explains and asks approval for processing/quota use. A separate navy band is added BELOW the original frame and the official logo is contained inside it; no headline or source-image area is cropped or overlaid. This is a conservative layout, **not an OCR/face detector**. It avoids per-frame text collisions without paid visual analysis. Cloudinary processing, storage and transfer quota can be used; its monetary cost is not quoted as zero. A final preview still requires publication approval. Source IDs come from the pristine import, so the logo is not stacked on prior outputs.
3. **Poster reproduction:** a distinct workflow and table, not the infographic studio. The user selects one summary poster or a carousel matching the source count, up to 10 sources. A no-charge quote states all images to be read, output count and maximum estimated OCR/copy cost in toman. Only the explicit cost button permits one `gpt-4.1-mini` vision request, combining the caption and all source images. For video, only its thumbnail is read; the flow does not claim to transcribe audio or inspect all video frames. Caption and OCR claims are not independently verified. The resulting copy is shown for separate approval before deterministic navy/gold rendering, with no image-generation charge. Unreadable slides and new numeric tokens fail validation. Font-based typesetting prevents image-model spelling artifacts. WebP is decoded locally to PNG before SVG rendering. Private photo receipts are checkpointed per slide. Ready outputs can be attached to the news item, then require a fresh revision-bound queue approval.

## Costs and safety

The quote cap is `$0.020 + $0.003 × source_count`; it is a conservative estimate, not the final charge or an official OpenAI invoice. Real token usage is recorded under `instagram_poster_read_and_copy` with the stored reporting exchange rate and existing actor budget enforcement. No live paid generation was used to verify this release. Infrastructure/storage/transfer are separate. A failed or uncertain provider receipt is never silently billed as a successful output or automatically retried. Known render-only failures can continue from stored copy without another paid read. Each render invocation creates one slide and checkpoints its private receipt. Carousels return to the existing explicit continuation button, using stored copy without a repeated paid read. Unknown Telegram delivery remains locked.

All mutation RPCs are service-role only, and the HTTP endpoint requires the paired internal bearer and secret headers. Staff status is checked server-side; source ownership, editorial revision, original-media snapshot, publication state and schedules are rechecked transactionally. Published, rejected, scheduled, sending and unknown-publication stories cannot be changed through this feature. Quotes expire after 15 minutes. Repeated consent does not repeat the provider call. New outputs start pending review and have no scheduled time or channel receipt.

Existing rows default to `instagram_processing_choice=legacy`, preserving their current behavior. No historical publication receipts, usage events, quota limits or unknown reservations were removed. The infographic workflow remains independent.

## Verification

362 full-suite tests passed, including the publication and preview queue database checks; 44 targeted tests passed for the new routes, full signed webhook, ownership, staff gating, consent, no-watermark service behavior and boot parsing. Additional focused tests cover source changes and idempotent output adoption. A real WebP Tehran source was converted and rendered locally at 1080×1350 with Persian text and the 153% statistic, with no AI or Cloudinary call. New backend endpoints returned 401 to unauthenticated probes, confirming they boot and retain authorization. Installed edge-function files were read back byte-for-byte. Live Cloudinary quota-consuming processing and paid vision generation remain untested until a user's per-item confirmation.


## CPU-limit recovery (2026-12-05)

The first live rendering attempt for job `99cb01e0-a987-4a29-ab00-f6fd3810d285` was terminated by Supabase at 2178 ms CPU (`CPU Time exceeded`), before any output object or private-send receipt existed. The approved OCR/copy remained intact. The bottleneck was the combined original WebP decode/PNG encoding, WASM initialization and raster work in one edge execution. Reading succeeded; this was not an AI-credit failure.

The renderer now reads Telegram's existing bounded JPEG photo rendition instead of decoding/re-encoding original WebP for normal photos. Full original images are still used by the separately approved OCR stage. Raster output keeps the 4:5 aspect ratio at 864×1080 with Persian bold type. One slide is rasterized per invocation. Legacy video thumbnails retain a tightly bounded local WebP fallback.

Migration `20261205113445_instagram_poster_render_cpu_checkpoints` adds persisted render phase/index. Pre-send interruptions (`preparing`, `rasterizing`, `storing`, or `checkpointed`) become a known render-only failure after lease expiry, exposing the existing resume-from-copy button. `sending` or unclassified interruption remains unknown and cannot auto-resend. Every phase transition is checked before work proceeds. Ready receipts are reused, and no quote/reading stage is invoked by rendering recovery. Verified cron maintenance credentials permit status/saved-copy recovery and rendering; they cannot start a paid read.

The affected request was resumed only after verifying no output object, no saved media receipt, unchanged source revision, unpublished/unlocked ownership and retained approved copy. It reached `ready`, one private poster receipt (message 5601), and zero publication. The per-job AI usage count remained one. An initial conservative JPEG pixel guard was adjusted to accept the actual 1440×1798 Telegram photo. The recovered stored PNG was downloaded and checked at 864×1080. The backend HTTP recovery returned 200/ready.

The main webhook remains v148. An optional automatic carousel loop was not installed after deployment review rejected main-file replacement; the existing explicit continuation UI already supports slide-by-slide render recovery. The fix was completed in the worker and database without changing that webhook or introducing an alternate deployment path.


The recovered copy included descriptive words inside the highlight, exposing a fixed-font overflow during visual verification. Highlight text now wraps and sizes inside its own card region; label wrapping is bounded separately. Renderer paths include `jpeg-layout-v2`, so a revised layout cannot point at a previously stored fixed-path image. The earlier private output was preserved in the `instagram_poster_layout_repair` audit record before render-only replacement; neither source text nor its AI receipt was changed. Layout regression tests cover a long `۱۵۳٪ قیمت مسکن` highlight.

Final recovery verification: backend v4 was read back exactly, job `99cb01e0-a987-4a29-ab00-f6fd3810d285` returned to `ready/complete` with one current output and private message 5622. The old message 5601 is retained in the layout-repair audit history. The final stored image was inspected and the statistic/label fit inside separate regions. The news remained unpublished and the per-job AI-read count remained one. The full suite passed 367 tests; 21 final focused checks passed after the layout adjustment.


## Retained-copy length recovery (2026-12-05)

A later independent request, `58b0463b-0c62-4913-90f6-55abd3c67e37`, failed with `poster_copy_too_long`. Its provider response had completed successfully and was retained; the body was 216 characters, exceeding the former runtime limit of 200. Its source revision remained current. This was a copy/layout validation failure, not another renderer CPU interruption.

Provider schemas now enforce explicit field `maxLength` constraints (future body 200, headline 85, highlight 25, label 70). Retained responses use a larger bounded layout envelope with font size, wrapping and vertical-space selection shared between validation and rendering. The complete 216-character body fits in six lines without deleting text or weakening unreadable-slide, source-index, numeric-source and blocked-source checks. Content that cannot fit even at bounded minimum type sizes still fails closed.

Status reads can deterministically revalidate a retained completed response for known layout/length failures and restore `review` using an actor/state/error/timestamp compare-and-swap. They never call a paid provider, render, publish, mutate the provider receipt, or create a new financial event. The existing source/revision checks run before and after recovery. Incomplete responses and unknown/sending/ready/applied states are not rewritten. A successful recovery is audited with `new_ai_calls=0` and still requires the user's separate copy approval before rendering.

The affected job was recovered to `review`, with the complete 216-character body, no error, one existing AI-read event and unpublished news. Backend v5 was read back exactly. No new paid reading or automatic poster rendering was used to recover this request. The existing webhook and Telegram buttons remain unchanged.

The full suite passed 369 tests after this change, including the saved 216-character receipt regression, complete visible-body preservation, factual-number rejection, actor/timestamp compare-and-swap, private endpoint authorization and publication queue checks. The live maintenance status recovery returned HTTP 200/review.

## Approved navy/gold reference alignment (2026-12-05)

The earlier deterministic template simplified the approved reference too far. Backend v6 replaces it with `reference-gold-v3`: a full-bleed photographic header fading into navy, gold topic pill, large cream/gold headline lines, a large numeric metric beside a cream label panel with an angled gold divider, concise summary, source pill, decorative city strokes and centered Telegram/web footer. A single slide no longer shows a redundant 1/1 counter. The renderer uses one Vazirmatn Black font and bounded text sizing; no SVG filters or paid image-generation service is involved. Photographic crop coordinates can exclude original source lettering without obscuring it with a new logo.

Future vision output includes bounded presentation fields and crop coordinates. Existing body, caption and extracted slides are retained, but the full narrative is no longer placed on the image; detailed content remains in the caption. Source names are shown only when supplied, and existing numeric-source validation includes the new display text while excluding geometric crop values.

For job `58b0463b-0c62-4913-90f6-55abd3c67e37`, the previous copy/output was audited before a guarded render-only replacement. The retained text was aligned with the user's approved reference without a new provider read or change to its receipt. The live render returned HTTP 200/ready, private message 5651 and a versioned stored PNG at 864×1080. The stored image was downloaded and visually inspected. A subsequent user action adopted the output; the news remained unpublished, unscheduled and idle at verification. Other routes, the main webhook and the infographic workflow were not changed.

The deployed v6 source was read back byte-for-byte. All 371 tests and both database queue suites passed; 12 focused checks include reference composition, numeric-only highlights, crop validation, retained copy and rendering receipts.

## Explicitly approved artwork delivery (2026-12-06)

The user rejected stretching and generic summary text on a nine-item property checklist, reviewed a new artwork in ChatGPT, approved that exact image, and requested execution. This is a per-item approved asset, not a claim that the generic SVG renderer now produces that artwork for every future story.

Worker v7 adds an internal, owner-only `approved_artwork` action. It validates stored explicit approval, PNG signature and SHA-256 before acquiring an exclusive job lease. The normal status RPC rechecks actor/source revision and publication locks before delivery. No vision/image provider is called. Upload and private Telegram delivery use saved receipts; uncertain sends stop as unknown. Ready receipts are reused, and binary staging is removed after delivery. Existing paid-reading and publication action restrictions remain intact; verified maintenance cannot start a paid read.

The previous applied output/job is preserved. New job `514a199a-2670-42e5-bd78-7e6a683324a1` uses the current source revision and unchanged caption, plus the approved non-absolute headline. Its private photo receipt is message 6285 and its state reached ready/complete with no error. The downloaded public storage bytes match approved PNG SHA-256 `45bce17a47f5d0a6632856b2abe0b01b564663b239a3903aba70e332f87a6585`. The news remained unpublished, idle and unscheduled. A separate apply/show-queue-confirmation button was sent; no channel publication or queue approval was performed by this delivery.

## v8: natural type and standard editorial caption

The existing private Instagram import remains the source of truth: one to ten
cached images or video thumbnails (not full-video or speech transcription),
one summary poster or a corresponding carousel, and one compact Persian
caption from the slide copy plus the default and original captions. New
provider captions are bounded to 780 characters; saved older receipts remain
valid. A missing/unreadable slide blocks approval rather than inventing text.

The reference-gold-v4 template preserves the existing design, renders the
original transparent Radin mark and forbids horizontal glyph scaling. When
source art is text-covered and no clean crop is available, the renderer uses
the template backdrop, not the source lettering. This render does not incur
image-generation costs. The existing private preview, separate apply action,
revision-bound queue confirmation, and publication guards are unchanged.
Worker v8 is active; its source was read back byte-for-byte, and an unauthenticated smoke check returned HTTP 401. All 376 local tests and both queue suites passed. No live paid read, private Telegram send, or queue approval was triggered for this rollout.
An album with existing v3 slide receipts completes on v3 to avoid mixing layouts.

## Approved native table and graphic rebuild (v11)

The approved v6 layout puts the transparent Radin mark beside the art with no separate header. Tables/charts are rebuilt into up to ten ordered native vector label/value cards, and designed graphics into up to six short native key-point cards. Each pair must occur on the same line of the selected source slide transcription. A rebuilt graphic never fetches or pastes the original raster during rendering; true clean photos remain supported. Unreadable data is not guessed. Pending carousels keep their original render version. Private preview and explicit separate queue approval remain unchanged. Production v11 runs this version; approval of this sample does not authorize future graphic changes without a new visual preview.

## Graphic receipt recovery (v12)

Qualitative lists are not numeric tables. Receipt processing keeps matching original pairs, and for malformed nonnumeric groupings uses independently matched verbatim points from that same transcribed slide. Unmatched numeric pairs and ungrounded optional statistics are omitted rather than guessed. The regular checks still reject new numbers in editorial text and unreadable source slides. Existing failed graphic receipts can be recovered into the approval step without new paid reads; neither review nor recovery queues a post. The approved visual theme is unchanged.

## Candidate: generalized editorial infographics (not deployed)

New Telegram quotes and the service boundary request exactly one output, even for an old carousel quote button. Existing job receipts, render/approval/cost gates and separately confirmed queue/publication are unchanged. The reader chooses narrative and subject independently, produces one useful takeaway, and attaches a source-slide index and exact fragment to each visual point. The validator checks each pair on the indicated slide; factual rows with missing evidence or conflicting units are removed rather than synthesized. The application resolves a versioned family and topic icon from its own allowlist. Clean photos may still be used when applicable; reconstructed graphics are generated without pasting the source design. There is no separate AI image generation call.

Treat approved visual changes as new catalogue/rule versions and add correction examples to the regression suite. This is a reviewable learning loop, not automatic model training or unsupervised production changes. Project/brand and delivery format stay separate from subject and narrative. The current brand and format remain Radin Telegram 4:5. Validate both the current production worker and webhook baselines before any rollout; this candidate does not change the live deployment manifest.

### Topic palette and narrative composition are separate (candidate)

Politics, society, sports, economy and the other allowlisted domains choose a Radin-safe full-page background, motif, and icon. The input's narrative independently selects the top-level composition: evidence-first for comparison/trend, headline-first for qualitative summaries, notices and guides, a scoreboard only for two grounded scores, otherwise a text brief. A sports notice remains a notice, not a match score. New topics fall back to a general palette, not content copied from any reference. Keep the integrated logo, right-to-left typography and the Telegram 4:5 output locked. Existing carousels and approved legacy renders keep their geometry. The overview samples are test inputs, not reusable content and are not deployed.

### Publishing preflight for designed sources (candidate)

Classify each source asset separately from its editorial topic. Only a positively identified clean photograph may enter the photo slot of a new output. Chart or table cues override a mistaken photo classification; rebuild validated relationships/data with native vectors and omit unverified ages or other values. Derive a specific topic label from content and reject a detached headline in favour of supported copy. Keep Radin as the visible publishing brand and remove input signatures, detached author lines and source handles, without stripping substantive names or necessary attribution. Fit typography to the reserved box and suppress non-numeric content posing as a metric. The relationship-chart regression is represented by synthetic fixture text, not the user's saved media. Not live until the review sample is approved.

### Global delivery requirement (candidate)

Before a new adaptive image is saved or sent, require the Telegram geometry, the topic and bounded headline, Radin identity, no glyph stretching, and native scene components for structured graphics. Prohibit extra raster images on a designed source; no new model call if the primary layout fails. Try a compliant text brief from the same supported content; if that does not pass, do not deliver this file. The same regression tests are included in the repository Validation workflow on each PR. This is a gate, not automatic publication and not a claim that every possible input is legible or editorially correct.

### Preserve meaningful quantitative axes (candidate)

Rebuilding a chart means preserving its evidence, not merely replacing it with a related qualitative diagram. The interval renderer keeps units, axes and relationship-to-bounds associations, and checks monotonic calibration and bounds. Explicit intervals require grounded pairs; visually traced intervals are approximate and must not be presented as precision predictions. If a meaningful interval axis was detected but interval evidence cannot be validated, block the incomplete design before delivery instead of falling back to relationship cards, dropping numbers, or guessing them. The 13-row age-chart review sample was measured from the user-provided reference and rasterized with the shared interval module; arbitrary image-to-axis extraction is not claimed. No live deployment.
