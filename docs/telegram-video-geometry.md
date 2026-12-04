# Telegram video geometry

The reported mobile-only distortion was investigated using the existing source, subtitled output and watermarked output of the baggage video. All three MP4 files report 720×1280 in both the video track display header and coded sample entry; no non-square pixel aspect box was present. A changed encoded aspect ratio was therefore not observed in that sample.

New subtitle previews and multipart watermark uploads explicitly provide Telegram with the display width and height read from the MP4 video track. The reader handles version 0/1 track headers and rotated display matrices, and does not search arbitrary media payload strings. It reports coded dimensions and pixel aspect metadata for diagnostics.

The Telegram response must contain a proportional video aspect ratio (within 1%). A mismatch stops the ready/review receipt and records an uncertain operation; no automatic resend or channel publication is attempted. A proportional server resize is accepted. Watermark receipts store the confirmed intended width and height alongside the file ID, so subsequent reuse has a correctly registered Telegram file.

The internal authenticated `inspect_subtitle_geometry` operation accepts a subtitle job UUID and returns only geometry from its source, translated and watermarked private storage files. It does not expose signed URLs, upload media, generate AI, modify stories or publish messages.

This change supplies upload metadata; it does not re-encode video or repair already-sent channel messages or older cached Telegram file IDs. Cloudinary subtitle rendering remains an encoding stage. The phone playback result must be verified with a newly uploaded output on the affected mobile client; desktop or metadata checks alone cannot prove the mobile client display.

Validation covers portrait/landscape/square files, rotated and version-1 headers, malformed containers, pixel-aspect diagnostics, proportional Telegram resizing, rejection of square fallback metadata, and the actual subtitle delivery path. No live channel publication or paid AI generation was used for this investigation.

## Re-send an existing affected video privately

Internal authenticated `preview_subtitle_geometry` accepts the subtitle job UUID and uploads the existing watermarked MP4 again with explicit display dimensions and its existing generated cover. The destination comes only from the linked active staff account; no caller-provided chat or media URL is used. It does not modify the news, clear unknown publication state, generate AI, add another watermark or publish to a channel. A unique receipt in `media_watermark_jobs` prevents duplicate private sends; uncertain sends remain locked for review. A correctly proportioned Telegram video receipt is required before recording success.
