// Stable public error codes. Do not pass raw provider messages to Telegram.
export function providerErrorCode(status,message,fallback){
 if(status===401)return /expired/i.test(String(message))?'ai_api_key_expired':'ai_authentication_failed';
 if(status===403)return 'ai_access_denied';
 if((status===402||status===429)&&/credit|quota|billing|balance/i.test(String(message)))return 'ai_credits_unavailable';
 return fallback;
}
export function previewFailureMessage(reason){
 const saved='خبر ذخیره شده و منتشر نشده است.';
 if(/watermark_|واترمارک/.test(reason))return 'واترمارک کامل نشد؛ نسخهٔ بدون واترمارک منتشر نشد. برای جلوگیری از هزینهٔ تکراری، مدیر وضعیت پردازش را بررسی کند. '+saved;
 if(reason==='poster_choice_required')return 'روش طراحی هنوز انتخاب نشده است؛ «تلاش دوباره» را بزنید و روش را انتخاب کنید. '+saved;
 if(/economic_source_image_required/.test(reason))return 'برای پوستر اقتصادی، عکس خبر لازم است. عکس را همراه خبر بفرستید یا «انتخاب روش دیگر» را بزنید. هزینه‌ای برای ساخت پوستر کسر نشد. '+saved;
 if(/economic_gemini_busy/.test(reason))return 'سرویس آماده‌سازی تیتر موقتاً شلوغ است و تیتر اقتصادی آماده نشد؛ این خطا از دسترسی دستیار یا مبلغ بودجه نیست. کمی بعد «تلاش دوباره» را بزنید و روش اقتصادی را انتخاب کنید. سرویس پولی جایگزین اجرا نشد. '+saved;
 if(/economic_gemini_timeout/.test(reason))return 'پاسخ سرویس آماده‌سازی تیتر در زمان مجاز نرسید؛ کمی بعد دوباره روش اقتصادی را انتخاب کنید. سرویس پولی جایگزین اجرا نشد. '+saved;
 if(/economic_gemini_unavailable/.test(reason))return 'تیتر آماده نشد؛ مدیر سهمیه یا اتصال سرویس را بررسی کند. سرویس پولی جایگزین اجرا نشد. '+saved;
 if(/economic_graphic_edit_requires_creative/.test(reason))return 'برای ویرایش تصویری، ابتدا پوستر خلاقانه AI (پولی) را انتخاب کنید. '+saved;
 if(/ai_budget_assistant_poster_limit/.test(reason))return 'سقف تعداد پوستر خلاقانهٔ روزانهٔ این دستیار رسیده است؛ شمارش بر اساس روز ایران است. پوستر اقتصادی از این سهمیه کم نمی‌شود. '+saved;
 if(/ai_budget_retry_limit/.test(reason))return 'تعداد تلاش مجاز این درخواست تمام شد؛ این خطا مربوط به مبلغ بودجه نیست. برای درخواست دستی جدید «تلاش دوباره» را بزنید و روش طراحی را انتخاب کنید. '+saved;
 if(/ai_budget_daily_limit/.test(reason))return 'سقف هزینهٔ روزانه پر شده است؛ مدیر اصلی سقف روزانه را در /budget بررسی کند. '+saved;
 if(/ai_budget_monthly_limit/.test(reason))return 'سقف هزینهٔ ماهانه پر شده است؛ مدیر اصلی سقف ماهانه را در /budget بررسی کند. '+saved;
 if(/ai_budget_assistant_limit/.test(reason))return 'سقف هزینهٔ روزانهٔ این دستیار کافی نیست؛ افزایش سقف کل به‌تنهایی سهم دستیار را تغییر نمی‌دهد. مدیر اصلی سهم دستیار را در /budget بررسی کند. '+saved;
 if(/ai_budget_minimum_balance/.test(reason))return 'ماندهٔ محاسباتی پس از رزرو به حداقل تعیین‌شده می‌رسد؛ افزایش سقف روزانه این محدودیت را تغییر نمی‌دهد. مدیر اصلی مانده و حداقل را در /budget بررسی کند. '+saved;
 if(/ai_budget_request_limit/.test(reason))return 'سقف تعداد درخواست‌های روزانه رسیده است؛ این محدودیت با سقف مبلغ متفاوت است. '+saved;
 if(/ai_budget_/.test(reason))return 'بررسی بودجه کامل نشد؛ تولید برای حفظ اعتبار متوقف شد. مدیر اصلی /budget را بررسی کند. '+saved;
 if(/ai_api_key_expired/.test(reason))return 'آماده‌سازی متوقف شد: کلید API هوش مصنوعی منقضی شده است. مدیر باید کلید سرویس را در تنظیمات امن سرور جایگزین کند. '+saved;
 if(/ai_authentication_failed/.test(reason))return 'آماده‌سازی متوقف شد: سرویس هوش مصنوعی کلید API را معتبر نمی‌داند. مدیر باید تنظیمات اتصال را بررسی کند. '+saved;
 if(/ai_access_denied/.test(reason))return 'آماده‌سازی متوقف شد: دسترسی سرویس هوش مصنوعی به مدل مجاز نیست. '+saved;
 if(/ai_credits_unavailable/.test(reason))return 'آماده‌سازی متوقف شد: اعتبار یا سهمیه سرویس هوش مصنوعی کافی نیست. '+saved;
 return 'آماده‌سازی در تعداد تلاش مجاز کامل نشد. '+saved;
}
