# صف اینستاگرام و هزینهٔ مستقل حساب

«💳 هزینه کارهای AI» برای مدیر و دستیار، هزینهٔ همان حساب در روز ایران را نشان می‌دهد. ردیف‌های رونویسی/زمان‌بندی زیرنویس و ترجمهٔ زیرنویس/کپشن، تعداد، هزینه و میانگین به دلار، تومان و ریال دارند. دلار با شش رقم اعشار نمایش داده می‌شود تا هزینه‌های کوچک صفر دیده نشوند. نرخ هر رویداد از حافظه خوانده می‌شود و هزینهٔ نامشخص صفر فرض نمی‌شود. دستیار همچنان بودجه و سهمیهٔ پوستر خودش را می‌بیند. مدیر یک دکمهٔ جدا برای گزارش کل ربات دارد؛ دستیار به آن دسترسی ندارد.

زیرنویس تلگرام و اینستاگرام برای مدیر و دستیار فعال، در گفت‌وگوی خصوصی و فقط برای خبر متعلق به خودشان فعال است. تأیید هزینه و تأیید نهایی پیش‌نمایش، جدا باقی می‌مانند.

صف قبلاً فقط `telegram` و `website` را انتخاب می‌کرد. اکنون `instagram` نیز در همان چارچوب ظرفیت، فاصلهٔ زمانی، قفل نسخه و سیاست تأیید انتخاب می‌شود. خبرهای دارای ارسال نامشخص/در حال ارسال، ردشده یا فاقد پیش‌نمایش آماده به صف بازنمی‌گردند. دکمهٔ صف و `/queue` فعال‌اند؛ نمایش صف خطای هر زیرپرس‌وجو را پاسخ می‌دهد. دستیار فقط صف خودش را می‌بیند. ارسال نامشخص در یک بخش جدا بدون دکمهٔ بازنشر نمایش داده می‌شود؛ پیش از هر بازیابی باید نتیجه در کانال بررسی شود.

خطای بستهٔ اینستاگرام از محدودکردن تصویر ورودی به مسیر عمومی ناشی می‌شد. ورودی اینستاگرام اکنون از فایل خصوصی اصلی یا بندانگشتی، با تطبیق خبر/مالک/درخواست دریافت خوانده می‌شود؛ لینک امضاشدهٔ منقضی یا URL خارجی جایگزین آن نمی‌شود. سایر خبرها همچنان فقط از مسیر عمومی معتبر پروژه خوانده می‌شوند.

کاور قالبی از عکس و تیتر آماده استفاده می‌کند و تصویر پس‌زمینه یا خلاصهٔ تازه با AI تولید نمی‌کند. متن کامل در کپشن باقی می‌ماند. کاور خلاقانه همچنان فقط با انتخاب صریح کاربر و محدودیت بودجه تولید می‌شود. قانون عدم واترمارک اضافه روی قالب‌ها و کاورها حفظ شده است. دستیار نمی‌تواند برای خبر حساب دیگر بسته بسازد یا عملیات صف انجام دهد.

## Verification

- Tests cover per-actor ledger isolation, stored exchange rates and unknown costs; assistant/owner report routing and existing budget alerts; private Instagram source binding and path restrictions; queue scheduling including Instagram and excluding unknown/rejected rows; and headline/photo template rendering without new model calls.
- All 16 deployed functions were compared against the repository deployment manifest before changes. Updated source, applied SQL and exact deployed bundles are archived together.
- A template endpoint probe with the cron header was rejected by the existing authentication guard (401); authentication was not broadened for the probe. Visual acceptance uses the normal authenticated bot button. No paid AI generation or channel publication was used as a test.
