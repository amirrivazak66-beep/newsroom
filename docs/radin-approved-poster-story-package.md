# Owner-approved posters and the Instagram Story package

Telegram poster approval and Story approval are separate. Version 25 adds a route for an independently reviewed 1080 × 1920 PNG associated with the approved poster, including a poster already applied or published in Telegram if the revision and Telegram file still match. The existing native map/photo Story paths remain intact.

The approved Story receipt lives under `manual_artwork.instagram_story`, with explicit approval, matching `poster_sha256` and `source_revision`, its own PNG hash and private PNG bytes. Loading rechecks ownership, approved poster fingerprint, dimensions and Story hash. It rechecks current news revision and file binding just before private document delivery, never writes a publication state and never calls Instagram. Only the authenticated bot click can request the package; the cron path cannot send a Story. Missing or mismatched approval gets a specific message in webhook v155.

The mechanism is deployed separately from approval of each Story artwork. Keep the 200 px top / 220 px bottom clear for essential lettering and logo; use these areas for nonessential subject illustrations designed for 9:16. Do not copy the Telegram poster wholesale.
