# Watermark integration — 2026-12-02

Approved raster logo: `bot/media_watermark/assets/radin-watermark.png`. Cloudinary asset `newsroom/radin-watermark-v1`. The approved file is unchanged.

## Flow

`radin-media-watermark` is server-only: requires both service-role bearer + Telegram internal secret, or verified cron secret. Credentials live in Edge Function secrets (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`). Neither credentials nor raw provider errors are returned.

- Graphic worker and editorial preview prepare watermarked poster/video before sealing the version and presenting approval controls.
- Original Instagram album media are transformed before their final editorial preview; photos/videos remain Telegram file IDs. Source files remain private.
- Reels covers and infographics return watermarked derived assets; cached infographics also pass through this step.
- Photo publication, including original-photo publication without a poster, obtains its derived watermark before `start_publication_send`. Failure finishes the attempt as blocked, with no Telegram send.
- No title/caption/queue ordering/AI budget changes. Media changes invalidate the old editorial approval through existing triggers.
- Non-staff/trial accounts keep their existing brand; the Radin watermark is not forced onto them. Admin-panel/RSS items with no Telegram actor can receive image watermarks.

Cloudinary incoming transformation permanently burns the logo into the derived video (14% overlay width, 75% opacity, 10% right inset and 22% bottom inset). Video remains MP4/H264/AAC. Originals/processed assets in Cloudinary use authenticated delivery; the logo is public. Generated public posters keep the project's existing public-storage model.

## Limits and failure handling

- Telegram file download: maximum 20 MiB; processed video maximum 25 MiB. Video duration maximum 180 seconds (validated by Cloudinary's returned metadata). Larger/longer inputs fail closed.
- Image download/output maximum 10 MiB. External original-photo URLs must match the item's stored original image, pass existing public DNS/IP checks, and may not redirect. Private/internal hosts are rejected.
- Stop new transformations at 80% of Cloudinary credit limit. Missing/unreadable quota fails closed. Maximum 60 new watermark jobs per rolling 24-hour window. Cloudinary credits are separate from OpenAI's dollar ledger; no paid AI is called for watermarking.
- `media_watermark_jobs` is RLS-protected, revoked from anon/authenticated, service-role only. Key is version + item + kind + source SHA256. A unique insert claims each source once.
- Ready results are reused. Processing/failed/unknown entries never automatically resubmit. An uncertain Cloudinary upload or private-preview send must be reconciled manually; do not delete the row to force a retry without checking the provider/Telegram receipt.
- Story updates use the original editorial revision as a compare-and-set. A simultaneous edit or rejection prevents replacing the new story version.
- Existing approved/queued items are not bulk edited or republished. For videos prepared before activation, obtain a fresh preview to generate the watermark.

## Verification

Actual Cloudinary transformation tested with a synthetic 4-second 540×960 video containing test bars and a sine-wave audio track, and a synthetic 1080×1350 image. Output video retained dimensions and audio. No private Telegram screen recording was sent to Cloudinary and no test was published to a channel.

Local regression coverage includes bounded downloads, signatures, media magic, no-provider access for unauthorized callers, preserving trial brands, reusing cached output, refusing unknown outcomes, revision conflicts, publication of original photos/posters, blocking before Telegram send on watermark failure, existing album receipts/replies, AI budget controls and source policy.

Private, authenticated `provision_logo` and `self_test` operations support maintenance without public publication. Do not send private user media to the self-test operation without explicit authorization for that content.

Ordinary videos now use the same upper-right logo placement as subtitled videos: width 10% of the frame, 5% top/right margins and 75% opacity. This avoids the previous lower-third placement overlapping source headlines. Image placement and generated-template watermark exclusions are unchanged. Only the central media-watermark service needs deployment for this change. Existing processed file receipts are deliberately not invalidated, so old videos are not automatically regenerated, double-watermarked, resent or charged again. The fixed position is not OCR-based avoidance of arbitrary text anywhere in the frame.
