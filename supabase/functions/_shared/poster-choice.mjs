export function isVideoCoverItem(item){return Boolean(item.video_file_id)||(item.instagram_mode==='original'&&Array.isArray(item.instagram_media)&&item.instagram_media.some(m=>m.type==='video'));}
export function posterChoiceMarkup(itemId,token,video=false,tablePhoto=false){
 if(!/^[a-f0-9-]{36}$/i.test(itemId)||!/^\w{12}$/.test(token)||!/^[a-f0-9]+$/i.test(token))throw new Error('invalid_poster_choice');
 return {inline_keyboard:[[{text:video?'🎬 کاور اقتصادی':'🖼 پوستر اقتصادی',callback_data:'pstyle:'+itemId+':e:'+token}],...(!video&&tablePhoto?[[{text:'🧾 عکس متنی / جدول',callback_data:'pstyle:'+itemId+':t:'+token}]]:[]),[{text:video?'✨ کاور خلاقانه AI (پولی)':'✨ پوستر خلاقانه AI (پولی)',callback_data:'pstyle:'+itemId+':c:'+token}]]};
}
export function parsePosterChoice(data){const m=String(data).match(/^pstyle:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}):([ect]):([a-f0-9]{12})$/i);return m?{itemId:m[1],style:m[2].toLowerCase()==='c'?'creative':'economic',textTable:m[2].toLowerCase()==='t',token:m[3]}:null;}

export function posterChoiceText(item){
 if(isVideoCoverItem(item))return '🎬 ویدئو ذخیره شد. روش طراحی کاور همین ویدئو را انتخاب کنید:\n\n🎬 کاور اقتصادی: تصویر بندانگشتی خود ویدئو و تیتر Gemini؛ بدون تصویرسازی پولی AI. سهمیهٔ Gemini به حساب شما وابسته است.\n✨ کاور خلاقانه AI (پولی): طراحی کاور با مصرف اعتبار و رعایت بودجهٔ حساب.\n\nکاور همراه ویدئوی واترمارک‌شده در پیش‌نمایش و انتشار استفاده می‌شود. تا انتخاب شما طراحی شروع نمی‌شود.'+(item.image_url||item.original_image_url?'':'\n⚠️ برای کاور اقتصادی تصویر ویدئو لازم است؛ ویدئو را همراه تصویر بندانگشتی ارسال کنید.');
 return 'خبر ذخیره شد. روش ساخت پوستر همین خبر را انتخاب کنید:\n\n🖼 اقتصادی: عکس خود خبر و تیتر Gemini؛ بدون تصویرسازی پولی. سهمیهٔ رایگان Gemini به حساب شما وابسته است.\n✨ خلاقانه AI: طراحی تصویر با مصرف اعتبار.\n\nتا انتخاب شما هیچ تولیدی شروع نمی‌شود.';
}
