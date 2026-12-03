# زیرنویس فارسی ویدیوی تلگرام

مدیر و دستیار فعال می‌توانند ویدیو را در گفت‌وگوی خصوصی ربات ارسال یا فوروارد کنند. ویدیوی MP4 ارسال‌شده به‌صورت فایل هم پذیرفته می‌شود. در نبود کپشن، عنوان موقت «ویدیوی ارسالی» ثبت می‌شود؛ پس از ترجمه، تیتر از گفتار گرفته می‌شود.

ربات پیش از آماده‌سازی کاور این انتخاب‌ها را نشان می‌دهد:

1. ترجمهٔ گفتار و زیرنویس فارسی روی ویدیو؛ سپس نمایش تنظیمات و تأیید سقف هزینه.
2. فقط ترجمهٔ کپشن انگلیسی یا عربی از مسیر قبلی.
3. ادامه بدون زیرنویس و ترجمه از مسیر قبلی.

زیرنویس از گفتار انگلیسی، حداکثر ۱۸۰ ثانیه و فایل MP4 تا ۲۰ MiB پشتیبانی می‌کند. سقف تأیید OpenAI برای درخواست جدید $0.03 است؛ مصرف واقعی ثبت می‌شود. سهمیهٔ پردازش و هزینهٔ کاور جداست. اصل ویدیو فقط پس از تأیید هزینه دریافت می‌شود. تنظیمات مشترک و اختصاصی، ساخت مرحله‌ای، حفظ صدا و پیش‌نمایش همان قابلیت اینستاگرام هستند. کاربر پس از بررسی خروجی، ترجمه را تأیید و روش کاور را انتخاب می‌کند؛ انتشار خودکار انجام نمی‌شود.

## Implementation

`video-persian-telegram.sql` snapshots `source_kind`, actor, source file and editorial revision. The original Instagram enqueue is preserved behind a service-only delegate. Claiming, draft editing, duration extension and application share an actor-bound source matcher. Applying a Telegram result updates the existing `video_file_id` and a private-job reference; it does not convert the news into an Instagram album. Applying an Instagram result preserves its existing behavior.

`telegram-video-source.mjs` accepts only the snapshotted Telegram file ID. `getFile` is called only in the confirmed transcription stage; paths reject traversal, URLs and query strings, downloads reject redirects and are bounded at 20 MiB, and the container must have a video track. The original source is cached in the existing private bucket under `tg/<actor>/<job>/source.mp4`. Later render stages use this cache and never download Telegram media again. No bot token or signed file URL is stored in news or sent to clients.

Watermarking resolves the clean subtitle output through an actor/item-bound job reference for both source kinds. The existing top-right subtitle-video logo placement and no-added-watermark rule for generated covers remain in effect. Publication and source revision locks, budgets and uncertain-result handling are preserved.

Tests cover consent ordering, source binding, caching, malicious/oversized paths, Telegram source replacement, stale-preview protection, direct result application, private RPC permissions and Instagram compatibility. No paid real-video generation is used to validate deployment; a new user-submitted Telegram video is needed for visual acceptance.
