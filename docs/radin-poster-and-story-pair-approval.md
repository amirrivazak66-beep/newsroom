# Confirm the manual Telegram poster and Story as a single package

Live producer v28 and Telegram webhook v157. The former last-step failure was structural: manual poster delivery saved only the Telegram receipt, so after applying or publishing the exact Telegram art, the Story click had no separately approved portrait artifact to release.

From this version, supply the independently laid out 1080 × 1920 PNG with the manually approved Telegram design, in the same approval package. Validate it and bind it to the exact approved poster SHA and source revision **before** any Telegram poster delivery. Persist the Story proof in the ready receipt rather than discarding it. Show «بسته اینستاگرام» on that ready preview. Only an authenticated staff click requests the private PNG document; there are no automatic Instagram posts, no extra paid AI calls, and no docs sent just because a Telegram poster is published.

Intentionally Telegram-only work needs a separate explicit `manual_artwork.telegram_only: true` approval, not a missing attachment. A separately delivered private Story and the native approved geographic renderer retain their existing safe lanes. Previously published items with no paired Story remain unchanged until a matching reviewed portrait file is attached. Wrong sizes, hashes, stale revisions and missing approval stop before poster delivery.

Artwork and source payloads are not stored in this commit. Platform-specific margins remain 200px top and 220px bottom for essential content; use nonessential topical art there.
