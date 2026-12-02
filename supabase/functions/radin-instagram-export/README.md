# Manual Instagram reels cover export

The existing Telegram Instagram package callback invokes this authenticated endpoint.
There is no RSS, scheduler or background trigger for story artwork generation.

- Original stored photograph is composited separately and is never sent for AI alteration.
- OpenAI generates one high-quality abstract navy/blue/gold background per content fingerprint.
- Gemini creates a complete short summary; oversized or unfinished output fails rather than truncating.
- Successful artwork is cached in `radin-graphics/instagram/story-art/` even when another export step fails.
- Retrying identical content reuses artwork; changing title/body produces a new fingerprint and incurs another generation.
- Each request uses the existing server-side AI budget reservation and logs provider usage. Unknown dollar estimates remain null.
- New final image filenames avoid stale CDN/browser images.

Required server secrets: OPENAI_API_KEY, GEMINI_API_KEY, TELEGRAM_WEBHOOK_SECRET,
SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Trusted internal test calls may use RADIN_CRON_SECRET.
Never expose these credentials in a browser or a Telegram callback.

Validation: `node --test tests/story*.test.mjs` from the repository root.

The package now sends a single 1080x1920 reels cover and its caption; no feed-size file is sent.
Three callback variants are supported: 0 editorial, 1 gold frame, 2 headline spotlight.
All variants reuse the same cached artwork for unchanged content. Image quality now uses high with a 95% quality JPEG intermediate to stay within Edge CPU limits; the final 1080x1920 cover is PNG. Older low-quality caches are not reused.

The initial Instagram package callback shows the mode picker and makes no generation request.
Explicit suffix `:0`, `:1`, `:2` generates a templated cover. Suffix `:c` generates the complete creative AI cover.
Creative mode edits the supplied source photo with OpenAI and renders its generated typography directly, without template overlays.
The finished JPEG artwork is cached separately; final center-cropped cover is 1080x1920 PNG.
