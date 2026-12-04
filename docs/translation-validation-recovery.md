# Manager recovery for invalid video translations

A completed provider response that fails translation validation is different from a network timeout or an unknown send. The affected job `5cda2018-cc31-4198-b436-50db75a8387c` has a saved 143.403-second transcript, no saved translation or output, and an unchanged unpublished source. Its previous translation response was not persisted, so the exact failing field cannot be reconstructed. The prior unknown budget reservation remains untouched.

Owners can use `/repair` → بررسی خطا → زیرنویس و ترجمه → the job → بازیابی امن / بررسی هزینه → explicit confirmation. They must create a fresh inspection; old tickets marked manual remain immutable. Assistants can inspect their own jobs but cannot authorize recovery or repair other accounts.

Only `video_translation_invalid` with a saved transcript, no translation/output, zero previous fallback attempts, unchanged source/revision, and an unlocked unpublished story qualifies. The quote states a new translation cap of $0.011, charged to the original news account under the normal live budget checks. Prior unknown costs are not treated as zero or released. Confirmation is owner-bound, expires after 15 minutes, checks source stamps again, and is consumed once. Recovery requeues only the translation with the existing transcript and the bounded OpenAI fallback; it never retranscribes, replaces the source, or publishes. A second invalid fallback requires technical review.

New primary translation requests supply a JSON schema with the exact subtitle count and field limits. The provider text receipt is saved before validation. Invalid responses remain stopped, record their usage/validation failure, and require manager consent rather than an automatic paid retry. Unknown-cost invalid responses preserve the reservation as unknown before the usage event can settle it at zero.

Tests exercise manager/assistant isolation, paid quote text, atomic source checks, one-use fallback, rejected timeout recovery, schema counts, and receipt persistence. Existing render-only and Instagram poll-only recovery are unchanged.
