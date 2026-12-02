# Current rule: no added watermark on generated templates — 2026-12-02

User-mandated rule: economic and paid creative poster/cover templates must never receive an added logo watermark. This supersedes earlier watermark documentation for generated images. Existing template identity (header/footer/channel branding) and source-image pixels are preserved; the removed element is the additional post-render logo overlay seen on the headline in the user's screenshots.

The central media service exempts generated `news/`, reel-cover `instagram/story/`, infographic and generated fallback assets before any Cloudinary upload. Video watermarking and raw-media watermarking retain their approved behavior. Generated video covers remain clean while the underlying video retains its watermark.

Old generated-image overlays can be resolved to their exact original stored asset by matching the historical SHA256 source fingerprint against bounded item-scoped storage listings. There is no image repainting, AI regeneration or cost. Missing originals fail closed. Historical usage/job records are retained.

Preview preparation uses clean poster URLs and attaches clean covers to original Instagram video entries. Publication resolves both normal video covers and original-album video covers, including already prepared legacy URLs, before starting the Telegram send. Single/album media IDs, caption, order and receipt handling are unchanged. Repeated album covers are resolved once per publication. URL validation accepts both historical watermark paths and item-shaped original generated-cover paths.

Verification: 44 regression tests passed; generated economic/creative images and exports make no provider request; exact-original restoration; raw media behavior; clean covers in single video and album send; failure before start/send; existing economic-template access tests. Publisher v57, webhook v107, media service v6 were read back and matched release source. No Git commit.

The sample item's publication state was already `unknown`. It was not edited, retried or republished. Its clean creative original was recovered read-only through the new service exemption and visually checked: the extra headline logo is absent. Local artifact: `/workspace/watermark-preview/creative-cover-no-watermark.png`.
