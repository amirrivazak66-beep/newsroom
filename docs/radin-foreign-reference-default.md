# Foreign material: default localization and visual synthesis

- One non-Persian visual: keep the original proportions and non-text pixels. Replace only reviewed text masks with faithful Persian and localized digits. Bind edits to exact source bytes, expected text regions, reviewed reuse basis and protected graphic areas. Both previews show the intact visual in the Radin frame, not a generic replacement.
- Two to ten slides: synthesize into one graphic per format. Approved visual excerpts may be reused, but the original slide order and coverage are traceable. An excerpt that still contains editorial foreign text is not assumed to be translated. The final package carries the Persian headline/summary and source credit.
- The brand frame adapts decorative motifs and label by topic; official Radin logo, website, Telegram tag and independently laid-out 4:5 / 9:16 frames are preserved. The Persian editorial source label can include a verified Persian source name alongside the original name/handle.
- An unverified source may be quoted as such. Show source attribution and the unverified status; moderation/accuracy checks for material sensitive or misleading content remain. A ready private preview does not authorize public publication.
- The production read chooses the route by slide languages and count. The renderer consumes a version-bound, reviewed visual package validated against cached source digests and verifies each output PNG. The live Story route and apply controls reuse the same proof; no additional AI call is initiated by rendering.
- Still needed before promising fully automatic production for arbitrary links: a trusted automated text-mask producer and visual excerpt selector, plus real end-to-end trials for complex albums. Never bypass that gap by silently pasting unreadable source text, claiming supported geometry, retrying paid reading, or auto-publishing.

Tests: `node --test tests/radin-foreign-reference-default.test.mjs`.
