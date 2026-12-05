# Instagram: original media, optional watermark, and poster reproduction

## Release status (2026-12-05)

Backend and database are installed, but **the three-button Telegram UI is not activated**. Automatic approval review rejected replacement of the large production webhook bundle twice, including after a bounded diff and passing-test evidence. No alternate deployment path was used. The existing webhook remains v147. The importer was restored to its original two-button menu (v17) so it cannot expose unhandled `igp:` callbacks while webhook activation awaits explicit approval.

The reviewed webhook release is saved at `supabase/deployments/pending/radin-telegram-webhook/index.ts`. Canonical sources contain the new UI; `deployments/current` and its manifest describe actual deployed files. After explicit authorization, compare live webhook against archived v147, deploy the pending webhook with the existing paired authentication and `verify_jwt=false`, then update the importer to the three-option menu from `_shared/instagram-import.mjs`. Read back both releases and refresh the manifest. Do not generate paid test content or publish test news as part of activation.

Installed components:

- Migration `20261205105751_explicit_instagram_original_watermark_and_poster_choices`.
- `radin-instagram-production` v1: server-authenticated staff endpoint.
- `radin-media-watermark` v19: explicit no-watermark choices and safe external-band transform.
- `radin-instagram-import` v17: existing menu retained until UI activation.

## Reviewed user flow

Active managers and assistants can choose independently for their own Instagram news item:

1. **Original media and caption:** restores the private import's original media IDs and order, drops generated video covers, and disables added watermarking. No new OCR, image generation or Cloudinary transform. The original Instagram import may already have incurred its separate provider fee. The existing revision-bound preview provides scheduling and approval for the publication queue. Choosing a route never publishes or schedules automatically.
2. **Optional watermark:** first explains and asks approval for processing/quota use. A separate navy band is added BELOW the original frame and the official logo is contained inside it; no headline or source-image area is cropped or overlaid. This is a conservative layout, **not an OCR/face detector**. It avoids per-frame text collisions without paid visual analysis. Cloudinary processing, storage and transfer quota can be used; its monetary cost is not quoted as zero. A final preview still requires publication approval. Source IDs come from the pristine import, so the logo is not stacked on prior outputs.
3. **Poster reproduction:** a distinct workflow and table, not the infographic studio. The user selects one summary poster or a carousel matching the source count, up to 10 sources. A no-charge quote states all images to be read, output count and maximum estimated OCR/copy cost in toman. Only the explicit cost button permits one `gpt-4.1-mini` vision request, combining the caption and all source images. For video, only its thumbnail is read; the flow does not claim to transcribe audio or inspect all video frames. Caption and OCR claims are not independently verified. The resulting copy is shown for separate approval before deterministic navy/gold rendering, with no image-generation charge. Unreadable slides and new numeric tokens fail validation. Font-based typesetting prevents image-model spelling artifacts. WebP is decoded locally to PNG before SVG rendering. Private photo receipts are checkpointed per slide. Ready outputs can be attached to the news item, then require a fresh revision-bound queue approval.

## Costs and safety

The quote cap is `$0.020 + $0.003 × source_count`; it is a conservative estimate, not the final charge or an official OpenAI invoice. Real token usage is recorded under `instagram_poster_read_and_copy` with the stored reporting exchange rate and existing actor budget enforcement. No live paid generation was used to verify this release. Infrastructure/storage/transfer are separate. A failed or uncertain provider receipt is never silently billed as a successful output or automatically retried. Known render-only failures can continue from stored copy without another paid read. Large carousels checkpoint and return for explicit continuation before the worker deadline. Unknown Telegram delivery remains locked.

All mutation RPCs are service-role only, and the HTTP endpoint requires the paired internal bearer and secret headers. Staff status is checked server-side; source ownership, editorial revision, original-media snapshot, publication state and schedules are rechecked transactionally. Published, rejected, scheduled, sending and unknown-publication stories cannot be changed through this feature. Quotes expire after 15 minutes. Repeated consent does not repeat the provider call. New outputs start pending review and have no scheduled time or channel receipt.

Existing rows default to `instagram_processing_choice=legacy`, preserving their current behavior. No historical publication receipts, usage events, quota limits or unknown reservations were removed. The infographic workflow remains independent.

## Verification

362 full-suite tests passed, including the publication and preview queue database checks; 44 targeted tests passed for the new routes, full signed webhook, ownership, staff gating, consent, no-watermark service behavior and boot parsing. Additional focused tests cover source changes and idempotent output adoption. A real WebP Tehran source was converted and rendered locally at 1080×1350 with Persian text and the 153% statistic, with no AI or Cloudinary call. New backend endpoints returned 401 to unauthenticated probes, confirming they boot and retain authorization. Installed edge-function files were read back byte-for-byte. Live Cloudinary quota-consuming processing and paid vision generation remain untested until a user's per-item confirmation.
