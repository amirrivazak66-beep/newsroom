import {withTomanDisplay} from './toman-display.mjs';
export const instagramProductionMarkup=id=>({inline_keyboard:[[{text:'📤 اصل رسانه و کپشن — بدون تغییر گرافیکی',callback_data:'igp:direct:'+id}],[{text:'🏷 واترمارک با تأیید جانمایی',callback_data:'igp:watermark:'+id}],[{text:'🎨 بازتولید پوستر از تصویر و کپشن',callback_data:'igp:design:'+id}]]});
export async function handleInstagramProduction({db,telegram,answerCallback,update,staffIds,botToken,waitUntil,deliverPreview,request}){
 const cb=update.callback_query,data=String(cb?.data||''),legacy=data.match(/^ig:mode:([a-f0-9-]{36}):(original|poster)$/i)||((m)=>m?[m[0],m[1],'poster']:null)(data.match(/^ig:photo:([a-f0-9-]{36}):[0-9]{1,2}$/i));
 if(!data.startsWith('igp:')&&!legacy)return false;
 const actor=String(cb?.from?.id||''),chat=cb?.message?.chat;
 if(!staffIds.map(String).includes(actor)||chat?.type!=='private'||String(chat.id)!==actor){await answerCallback(String(cb?.id),'فقط مدیر و دستیار فعال در گفت‌وگوی خصوصی.');return true;}
 telegram=withTomanDisplay(db,telegram);await answerCallback(String(cb.id));
 const parts=data.split(':'),action=legacy?(legacy[2]==='original'?'direct':'design'):parts[1],id=legacy?legacy[1]:parts[2];
 const uuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v||'');
 const send=(text,rows=[])=>telegram('sendMessage',{chat_id:chat.id,text,reply_markup:{inline_keyboard:rows},disable_web_page_preview:true});
 const call=request|| (async body=>{const r=await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/radin-instagram-production',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'x-radin-telegram-secret':Deno.env.get('TELEGRAM_WEBHOOK_SECRET')},body:JSON.stringify(body),signal:AbortSignal.timeout(115000)});return r.json();});
 const rpc=async(action,id,count=1)=>{const r=await call({actor:Number(actor),action,id,count});if(!r||r.error)throw Error(r.error||'production_unavailable');return r;};
 const errors={source_changed:'محتوا یا نسخه تغییر کرده است؛ روش آماده‌سازی را دوباره از همین خبر انتخاب کنید.',story_locked:'خبر منتشر، زمان‌بندی یا درگیر ارسال شده است؛ تغییر گرافیکی انجام نشد.',poster_max_10:'در این مسیر حداکثر ۱۰ اسلاید خوانده می‌شود؛ اصل آلبوم را می‌توانید بدون طراحی بفرستید.',poster_thumbnail_required:'برای طراحی از ویدئو، تصویر بندانگشتی لازم است. مسیر اصل رسانه همچنان در دسترس است.',quote_expired:'مهلت استعلام تمام شده است؛ استعلام تازه بگیرید.',job_unavailable:'درخواست متعلق به این حساب پیدا نشد.'};
 const report=async job=>{
  if(!job)throw Error('production_unavailable');
  const back=[{text:'↩️ انتخاب مسیر؛ اصل رسانه بدون هزینهٔ طراحی',callback_data:'igp:menu:'+job.item_id}],status=[{text:'🔄 وضعیت همین درخواست',callback_data:'igp:status:'+job.id}];
  if(job.state==='quoted'){
   await send('💳 استعلام بازتولید پوستر — جدا از اینفوگرافیک\n'+job.input_snapshot.title+'\n\nتصویر قابل خواندن: '+job.input_snapshot.media.length+'\nپوستر خروجی: '+job.output_count+'\nسقف برآورد خواندن همهٔ تصاویر، ترکیب با کپشن و بازنویسی: $'+Number(job.cap_usd).toFixed(3)+'\nطراحی قالب سرمه‌ای و طلایی با عکس موجود: بدون هزینهٔ تولید تصویر AI؛ هزینهٔ زیرساخت و انتقال جداست. مبلغ واقعی بر اساس مصرف ثبت می‌شود.\nویدئو فقط از تصویر بندانگشتی خوانده می‌شود؛ گفتار یا همهٔ فریم‌ها در این مرحله بررسی نمی‌شوند.\nپس از تأیید هزینه، متن پیشنهادی را پیش از ساخت می‌بینید. تا تأیید، خواندن پولی یا طراحی شروع نمی‌شود. اگر ارزش محتوا با هزینه نمی‌خواند، مسیر اصل رسانه را انتخاب کنید.',[[{text:'✅ تأیید هزینه و خواندن محتوا',callback_data:'igp:read:'+job.id}],back]);return;
  }
  if(job.state==='review'){
   const copy=job.copy;await send(('📝 متن پیشنهادی پوستر'+(job.outputs?.length?' — '+job.outputs.length+' از '+job.output_count+' ساخته شده است':'')+'\n'+copy.posters.map((p,i)=>(i+1)+' — '+p.headline+'\n'+p.body+(p.highlight?'\n'+p.highlight+' | '+p.highlight_label:'')).join('\n\n')+'\n\nکپشن پیشنهادی:\n'+copy.caption).slice(0,3650)+'\n\nاین متن از تصاویر و کپشن استخراج شده؛ بازبینی اعداد و ادعاها پیش از انتشار با شماست. ساخت قالب هزینهٔ تصویرسازی AI ندارد.',[[{text:'✅ تأیید متن و ساخت پوسترها',callback_data:'igp:render:'+job.id}],back]);return;
  }
  if(job.state==='ready'){await send('🎨 '+job.output_count+' پوستر آماده شد و پیش‌نمایش‌ها در همین گفت‌وگو قرار دارند.\nبرای نمایش کپشن و دکمهٔ تأیید صف، خروجی را انتخاب کنید. هنوز هیچ خبری منتشر نشده است.',[[{text:'✅ استفاده از خروجی و نمایش تأیید صف',callback_data:'igp:apply:'+job.id}],back]);return;}
  if(job.state==='applied'){await deliverPreview(db,job.item_id,chat.id,botToken,true);return;}
  if(job.state==='failed'&&job.error_code==='poster_source_design_requires_rebuild'&&job.copy){
    await send('طرح گرافیکی قابل بازتولید ساخته نشد. متن ذخیره شده است؛ خواندن پولی تکرار نمی‌شود و چیزی منتشر نشده است.',[[{text:'🛠 رفع خطا؛ بررسی همین درخواست',callback_data:'igp:repair:'+job.id}],[{text:'🛠 پشتیبانی ۲۴ساعته',callback_data:'rpr:home'}],status,back]);return;
  }
  await send('🎨 وضعیت بازتولید پوستر: '+job.state+(job.error_code?'\nکد پیگیری: '+job.error_code:'')+'\n'+(['failed','unknown'].includes(job.state)?'این مرحله کامل نشده است؛ خواندن پولی خودکار تکرار نمی‌شود. می‌توانید اصل رسانه را برای صف انتخاب کنید.':'پردازش ثبت شده است؛ وضعیت را از همین دکمه بررسی کنید.')+'\nخبر منتشر نشده است.',[...(job.state==='failed'&&job.copy?[[{text:'🛠 ادامهٔ ساخت از متن ذخیره‌شده؛ بدون خواندن پولی مجدد',callback_data:'igp:render:'+job.id}]]:[]),status,back]);
 };
 try{
  if(!uuid(id))throw Error('invalid_action');
  if(['menu','design','watermark'].includes(action)){
   const r=await db.from('news_items').select('id,title,instagram_media,telegram_chat_id,published,review_status,publication_state,instagram_import_id').eq('id',id).eq('telegram_chat_id',actor).maybeSingle(),item=r.data;
   if(r.error||!item||item.published||item.review_status==='rejected'||item.publication_state!=='idle')throw Error('story_locked');
   if(action==='menu'){await send('📥 روش آماده‌سازی همین پست\n'+item.title+'\nهر مسیر فقط پیش‌نمایش می‌سازد؛ ورود به صف و انتشار به تأیید جدا نیاز دارد.',instagramProductionMarkup(id).inline_keyboard);return true;}
   if(action==='design'){let n=item.instagram_media?.length||1;if(item.instagram_import_id){const source=await db.from('instagram_import_jobs').select('media').eq('id',item.instagram_import_id).eq('actor_id',actor).maybeSingle();if(source.error||!source.data?.media)throw Error('source_unavailable');n=source.data.media.length;}await send('🎨 بازتولید پوستر از تصویرها + کپشن\nاین گزینه پوستر خبری می‌سازد و از اینفوگرافیک جداست.\nهمهٔ تصاویر منبع خوانده می‌شوند؛ تعداد خروجی را انتخاب کنید تا هزینه به تومان نمایش داده شود. هنوز هزینه‌ای ایجاد نشده است.',[[{text:'یک پوستر جمع‌بندی — استعلام هزینه',callback_data:'igp:quote:'+id+':1'}],...(n>1&&n<=10?[[{text:n+' پوستر اسلایدی — استعلام هزینه',callback_data:'igp:quote:'+id+':'+n}]]:[]),[{text:'↩️ انتخاب مسیر دیگر',callback_data:'igp:menu:'+id}]]);return true;}
   await send('🏷 تأیید واترمارک و جانمایی\nلوگو در نوار جداگانه زیر کادر اصلی قرار می‌گیرد؛ تصویر و تیتر اصلی بریده یا پوشانده نمی‌شوند. برای ویدئو، این ناحیه در تمام فریم‌ها بیرون محتواست. این روش تشخیص هوشمند متن یا چهره نیست و به خواندن پولی تصویر نیاز ندارد.\nبدون طراحی پوستر و بدون مصرف جدید OpenAI؛ پردازش و انتقال Cloudinary سهمیه مصرف می‌کند و قیمت دقیق آن اینجا مشخص نیست.\nپس از تأیید، نسخهٔ واترمارک‌شده برای بازبینی آماده می‌شود؛ انتشار جداگانه تأیید می‌خواهد.',[[{text:'✅ تأیید نوار امن و ساخت پیش‌نمایش',callback_data:'igp:wmconfirm:'+id}],[{text:'📤 اصل رسانه؛ بدون واترمارک',callback_data:'igp:direct:'+id}],[{text:'↩️ انتخاب مسیر',callback_data:'igp:menu:'+id}]]);return true;
  }
  if(action==='quote'){const count=Number(parts[3]);if(!Number.isInteger(count)||count<1||count>10)throw Error('invalid_action');await report((await rpc('quote',id,count)).job);return true;}
  if(action==='status'){await report((await rpc('status',id)).job);return true;}
  if(action==='repair'){
    const support=[{text:'🛠 پشتیبانی ۲۴ساعته',callback_data:'rpr:home'}];
    const status=[{text:'🔄 وضعیت همین درخواست',callback_data:'igp:status:'+id}];
    const found=await db.from('instagram_poster_jobs').select('id,item_id,source_revision,state,error_code').eq('id',id).eq('actor_id',Number(actor)).maybeSingle();
    const j=found.data;
    if(found.error||!j){await send('این درخواست در حساب شما پیدا نشد.',[support]);return true;}
    if(j.state!=='failed'||j.error_code!=='poster_source_design_requires_rebuild'){
      await send('وضعیت درخواست تغییر کرده؛ برای جلوگیری از پردازش تکراری، وضعیت فعلی را ببینید.',[status,support]);return true;
    }
    const current=await db.from('news_items').select('id,editorial_revision,published,review_status,publication_state,scheduled_at').eq('id',j.item_id).eq('telegram_chat_id',actor).maybeSingle();
    const n=current.data;
    if(current.error||!n||n.published||n.scheduled_at||n.review_status==='rejected'||n.publication_state!=='idle'||n.editorial_revision!==j.source_revision){
      await send('نسخهٔ خبر تغییر کرده یا در صف انتشار است؛ درخواست جدیدی ثبت نشد.',[status,support]);return true;
    }
    const bits=new TextEncoder().encode(['poster-support',actor,id,j.source_revision,j.error_code].join('/'));
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bits)),v=>v.toString(16).padStart(2,'0')).join('');
    const eventId=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
    const saved=await db.from('bot_activity').insert({id:eventId,event_type:'instagram_poster_support_requested',item_id:j.item_id,actor:'telegram:'+actor,details:{job_id:id,source_revision:j.source_revision,error_code:j.error_code}});
    if(saved.error && saved.error.code!=='23505'){
      await send('ثبت پیگیری تأیید نشد؛ هیچ پردازش تازه‌ای شروع نشده.',[status,support]);return true;
    }
    await send((saved.error?'پیگیری این نسخه قبلاً ثبت شده.':'درخواست رفع خطای این نسخه ثبت شد.')+' متن ذخیره‌شده برای بررسی حفظ می‌شود. هیچ خواندن پولی یا انتشاری شروع نشده. ثبت پیگیری به معنی آماده‌بودن پوستر نیست.',[status,[{text:'📤 پیش‌نمایش اصل رسانه و کپشن',callback_data:'igp:direct:'+j.item_id}],support]);
    return true;
  }
  if(['read','render','direct','wmconfirm','apply'].includes(action)){
   await send(action==='read'?'خواندن تصاویر و کپشن پس از تأیید هزینه شروع شد؛ نتیجه در همین گفت‌وگو می‌آید.':action==='render'?'ساخت پوستر از متن تأییدشده شروع شد؛ پیش‌نمایش‌ها همین‌جا ارسال می‌شوند.':'آماده‌سازی پیش‌نمایش ثبت شد؛ تأیید صف بعد از آماده‌شدن نمایش داده می‌شود.');
   waitUntil((async()=>{try{const r=await rpc(action==='wmconfirm'?'watermark':action,id);if(['read','render'].includes(action))await report(r.job);else await deliverPreview(db,r.item_id,chat.id,botToken,true);}catch(e){await send(errors[e.message]||'آماده‌سازی کامل نشد؛ تغییری را موفق فرض نکنید. کد: '+e.message,[[{text:'🔄 بررسی درخواست',callback_data:(['read','render','apply'].includes(action)?'igp:status:':'igp:menu:')+id}]]);}})());return true;
  }
  throw Error('invalid_action');
 }catch(e){await send(errors[e.message]||'خواندن یا ثبت انتخاب انجام نشد؛ عملیات موفق فرض نشود. کد: '+e.message);return true;}
}
