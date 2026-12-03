export function videoPersianMarkup(itemId){return {text:'🎬 زیرنویس و ترجمه فارسی',callback_data:'ig:fa:start:'+itemId};}
export function videoPersianState(state){return ({confirm:'منتظر تأیید هزینه',queued:'در صف',transcribing:'در حال استخراج گفتار',transcribed:'گفتار آماده؛ منتظر ترجمه',translating:'در حال ترجمه',translated:'ترجمه آماده؛ منتظر ساخت ویدیو',rendering:'در حال ساخت ویدیوی زیرنویس‌دار',rendered:'خروجی آماده؛ منتظر پیش‌نمایش',delivering:'در حال ارسال پیش‌نمایش',review:'آمادهٔ بازبینی و تأیید',applied:'ترجمه تأیید شده؛ انتخاب کاور',unknown:'نتیجهٔ مرحله نامشخص است؛ برای جلوگیری از هزینه یا ارسال تکراری خودکار تکرار نمی‌شود',failed:'این مرحله ناموفق بود؛ خودکار تکرار نمی‌شود',cancelled:'خبر تغییر کرده یا دسترسی لغو شده؛ پردازش متوقف شد'})[state]||'وضعیت نامشخص';}
export async function handleVideoPersian({db,telegram,answerCallback,update,actor,chat,ownerIds,offerPosterChoice}){
 const cb=update.callback_query,data=String(cb?.data||'');if(!data.startsWith('ig:fa:'))return false;
 const match=data.match(/^ig:fa:(start|pick|confirm|status|caption|apply|extend):([a-f0-9-]{36})(?::(\d{1,2}))?$/i);
 if(!match){await answerCallback(String(cb.id),'گزینه معتبر نیست.');return true;}
 const [_,action,id,indexText]=match,send=(text,extra={})=>telegram('sendMessage',{chat_id:chat.id,text,...extra}),owner=ownerIds.includes(actor);
 await answerCallback(String(cb.id));
 if(action==='start'||action==='pick'){
  const r=await db.from('news_items').select('id,instagram_media,instagram_mode,video_file_id,published,review_status').eq('id',id).eq('telegram_chat_id',actor).maybeSingle(),item=r.data;
  if(r.error||!item||item.published||item.review_status==='rejected'){await send('ویدیوی قابل پردازش متعلق به شما پیدا نشد.');return true;}
  const videos=item.video_file_id&&item.instagram_mode!=='original'?[{index:0,type:'video',file_id:item.video_file_id}]:(item.instagram_media||[]).filter(m=>m.type==='video');if(!videos.length){await send('این خبر ویدیو ندارد.');return true;}
  if(action==='start'&&videos.length>1){await send('کدام ویدیوی این پست زیرنویس و ترجمه شود؟',{reply_markup:{inline_keyboard:videos.map(m=>[{text:'ویدیوی اسلاید '+(m.index+1),callback_data:'ig:fa:pick:'+id+':'+m.index}])}});return true;}
  const index=action==='pick'?Number(indexText):videos[0].index;if(!videos.some(m=>m.index===index)){await send('اسلاید معتبر نیست.');return true;}
  const result=await db.rpc('enqueue_video_persian',{p_actor:Number(actor),p_item:id,p_index:index,p_owner:owner}),job=result.data;
  if(result.error||job?.error||!job?.id){await send('ثبت ترجمه انجام نشد؛ خبر در حال انتشار، تغییرکرده یا خارج از دسترسی است.');return true;}
  if(job.state==='confirm'){const limits=await db.from('video_persian_jobs').select('max_duration_seconds').eq('id',job.id).eq('actor_id',actor).maybeSingle();if(limits.error||!limits.data){await send('دریافت سقف درخواست انجام نشد.');return true;}job.max_duration_seconds=limits.data.max_duration_seconds;}
  if(job.state!=='confirm'){await send('وضعیت همان درخواست: '+videoPersianState(job.state),{reply_markup:{inline_keyboard:[[{text:'🔄 وضعیت ترجمه',callback_data:'ig:fa:status:'+job.id}]]}});return true;}
  await send('🎬 ترجمه و زیرنویس فارسی\nبرای یک ویدیوی انگلیسی، حداکثر '+(job.max_duration_seconds===180?'۱۸۰':'۹۰')+' ثانیه؛ صدای اصلی حفظ می‌شود.\nخروجی: زیرنویس فارسی + ترجمهٔ کپشن + تیتر فارسی بر اساس گفتار.\nسقف مصرف OpenAI این مرحله: $'+(job.max_duration_seconds===180?'0.03':'0.02')+'؛ مبلغ مصرف واقعی در هزینه‌های AI ثبت می‌شود. سهمیهٔ Gemini و پردازش Cloudinary نیز بررسی می‌شود؛ کاور خلاقانه هزینهٔ جدا دارد.\nپس از آماده‌شدن، پیش‌نمایش برای تأیید شما می‌آید؛ انتشار خودکار انجام نمی‌شود.',{reply_markup:{inline_keyboard:[[{text:'🎨 تنظیمات زیرنویس',callback_data:'ig:ss:open:'+job.id}],[{text:'✅ شروع با سقف $'+(job.max_duration_seconds===180?'0.03':'0.02'),callback_data:'ig:fa:confirm:'+job.id}]]}});return true;
 }
 const lookup=await db.from('video_persian_jobs').select('id,state,translation,error_code,item_id,style_revision,rendered_style_revision,max_duration_seconds').eq('id',id).eq('actor_id',actor).maybeSingle(),job=lookup.data;
 if(lookup.error||!job){await send('درخواست متعلق به این حساب پیدا نشد.');return true;}
 if(action==='extend'){const r=await db.rpc('extend_video_persian_duration',{p_actor:Number(actor),p_job:id,p_owner:owner});if(r.error||!r.data){await send('ثبت مجدد ممکن نیست؛ خبر تغییر کرده یا درخواست قابل تمدید نیست.');return true;}await send('سقف این درخواست به ۱۸۰ ثانیه افزایش یافت. سقف مصرف OpenAI: $0.03؛ سهمیهٔ پردازش و هزینهٔ کاور جداست. فقط پس از تأیید شما پردازش شروع می‌شود.',{reply_markup:{inline_keyboard:[[{text:'✅ شروع با سقف $0.03',callback_data:'ig:fa:confirm:'+id}]]}});return true;}
 if(action==='confirm'){
  const r=await db.rpc('confirm_video_persian',{p_actor:Number(actor),p_job:id,p_owner:owner});await send(r.error?'ثبت تأیید انجام نشد.':r.data===true?'ترجمه در صف قرار گرفت؛ پیش‌نمایش پس از آماده‌شدن ارسال می‌شود.':'همان درخواست قبلاً ثبت شده: '+videoPersianState(job.state),{reply_markup:{inline_keyboard:[[{text:'🔄 وضعیت ترجمه',callback_data:'ig:fa:status:'+id}]]}});return true;
 }
 if(action==='caption'){
  if(!job.translation?.caption_fa){await send('ترجمهٔ کپشن هنوز آماده نیست.');return true;}await send('📝 کپشن فارسی\n\n'+job.translation.caption_fa);return true;
 }
 if(action==='apply'){
  if(job.style_revision!==job.rendered_style_revision){await send('تنظیمات تغییر کرده است؛ ابتدا از تنظیمات زیرنویس پیش‌نمایش جدید بسازید.');return true;}
  const r=await db.rpc('apply_video_persian',{p_actor:Number(actor),p_job:id,p_owner:owner});if(r.error||r.data?.ok!==true){await send('اعمال ترجمه انجام نشد؛ خبر تغییر کرده، در حال انتشار است یا نتیجه قبلاً اعمال شده است.');return true;}
  await send('ویدیو و کپشن فارسی ثبت شد. تیتر کاور از گفتار همین ویدیو گرفته شده است؛ روش ساخت کاور را انتخاب کنید.');await offerPosterChoice(r.data.item_id,chat.id,r.data.token);return true;
 }
 const keyboard=job.state==='review'?[[{text:'🎨 تنظیمات زیرنویس',callback_data:'ig:ss:open:'+id}],[{text:'✅ تأیید ترجمه و انتخاب کاور',callback_data:'ig:fa:apply:'+id}],[{text:'📝 کپشن کامل فارسی',callback_data:'ig:fa:caption:'+id}]]:[[{text:'🔄 وضعیت ترجمه',callback_data:'ig:fa:status:'+id}]];
 if(job.state==='failed'&&job.error_code==='video_duration_limit_90_seconds')keyboard.push([{text:'🎬 ثبت مجدد تا ۱۸۰ ثانیه (سقف $0.03)',callback_data:'ig:fa:extend:'+id}]);
 await send('🎬 وضعیت ترجمه: '+videoPersianState(job.state)+(job.error_code?'\nکد پیگیری: '+job.error_code:'')+'\nخبر منتشر نشده است.',{reply_markup:{inline_keyboard:keyboard}});return true;
}
