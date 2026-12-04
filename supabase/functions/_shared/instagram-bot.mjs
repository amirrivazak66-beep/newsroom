import {withTomanDisplay} from './toman-display.mjs';
import {handleSubtitleSettings} from './subtitle-settings-bot.mjs';
import {handleVideoPersian} from './video-persian-bot.mjs';
import {instagramUrl,cleanInstagramCaption} from './instagram-media.mjs';
import {processInstagramImport,offerInstagramMode,instagramSignedImage} from './instagram-import.mjs';
export async function handleInstagramBot({db,telegram,answerCallback,update,staffIds,ownerIds,botToken,providerKey,waitUntil,offerPosterChoice,deliverPreview}){
 telegram=withTomanDisplay(db,telegram);
 const cb=update.callback_query,m=update.message??update.edited_message,actor=String(cb?.from?.id??m?.from?.id??''),chat=cb?.message?.chat??m?.chat,data=String(cb?.data||''),text=String(m?.text??m?.caption??'').trim();
 const command=text.split(/\s+/)[0].split('@')[0],link=(m?.entities||m?.caption_entities||[]).find(e=>e.type==='text_link')?.url||text.match(/https?:\/\/[^\s<>]+/)?.[0]?.replace(/[)\],.!؟،]+$/g,'');
 let instagram=false;try{instagram=['instagram.com','www.instagram.com','m.instagram.com'].includes(new URL(link).hostname.toLowerCase());}catch{}
 const request=command==='/support_errors'||data==='ig:errors'||command==='/cover'||command==='/instagram'||text==='📥 دریافت از اینستاگرام'||data.startsWith('ig:')||instagram;
 const privateStaff=staffIds.map(String).includes(actor)&&chat?.type==='private'&&String(chat.id)===actor;
 if(!privateStaff){if(request){if(cb)await answerCallback(String(cb.id),'دریافت اینستاگرام فعلاً فقط برای مدیر و دستیار، در گفت‌وگوی خصوصی فعال است.');else if(chat)await telegram('sendMessage',{chat_id:chat.id,text:'دریافت اینستاگرام فعلاً برای مدیر و دستیار فعال است.'});return true;}return false;}
 const send=(text,extra={})=>telegram('sendMessage',{chat_id:chat.id,text,...extra});
 if(command==='/support_errors'||data==='ig:errors'){
  if(cb)await answerCallback(String(cb.id));
  const r=await db.from('video_persian_jobs').select('id,state,error_code').eq('actor_id',actor).in('state',['failed','unknown','cancelled']).order('updated_at',{ascending:false}).limit(10);
  await send(r.error?'دریافت خطاها انجام نشد؛ دوباره امتحان کنید.':'🛠 خطاهای زیرنویس همین حساب\n'+(r.data?.length?'برای دیدن علت و راه رفع، درخواست را انتخاب کنید.':'خطای متوقف‌شده‌ای برای حساب شما وجود ندارد.'),{reply_markup:{inline_keyboard:r.error?[[{text:'🔄 تلاش برای دریافت فهرست',callback_data:'ig:errors'}]]:(r.data||[]).map((j,i)=>[{text:(i+1)+' — '+String(j.error_code||j.state).slice(0,45),callback_data:'ig:fa:help:'+j.id}])}});return true;
 }
 if(await handleSubtitleSettings({db,telegram,answerCallback,update,actor,chat,ownerIds}))return true;
 if(await handleVideoPersian({db,telegram,answerCallback,update,actor,chat,ownerIds,offerPosterChoice}))return true;
 const wake=id=>waitUntil(fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/radin-instagram-import',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'x-radin-telegram-secret':Deno.env.get('TELEGRAM_WEBHOOK_SECRET')},body:JSON.stringify({job_id:id}),redirect:'error',signal:AbortSignal.timeout(15000)}).then(r=>r.body?.cancel()).catch(()=>console.error('instagram_wake_failed')));
 if(command==='/cover'){
  const {data:items,error}=await db.from('news_items').select('id,video_file_id,instagram_mode,instagram_media,instagram_selected_index').eq('telegram_chat_id',actor).eq('published',false).neq('review_status','rejected').order('created_at',{ascending:false}).limit(20);
  const item=items?.find(i=>i.video_file_id||(i.instagram_mode==='original'&&Array.isArray(i.instagram_media)&&i.instagram_media.some(m=>m.type==='video')));
  if(error||!item){await send('ویدئوی منتشرنشده‌ای برای انتخاب کاور پیدا نشد.');return true;}
  const token=crypto.randomUUID().replace(/-/g,'').slice(0,12),videoIndex=item.instagram_mode==='original'?item.instagram_media.findIndex(m=>m.type==='video'):item.instagram_selected_index;
  const changed=await db.from('news_items').update({poster_style:'pending',poster_choice_token:token,telegram_generate_graphic:true,graphic_image_url:null,telegram_preview_message_id:null,pending_graphic_prompt:null,...(videoIndex>=0?{instagram_selected_index:videoIndex}:{})}).eq('id',item.id).eq('telegram_chat_id',actor).eq('published',false).not('publication_state','in','(claimed,sending,unknown,sent)').select('id').maybeSingle();
  if(changed.error||!changed.data){await send('خبر در حال انتشار یا بررسی است؛ انتخاب کاور تغییر نکرد.');return true;}
  await offerPosterChoice(item.id,chat.id,token);return true;
 }
 if(command==='/instagram'||text==='📥 دریافت از اینستاگرام'){
  const action=text.split(/\s+/)[1];if(['enable','disable'].includes(action)){
   if(!ownerIds.includes(actor)){await send('فعال‌سازی سرویس فقط در اختیار مدیر اصلی است.');return true;}
   if(action==='enable'&&!providerKey){await send('ابتدا APIFY_API_TOKEN را در Secrets سرور ثبت کنید؛ کلید را داخل ربات نفرستید.');return true;}
   const saved=await db.from('instagram_import_settings').update({enabled:action==='enable'}).eq('id',true);if(saved.error){await send('ذخیرهٔ وضعیت دریافت انجام نشد.');return true;}
   await db.from('bot_activity').insert({event_type:'instagram_import_toggle',actor:'telegram:'+actor,details:{enabled:action==='enable'}});
  }
  const {data:config,error}=await db.from('instagram_import_settings').select('enabled,max_charge_usd,daily_provider_usd,daily_per_actor').eq('id',true).single();
  const {data:costs}=await db.rpc('instagram_import_report',{p_actor:ownerIds.includes(actor)?null:Number(actor)});
  await send(error?'خواندن تنظیمات اینستاگرام انجام نشد.':'📥 دریافت پست و ریلز عمومی اینستاگرام\nوضعیت: '+(config.enabled&&providerKey?'فعال':'غیرفعال / سرویس متصل نیست')+'\nپست چنداسلایدی تا ۲۰ رسانه؛ حساب خصوصی و استوری پشتیبانی نمی‌شود.\nلینک پست را بفرستید؛ سپس بازنشر اصل یا ساخت پوستر را انتخاب کنید. محتوای ناقص منتشر نمی‌شود.\nهزینهٔ دریافت از Apify جدا از اعتبار OpenAI است. سقف هر دریافت $'+config.max_charge_usd+' و سقف روزانهٔ این سرویس $'+config.daily_provider_usd+' است.\n'+(costs?'مصرف ثبت‌شدهٔ امروز: $'+Number(costs.known_usd).toFixed(4)+'؛ '+costs.unknown+' هزینهٔ نامشخص.\n':'')+(ownerIds.includes(actor)?'فعال/غیرفعال: /instagram enable یا /instagram disable':''));return true;
 }
 if(cb&&data.startsWith('ig:')){
  const refresh=data.match(/^ig:refresh:([a-f0-9-]{36})$/i);
  if(refresh){const {data:job,error}=await db.from('instagram_import_jobs').select('id,state,item_id,actor_id').eq('id',refresh[1]).eq('actor_id',actor).maybeSingle();if(error||!job){await answerCallback(String(cb.id),'درخواست متعلق به این حساب پیدا نشد.');return true;}
   await answerCallback(String(cb.id));if(job.state==='complete'){await offerInstagramMode(db,telegram,job.item_id,actor);}else if(['queued','submitted','ready'].includes(job.state)){await send('در حال بررسی همان درخواست؛ دریافت پولی تکراری آغاز نمی‌شود.');wake(job.id);}else await send(({processing:'رسانه‌ها در حال دریافت هستند.',submitting:'درخواست در حال ثبت است.',awaiting_caption:'منتظر متن خبر در پاسخ به پیام ربات هستیم.',failed:'دریافت ناموفق بود؛ برای جلوگیری از هزینهٔ تکراری خودکار تکرار نمی‌شود.',unknown:'نتیجهٔ دریافت نامشخص است؛ مدیر باید آن را بررسی کند.',cancelled:'دریافت لغو شده است.'}[job.state]||'دریافت در حال بررسی است.')+' هیچ خبری منتشر نشده است.');return true;}
  const choice=data.match(/^ig:(mode|photo):([a-f0-9-]{36}):(original|poster|\d{1,2})$/i);if(!choice){await answerCallback(String(cb.id),'گزینه معتبر نیست.');return true;}
  const itemId=choice[2];const {data:item,error}=await db.from('news_items').select('id,telegram_chat_id,published,review_status,instagram_import_id,instagram_media,instagram_selected_index,summary').eq('id',itemId).eq('telegram_chat_id',actor).maybeSingle();
  if(error||!item?.instagram_import_id||item.published||item.review_status==='rejected'){await answerCallback(String(cb.id),'خبر قابل تغییر نیست یا متعلق به این حساب نیست.');return true;}
  if(choice[1]==='mode'&&choice[3]==='poster'){
   const {data:job,error}=await db.from('instagram_import_jobs').select('media').eq('id',item.instagram_import_id).eq('actor_id',actor).maybeSingle();if(error||!job){await answerCallback(String(cb.id),'خواندن رسانه‌ها انجام نشد.');return true;}
   const keyboard=job.media.filter(m=>m.type==='photo'||m.thumbnail_path).map(m=>[{text:'استفاده از تصویر اسلاید '+(m.index+1),callback_data:'ig:photo:'+itemId+':'+m.index}]);await answerCallback(String(cb.id));
   await send(keyboard.length?'تصویر اصلی پوستر را انتخاب کنید؛ سپس روش اقتصادی یا خلاقانه پرسیده می‌شود.':'تصویر مناسب برای پوستر در دسترس نیست؛ عکس را همراه متن به ربات بفرستید.',{reply_markup:{inline_keyboard:keyboard}});return true;
  }
  const original=choice[1]==='mode'&&choice[3]==='original',coverVideo=original&&item.instagram_media.some(m=>m.type==='video'),index=original?(coverVideo?item.instagram_media.findIndex(m=>m.type==='video'):0):Number(choice[3]);if(!Number.isInteger(index)||index<0||index>=item.instagram_media.length){await answerCallback(String(cb.id),'اسلاید معتبر نیست.');return true;}
  let image;
  try{image=await instagramSignedImage(db,{...item,instagram_selected_index:index});}catch{if(original){const first=item.instagram_media[0];const signed=await db.storage.from('instagram-imports').createSignedUrl(first.storage_path,3600);image=signed.data?.signedUrl;}else{await answerCallback(String(cb.id),'تصویر این اسلاید قابل استفاده برای پوستر نیست.');return true;}}
  if(!image){await answerCallback(String(cb.id),'آماده‌سازی رسانه انجام نشد.');return true;}
  const token=crypto.randomUUID().replace(/-/g,'').slice(0,12);
  const saved=await db.from('news_items').update({instagram_mode:original?'original':'poster',instagram_selected_index:index,image_url:image,original_image_url:image,graphic_image_url:original&&!coverVideo?image:null,telegram_generate_graphic:!original||coverVideo,poster_style:original&&!coverVideo?'economic':'pending',poster_choice_token:token,graphic_quality_status:'not_checked',telegram_preview_message_id:null,pending_graphic_prompt:null}).eq('id',itemId).eq('telegram_chat_id',actor).eq('published',false);
  if(saved.error){await answerCallback(String(cb.id),'خبر در حال انتشار یا غیرقابل تغییر است.');return true;}await answerCallback(String(cb.id));
  if(original&&!coverVideo)await deliverPreview(db,itemId,chat.id,botToken,true);else if(!/[پچژگکی]/.test(String(item.summary||''))){await send('زبان متن را برای آماده‌سازی پوستر مشخص کنید؛ پس از آن روش اقتصادی یا خلاقانه پرسیده می‌شود.',{reply_markup:{inline_keyboard:[[{text:'ترجمه انگلیسی به فارسی',callback_data:'processnews:'+itemId+':en'}],[{text:'ترجمه عربی به فارسی',callback_data:'processnews:'+itemId+':ar'}],[{text:'بدون ترجمه، متن اصلی',callback_data:'processnews:'+itemId+':none'}]]}});}else await offerPosterChoice(itemId,chat.id,token);return true;
 }
 if(instagram){
  if(!providerKey){await send('سرویس دریافت اینستاگرام هنوز متصل نیست. مدیر باید APIFY_API_TOKEN را در Secrets سرور ثبت و /instagram enable را اجرا کند. لینک وارد مسیر تولید نشده است.');return true;}
  let canonical;try{canonical=instagramUrl(link);}catch{await send('فقط لینک مستقیم پست یا ریلز عمومی پذیرفته می‌شود؛ لینک پروفایل، استوری و حساب خصوصی پشتیبانی نمی‌شود.');return true;}
  const {data:job,error}=await db.rpc('enqueue_instagram_import',{p_actor:Number(actor),p_shortcode:canonical.shortcode,p_url:canonical.url,p_caption:cleanInstagramCaption(text.replace(link,''))||null});
  if(error||job?.error){await send(job?.error==='instagram_provider_daily_budget'?'سقف بودجهٔ روزانهٔ دریافت اینستاگرام رسیده است؛ این اعتبار جدا از OpenAI است.':job?.error==='instagram_import_daily_limit'?'سقف روزانهٔ دریافت اینستاگرام رسیده است.':'دریافت اینستاگرام فعال نیست یا ثبت درخواست انجام نشد.');return true;}
  await send('لینک ثبت شد. تا دریافت کامل رسانه‌ها و انتخاب شما، هیچ تولید AI یا انتشار انجام نمی‌شود.',{reply_markup:{inline_keyboard:[[{text:'🔄 وضعیت دریافت',callback_data:'ig:refresh:'+job.id}]]}});
  if(job.state==='complete'){const {data:existing}=await db.from('instagram_import_jobs').select('item_id').eq('id',job.id).eq('actor_id',actor).maybeSingle();if(existing?.item_id)await offerInstagramMode(db,telegram,existing.item_id,actor);}else if(['queued','submitted','ready'].includes(job.state))wake(job.id);else await send('این لینک قبلاً ثبت شده و دریافت آن متوقف یا در حال بررسی است؛ از دکمهٔ وضعیت استفاده کنید.');return true;
 }
 if(m?.reply_to_message?.message_id&&text){
  const {data:job,error}=await db.from('instagram_import_jobs').select('id').eq('actor_id',actor).eq('state','awaiting_caption').eq('caption_prompt_message_id',m.reply_to_message.message_id).maybeSingle();if(error||!job)return false;
  const caption=cleanInstagramCaption(text);if(caption.length<12){await send('متن کافی نیست؛ خبر را در یک یا چند جملهٔ کامل بفرستید.');return true;}
  const saved=await db.from('instagram_import_jobs').update({manual_caption:caption,state:'ready'}).eq('id',job.id).eq('actor_id',actor).eq('state','awaiting_caption');if(saved.error){await send('ثبت کپشن انجام نشد.');return true;}wake(job.id);return true;
 }
 return false;
}
