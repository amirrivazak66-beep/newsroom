# Read-only subtitle source for the Persian narration pilot

Live video edge worker version 23 adds a review-only way for internal narration QA to read the exact already-rendered MP4. It does not retranscribe, retranslate, rerender, send a Telegram message, or alter the publication state. It requires verified internal maintenance authentication, an active owner account and matching actor/item, the review state and file receipt, matching source and render-style revisions, and the canonical expected storage path. It rejects already published or scheduled work. The link is signed for five minutes and only for that existing file; it is not public or to be included in user messages or commits.

Tests covered wrong-owner rejection, stale content/revised style rejection and five-minute signing of only the canonical path. Live smoke test read an existing 720×1280 MP4 with video and audio tracks. No media or signed URL is included in this repository.
