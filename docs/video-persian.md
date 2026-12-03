# Persian Instagram video workflow — 2026-12-03

Each imported video now offers «🎬 زیرنویس و ترجمه فارسی». For a carousel, the user first selects a video. A separate confirmation states the $0.03 OpenAI cap for new requests and the independent Gemini/Cloudinary quota and creative-cover cost. The current version supports English speech, video duration up to 180 seconds, and a 20 MiB private source download. Existing original/poster modes remain available.

The service-only `video_persian_jobs` queue snapshots the actor, news revision, selected media index, original Telegram file ID, original private storage path and caption. Enqueue and confirm require own-item access and an active assistant or server-bound owner flag. No user-supplied media URLs, chat targets, pricing or model names are accepted. Public/anonymous and authenticated browser users have no table or RPC access.

The minute scheduler invokes the dedicated worker only for pending stages. Claims are exclusive. Each external stage has a persisted in-progress state; interruption becomes unknown and is not automatically repeated. Revocation and changed/published/sending news stop processing/application. Jobs with uncertain provider or Telegram outcomes are never silently resent. A confirmed output carries a subtitle-job marker so repeated menu clicks reuse the applied result instead of creating a new charged job.

Stages:

1. Inspect actual MP4 duration and audio before charging. Reuse a matching stored transcript where available. Otherwise, reserve through the existing budget guard and make one `whisper-1` request for timed English speech. Price uses $0.006/minute rounded conservatively to whole seconds. Whisper compatibility is deliberately disabled from 2027-02-20, ahead of its documented retirement; a supported alignment model must replace it before then.
2. Translate speech segments and the original Instagram caption, and derive a factual Persian headline from the speech. Source material is untrusted data. The provider cannot choose timestamps, callback actions or destinations. Begin with the existing Gemini model. Only an explicit busy/rate refusal with no candidates or usage can queue one fallback attempt. Network uncertainty does not trigger a retry.
3. The fallback uses `gpt-4o-mini`, JSON output, at most 8,192 output tokens for 180-second requests (4,096 for existing 90-second consent) and a 20,000-byte input limit. The bounded token envelope plus a maximum 180-second transcription stays below the $0.03 OpenAI approval. Actual reported tokens are priced and linked to the existing budget reservation. The user-facing consent retains the deployed wording stating the OpenAI cap and separate Gemini/Cloudinary quotas.
4. Render Persian caption images using pinned Resvg and Vazirmatn Bold. Check text bounds and shrink within a bounded font range rather than clipping. Upload caption images as authenticated assets and apply timed layers to the video in Cloudinary. No caption text, original video or subtitles are made public. Respect the existing 80% Cloudinary-credit cutoff; video-processing credits are separate from OpenAI charges. Verify that audio remains in the output before private storage.
5. Send the actor a private video preview, complete Persian-caption button and «تأیید ترجمه و انتخاب کاور». This does not publish to the channel.
6. On approval, atomically recheck ownership, revision, selected source file and publication state; replace only the chosen video, preserve carousel order and other slides, save Persian caption/headline as edited text, clear stale approval/schedule, and require the existing economic/creative cover choice. The video-derived headline is preserved by the graphic worker. Generated-cover watermark exemptions remain unchanged; normal video watermarking retains its audio guard.

Migration order for a fresh compatible baseline: `video-persian.sql`, `video-persian-labels-retry.sql`, `video-persian-idempotency.sql`, then `video-persian-scheduler.sql`. Applied historical migration statements and exact deployed function snapshots are archived under `supabase/deployments/`.

Verification includes actor privacy, consent before claim, exclusive claims, revision and publication checks, idempotency, multi-slide preservation, no automatic publication, strict translation shapes, timestamp/markup rejection, bounded fallback cost, known busy versus uncertain network handling, and anonymous/authenticated denial. Live sample reused its single prior transcription; translation, private video preview, user approval and creative-cover preparation all completed. The sample remained unpublished. No other old requests were replayed.

تنظیمات ظاهر، اصلاح متن/زمان و پیش‌نمایش مجدد: [راهنما](subtitle-settings.md).

## Duration consent compatibility

New jobs snapshot a 180-second / $0.03 limit. Existing jobs retain their 90-second / $0.02 consent. A job that stopped before transcription specifically with `video_duration_limit_90_seconds` offers «ثبت مجدد تا ۱۸۰ ثانیه» in its status panel. This actor-bound action checks the source revision/publication lock and returns the job to `confirm`; a separate cost approval is still required. No historical failed/unknown job is automatically requeued. The worker records the detected duration even when it rejects an overlong video. Subtitle rendering and cue editing accept up to 160 cues through 181 seconds (one-second transcription tolerance). Daily budgets, ownership, publication controls and source-size limits are unchanged.

## Render checkpoints

Rendering uploads at most six subtitle cue images per invocation, saves `render_progress` with the style revision and next cue, and returns to the rendering queue. The final transformation references all completed cues; partial videos are never delivered. A style revision change starts a separate asset set. This avoids the Edge wall-clock shutdown observed during a 38-cue render. Transcription/translation are reused. Unknown jobs remain stopped unless explicitly recovered by the user; recovery preserves per-video settings.

ویدیوهای ارسالی و فورواردی تلگرام نیز با تأیید مستقل کاربر پشتیبانی می‌شوند: [راهنما](telegram-video-subtitles.md).
