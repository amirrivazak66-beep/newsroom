# Video cover choice — 2026-12-02

A directly forwarded/uploaded Telegram video follows the existing per-item, nonce-protected economic/creative design choice. Video choices explicitly say «کاور اقتصادی» and «کاور خلاقانه AI (پولی)»; photos retain poster labels. No automatic AI request is queued until the existing atomic style-selection RPC accepts the choice. Existing roles, assistant quotas and monetary limits are retained.

The economic source is the largest available Telegram video cover/thumbnail, already stored by intake; Gemini produces the headline. If no image exists the prompt explains that an economic cover requires a video thumbnail. It does not silently switch to a paid creative image. The creative option uses the existing budgeted creative-poster renderer.

On initial video editorial preview, after watermark preparation and editorial sealing, a standalone cover photo is shown without publication controls. The following video carries that same cover URL and the unchanged video file ID/caption, with edit/regenerate/approval/publication controls. Video regenerate buttons and image-edit action use cover labels. Caption edits reuse the video preview and do not send another standalone cover. A cover delivery failure stops before delivering the video approval controls.

This change does not add a separate 9:16 reel-export stage, change the video itself, alter captions, or change queue scheduling. Cover rendering uses the current chosen economic/creative poster design. The existing Instagram package continues to offer its dedicated reel cover.

Verified: economic/creative labels and paid notice; unchanged callback/nonces; thumbnail requirement; separate cover + same video cover in preview; full caption retained; editing without duplicate cover; failed cover delivery without approval controls; existing forwarding/role/style-selection regressions. No paid AI or channel test publication was executed.

Live: graphic worker v101; Telegram webhook v104. Other production code remains byte-identical outside the scoped choice/preview edits. No Git commit.

## Instagram original-video correction — 2026-12-02

A user screen recording and production metadata showed the missing selection on an Instagram original-media import: the video lived in `instagram_media[]`, with `video_file_id` null and graphic generation disabled. The initial cover change only recognized Telegram's top-level video field.

Original-media mode now detects video slides, keeps the entire original manifest/order, chooses the first video's thumbnail as the cover source and waits for the same nonce-protected economic/creative choice. Photo-only original-media flow is unchanged. Graphic generation remains the existing budgeted worker. Watermark preparation burns the cover image, attaches its public URL to video media entries, and reuses the already watermarked video file IDs. Caption, source files and publication receipts remain unchanged.

Stored-media validation only accepts video covers from this project's watermarked public-image path. Both single `sendVideo` and grouped `InputMediaVideo` requests preserve `cover`. Cover preview and cover regeneration controls are available for original Instagram videos.

`/cover` is available only to private staff accounts. It finds the latest own unpublished video among the latest 20 unpublished items, resets only cover selection with a new nonce and asks economic/creative. It never starts another import or an AI job. Claimed/sending/unknown/sent stories cannot be changed. Users can repair the existing item without reimporting its link.

Verification: 55 relevant tests, including original reel -> pending choice -> no AI queued, mixed-carousel order, photo-only unchanged, video cover carried through single and album publication, long captions still carried by replies, cover preview, existing video-ID reuse, authenticated staff-only `/cover`, and publication receipt/AI budget regressions. Real private user content was not sent to Cloudinary or a channel during debugging.

Live versions: webhook v105; graphic worker v102; publisher v56; watermark service v5. Fresh deployed source was read back and matched the release. No Git commit.
