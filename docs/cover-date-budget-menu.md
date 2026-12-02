# Cover production date and direct budget menu — 2026-12-02

Creative poster/video-cover header now uses `persianWrittenDate(new Date())`. Its Persian calendar and Asia/Tehran timezone come from the existing deterministic formatter. The source `pub_date` stays historical in the database; it no longer supplies the generated cover header date. No date text is delegated to the image model. Existing already-rendered assets are not silently regenerated or charged again.

Owners have a reply-keyboard button «💰 بودجه /budget». Its exact text aliases the existing `/budget` command and opens the existing inline controls for daily/monthly limits, default/per-assistant allocation, creative-poster count, retries, minimum balance and warning percentage. Current budgets and authorization are unchanged. Non-owners cannot use a forged button text; groups remain denied. `/start` refreshes the client's keyboard.

22 targeted tests passed, including Persian cover date with old/missing/invalid source timestamps; Tehran midnight; owner-button viewing without a budget write; assistant denial; existing budget/forwarding flows. Syntax checks passed. Fresh live baselines and reversible diffs proved unrelated code unchanged. The webhook change is exactly one owner-menu line plus one exact-text alias on an existing line.

Automatic approval initially rejected the full webhook file as a broad production replacement. After displaying the two-line diff and proving that reversing it reproduced live v107 byte-for-byte (SHA256 b4e10df011e6fddb1be060d8bbe444ab84e9a8e692cdb2d6044b1cfb258d1fe5), the same deployment tool accepted the scoped release.

Verified live: graphic worker v103; Telegram webhook v108. Both deployed files were read back and matched release source. No AI generation, budget update, Telegram publication or Git commit was performed for verification.
