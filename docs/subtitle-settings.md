# تنظیمات زیرنویس ربات

دکمهٔ «🎨 تنظیمات زیرنویس» و دستور `/subtitles` در گفت‌وگوی خصوصی مدیر و دستیار فعال‌اند. این دکمه در تأیید اولیه و پیش‌نمایش ترجمه هم قرار دارد. اگر صفحه‌کلید قدیمی است، `/start` را بفرستید.

مدیر پیش‌فرض مشترک را برای **درخواست‌های بعدی** ذخیره می‌کند. دستیار فقط پیش از تأیید نهایی، تنظیمات ویدیوی خودش را تغییر می‌دهد. ویدیوهای در حال پردازش، تأییدشده، منتشرشده یا دارای وضعیت ارسال نامشخص قابل تغییر نیستند.

با لمس هر دکمه، فهرست کامل گزینه‌های همان ویژگی باز می‌شود. رنگ‌ها نام و علامت رنگ دارند و گزینهٔ انتخاب‌شده با ✓ مشخص است. بازکردن فهرست چیزی را تغییر نمی‌دهد؛ انتخاب مستقیم ذخیره می‌شود. همهٔ مقادیر فعلی در متن پنل هم نمایش داده می‌شوند.

کنترل‌ها:

- رنگ متن: سفید، زرد، فیروزه‌ای، سیاه یا کد `#RRGGBB`.
- رنگ زمینه: سیاه، سرمه‌ای، سفید یا کد رنگ دلخواه؛ شدت زمینهٔ ۰/۳۵/۶۵/۸۵ درصد. صفر یعنی بدون زمینه.
- اندازهٔ کوچک/معمولی/بزرگ (۲۴/۳۲/۴۰ در تصویر زیرنویس ۱۰۲۴ پیکسلی؛ در صورت سرریز کوچک می‌شود).
- وزیرمتن معمولی یا ضخیم؛ جای پایین یا وسط. حداکثر دو خط و جای لوگوی بالا حفظ می‌شود.
- نمایش خطوط زمان‌دار؛ اصلاح متن با `3 | متن جدید` و زمان با `3 | 10.2 | 14.5`، فقط در پاسخ پیام مشخص ربات و تا ۱۰ دقیقه. بازه‌ها داخل ویدیو و بدون هم‌پوشانی باشند.

بعد از تغییر تنظیمات پیش‌نمایش، «🎬 ساخت پیش‌نمایش تغییرات» را انتخاب کنید. پیش‌نمایش قبلی پس از تغییرات قابل تأیید نیست. پردازش فقط از متن و ترجمهٔ ذخیره‌شده استفاده می‌کند؛ OpenAI/Gemini دوباره فراخوانی نمی‌شوند. سهمیهٔ پردازش Cloudinary اعمال می‌شود و هر حساب حداکثر ۱۰ ساخت مجدد در ۲۴ ساعت دارد. دریافت دوبارهٔ پیش‌نمایش یکسان، پردازش جدید نمی‌سازد. انتشار همچنان با تأیید جداگانه است.

قالب‌های اقتصادی و خلاقانهٔ کاور، واترمارک اضافه نمی‌گیرند. تنظیمات زیرنویس فقط روی ویدیو اثر دارند. خروجی پاک زیرنویس با مسیر نسخه‌دار خصوصی ذخیره می‌شود تا واترمارک روی نسخهٔ قدیمی انباشته نشود.

## Implementation / verification

`subtitle-settings.sql` adds service-only defaults, expiring edit prompts, draft revisions and preview receipts. The bot derives actor and owner privileges from the signed Telegram update and existing active staff gate. RPC locks job/news, checks actor, editorial revision, source file, publication lock and draft revision. A transactional trigger vetoes applying an output whose rendered revision differs from the draft. Existing jobs and published news are not backfilled or requeued.

`subtitle-style.mjs` validates allowlisted style values and cue edits. The renderer uses pinned Vazirmatn 33.0.3 fonts and escaped SVG; it accepts no arbitrary font URLs or markup. `processVideoPersian` reuses transcript/translation and renders a separate private `style-N.mp4`; only confirmed private delivery enables final approval. Uncertain rendering/delivery remains stopped under the existing worker policy.

Tests cover RLS, assistant/global isolation, stale revisions, publication locks, rollback of stale preview application, safe colors/fonts/timings and a render stage that cannot access model APIs or budget reservations. No paid production generation or channel publication is used to test this feature. Visual confirmation should use a new unpublished video.
