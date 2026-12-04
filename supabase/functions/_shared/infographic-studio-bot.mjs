import {withTomanDisplay} from './toman-display.mjs';
const studioUuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(v||''));
const igHome={text:'📊 آلبوم‌ها و درخواست‌های من',callback_data:'igf:home'};
const igErrors={ai_budget_retry_limit:'سقف تلاش‌های قبلی این مرحله پر شده است؛ این کد به معنی پایان بودجه نیست. پس از اصلاح سرویس، استعلام تازه و تأیید هزینه لازم است.',banner_provider_400:'سرویس خواندن بنر درخواست را نامعتبر تشخیص داد؛ متن اسلایدها هنوز استخراج نشده است. پس از اصلاح سرویس، استعلام تازه بگیرید.',studio_previous_receipt_unresolved:'رسید یا رزرو قبلی نامشخص است؛ شروع مجدد تا بررسی امن قفل می‌ماند.',studio_confirmation_already_attempted:'این تأیید قبلاً استفاده شده است؛ تولید خودکار تکرار نمی‌شود.',album_receiving:'ارسال آلبوم هنوز کامل نشده است؛ چند ثانیه بعد دوباره بررسی کنید.',album_over_10:'آلبوم بیشتر از ۱۰ اسلاید دارد؛ چیزی بی‌صدا حذف نشد. آن را به آلبوم‌های حداکثر ۱۰اسلایدی تقسیم کنید.',album_images_only:'این آلبوم رسانهٔ غیرتصویری دارد؛ نسخهٔ فقط عکس تا ۱۰ اسلاید بفرستید.',source_changed:'محتوا یا تعداد اسلایدها تغییر کرده است؛ از آلبوم/خبر دوباره وارد شوید و خلاصهٔ تازه را تأیید کنید.',quote_expired_or_changed:'استعلام منقضی شده یا محتوا تغییر کرده است؛ دوباره استعلام بگیرید.',unreadable_slides:'بعضی اسلایدها ناخوانا هستند؛ تصویر واضح‌تر بفرستید یا خلاصه را دستی اصلاح کنید. چیزی حدس زده نمی‌شود.',operation_locked:'این مرحله در حال اجرا یا نتیجهٔ آن نامشخص است؛ برای جلوگیری از هزینهٔ تکراری دوباره شروع نمی‌شود.',approve_summary_first:'ابتدا خلاصهٔ استخراج‌شده را تأیید کنید.',summary_too_long_edit_first:'حجم متن برای یک اینفوگرافیک زیاد است؛ خلاصه را کوتاه‌تر و تأیید کنید.',banner_source_upload_required:'تصویر اصلی در دسترس خواندن نیست؛ بنر را به‌صورت عکس در تلگرام بفرستید.',web_evidence_insufficient:'منابع مستقل کافی پیدا نشد؛ نتیجهٔ بدون سند ساخته نمی‌شود. می‌توانید از محتوای خود بنر طراحی کنید.'};
export async function collectInfographicAlbum({db,telegram,update,staffIds,ownerIds}){
 const m=update.message??update.edited_message;if(!m?.media_group_id&&!(m?.photo?.length&&!m.caption&&!m.text))return false;
 const actor=String(m?.from?.id||'');if(m?.chat?.type!=='private'||String(m.chat.id)!==actor||!staffIds.map(String).includes(actor))return false;
 const photo=m.photo?.at(-1),r=await db.rpc('collect_infographic_slide',{p_actor:Number(actor),p_owner:ownerIds.map(String).includes(actor),p_group:String(m.media_group_id?'album_'+m.media_group_id:'single_'+m.message_id),p_message:m.message_id,p_file:photo?.file_id||null,p_kind:photo?'photo':'unsupported',p_caption:String(m.caption||'')});
 if(r.error||!r.data?.id){await telegram('sendMessage',{chat_id:m.chat.id,text:'ثبت اسلاید انجام نشد؛ دریافت کامل آلبوم را تأیید نمی‌کنم. دوباره ارسال کنید.'});return true;}
 if(r.data.first||r.data.overflow)await telegram('sendMessage',{chat_id:m.chat.id,text:r.data.overflow?'⚠️ بیش از ۱۰ اسلاید دریافت شد؛ آلبوم را تقسیم کنید. هیچ اسلایدی برای طراحی بی‌صدا کنار گذاشته نمی‌شود.':'📥 بنر/آلبوم در حال دریافت است. پس از پایان ارسال، «بررسی اسلایدها» را بزنید. تا پیش از استعلام و تأیید، خواندن پولی یا طراحی شروع نمی‌شود.',reply_markup:{inline_keyboard:[[{text:'📑 بررسی اسلایدها و استعلام خواندن',callback_data:'igf:album:'+r.data.id}],[igHome]]}});return true;
}
export function studioManualEdit(text,existing){const lines=String(text||'').trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean),title=lines.shift();if(!title||title.length>180||lines.length<2||lines.length>10||lines.some(s=>s.length<15||s.length>180)||/[\u0000-\u0008<>]/.test(text))throw Error('invalid_edit');return {...existing,title,points:lines.map(text=>({slide:null,text})),manual:true,approved:false};}
export async function uploadStudioPreview({db,telegram,job,chatId}){
 let sending=false;
 try{
  const url=new URL(job.output_url),prefix='/storage/v1/object/public/radin-graphics/',path=url.pathname.startsWith(prefix)?decodeURIComponent(url.pathname.slice(prefix.length)):'';
  if(!/^[a-f0-9-]{36}$/i.test(job.item_id)||!new RegExp('^infographics/'+job.item_id+'-[a-f0-9]{32}\\.jpg$','i').test(path))return {ok:false,reason:'invalid_image_path'};
  const downloaded=await db.storage.from('radin-graphics').download(path);if(downloaded.error||!downloaded.data||downloaded.data.size>8*1024*1024)return {ok:false,reason:'image_download_failed'};
  const bytes=new Uint8Array(await downloaded.data.arrayBuffer());if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return {ok:false,reason:'invalid_image'};
  const form=new FormData();form.set('chat_id',String(chatId));form.set('caption','📊 پیش‌نمایش اینفوگرافیک — هنوز منتشر نشده است.');form.set('photo',new Blob([bytes],{type:'image/jpeg'}),'infographic.jpg');
  sending=true;const sent=await telegram('sendPhoto',form);const messageId=sent.result?.result?.message_id;
  if(!sent.response?.ok||sent.result?.ok!==true||!Number.isSafeInteger(messageId))return {ok:false,reason:sent.result?.ok===false?'telegram_rejected':'delivery_uncertain'};
  return {ok:true,messageId};
 }catch{return {ok:false,reason:sending?'delivery_uncertain':'image_download_failed'};}
}
export async function handleInfographicStudio({db,telegram,answerCallback,update,staffIds,ownerIds,api,schedule=p=>p,preparePublication}){
 const cb=update.callback_query,m=update.message??update.edited_message,actor=String(cb?.from?.id??m?.from?.id??''),chat=cb?.message?.chat??m?.chat,data=String(cb?.data||''),text=String(m?.text||'').trim(),old=data.match(/^insta:export:([a-f0-9-]{36}):i$/),editReply=m?.reply_to_message?.text?.startsWith('✏️ اصلاح خلاصهٔ اینفوگرافیک');
 if(!data.startsWith('igf:')&&!old&&!/^\/infographics(?:@\w+)?$/.test(text)&&text!=='📊 اینفوگرافیک از بنر و آلبوم'&&!editReply)return false;
 const allowed=staffIds.map(String).includes(actor)&&chat?.type==='private'&&String(chat.id)===actor;
 if(!allowed){if(cb)await answerCallback(String(cb.id),'فقط مدیر و دستیار فعال در گفت‌وگوی خصوصی.');return true;}
 telegram=withTomanDisplay(db,telegram);
 if(cb)await answerCallback(String(cb.id));
 const send=(text,rows=[])=>telegram('sendMessage',{chat_id:chat.id,text,reply_markup:{inline_keyboard:rows},disable_web_page_preview:true});
 const call=async(action,id=null,kind=null,edit=null)=>{const r=await api({actor:Number(actor),action,id,kind,edit});if(r.error)throw Error(r.error);return r;};
 const show=async job=>{
  const rows=[];let body='📊 اینفوگرافیک از بنر و آلبوم\nوضعیت: '+({draft:'منتظر استعلام خواندن',reading:'در حال خواندن',review:'خلاصه آمادهٔ بررسی',researching:'در حال تحقیق وبِ تأییدشده',researched:'تحقیق وب آماده',designing:'در حال طراحیِ تأییدشده',ready:'خروجی آماده؛ هنوز منتشر نشده',failed:'این مرحله کامل نشد',unknown:'نتیجه نامشخص؛ خودکار تکرار نمی‌شود'}[job.state]||job.state);
  body+='\nشناسه: '+job.id+'\nاسلاید دریافت‌شده: '+job.input_snapshot.slides.length;
  if(!job.input_snapshot.slides.length)body+='\nمنبع فقط متن است؛ تصویری برای این خبر ثبت نشده است.';
  if(job.extraction){const e=job.extraction,missing=e.slides.filter(s=>s.unreadable).map(s=>s.index);body+='\nاسلاید خوانده‌شده: '+e.slides.length+'\nناخوانا: '+(missing.join('، ')||'ندارد')+'\n\n'+e.title+'\n'+e.points.map((p,i)=>(i+1)+' — '+p.text+(p.slide?' (اسلاید '+p.slide+')':' (ویرایش کاربر)')).join('\n')+'\n\nاین محتوا از ارسالی شماست و مستقلاً راستی‌آزمایی نشده است.';rows.push([{text:'📄 متن استخراج‌شدهٔ تمام اسلایدها',callback_data:'igf:text:'+job.id}]);}
  if(job.research)body+='\n\n🔎 نتیجهٔ تحقیق وب (اطلاعات زمینه‌ای):\n'+job.research.points.map(p=>p.text).join('\n')+'\nمنابع: '+job.research.sources.map(s=>s.url).join('\n');
  if(job.error_code)body+='\n\n'+(igErrors[job.error_code]||'کد پیگیری: '+job.error_code);
  if(!['reading','researching','designing','unknown'].includes(job.state)){
   if(!job.extraction)rows.push([{text:'💰 استعلام هزینهٔ خواندن بنر/آلبوم',callback_data:'igf:qread:'+job.id}]);
   else{
    rows.push([{text:'✏️ اصلاح خلاصه',callback_data:'igf:edit:'+job.id}]);
    if(!job.extraction.approved)rows.push([{text:'✅ تأیید محتوای خلاصه',callback_data:'igf:approve:'+job.id}]);
    else{rows.push([{text:'🎨 استعلام طراحی از همین محتوا',callback_data:'igf:qdesign:'+job.id}]);if(!job.research)rows.push([{text:'🔎 استعلام هزینهٔ تحقیق وب (اختیاری)',callback_data:'igf:qweb:'+job.id}]);}
   }
  }
  rows.push([{text:'🔄 وضعیت تازه',callback_data:'igf:status:'+job.id}],[igHome]);await send(body.slice(0,3900),rows);
  if(job.state==='ready'&&job.output_url){const delivered=await uploadStudioPreview({db,telegram,job,chatId:chat.id});if(!delivered.ok){await send('بنر ساخته و ذخیره شده است، اما تحویل عکس تأیید نشد. '+(delivered.reason==='delivery_uncertain'?'نتیجهٔ ارسال نامشخص است؛ ارسال خودکار تکرار نمی‌شود.':'ارسال عکس انجام نشد؛ تولید AI را تکرار نکنید. برای ارسال مجدد فایل موجود، «وضعیت تازه» را بزنید.'),[[{text:'🔄 وضعیت تازه / دریافت بنر موجود',callback_data:'igf:status:'+job.id}],[igHome]]);return;}for(let i=0;i<job.output_caption.length;i+=3500)await send(job.output_caption.slice(i,i+3500));if(preparePublication){try{const button=await preparePublication(job,actor);if(button)await send('انتشار فقط با تأیید شما و وجود رسید خبر اصلی انجام می‌شود.',[[button]]);}catch{await send('خروجی ذخیره شده است؛ انتشار هنوز ثبت نشده. از مسیر خبر اصلی و پس از بررسی رسید انتشار اقدام کنید.');}}}
 };
 try{
  if(editReply){const r=await db.from('infographic_studio_jobs').select('*').eq('actor_id',actor).eq('edit_message_id',m.reply_to_message.message_id).gt('edit_until',new Date().toISOString()).maybeSingle();if(r.error||!r.data)throw Error('edit_expired');const edited=studioManualEdit(text,r.data.extraction);const out=await call('edit',r.data.id,null,edited);await db.from('infographic_studio_jobs').update({edit_message_id:null,edit_until:null}).eq('id',r.data.id).eq('actor_id',actor);await show(out.job);return true;}
  const parts=data.split(':'),action=old?'item':parts[1]||'home',id=old?old[1]:parts[2];
  if(action==='home'){const r=await call('list');await send('📊 بنر یا آلبوم تا ۱۰ اسلاید بفرستید. خواندن، تحقیق وب و طراحی هرکدام استعلام و تأیید مستقل دارند. برای آلبوم، همهٔ عکس‌ها را یکجا ارسال کنید.',[...r.albums.map((a,i)=>[{text:'آلبوم '+(i+1),callback_data:'igf:album:'+a.id}]),...r.jobs.map((j,i)=>[{text:'درخواست '+(i+1)+' | '+j.state,callback_data:'igf:status:'+j.id}])]);return true;}
  if(!studioUuid(id))throw Error('invalid_action');
  if(action==='album'||action==='item'){await show((await call('open',id,action)).job);return true;}
  if(action==='status'){await show((await call('status',id)).job);return true;}
  if(action==='text'){const job=(await call('status',id)).job,body=(job.extraction?.slides||[]).map(s=>'اسلاید '+s.index+(s.unreadable?' — بخشی ناخوانا':'')+'\n'+s.text).join('\n\n');for(let i=0;i<body.length;i+=3500)await send(body.slice(i,i+3500));return true;}
  if(action==='edit'){const job=(await call('status',id)).job;if(!job.extraction||!['review','researched','ready'].includes(job.state))throw Error('operation_locked');const sent=await telegram('sendMessage',{chat_id:chat.id,text:'✏️ اصلاح خلاصهٔ اینفوگرافیک\nدر پاسخ همین پیام، خط اول تیتر و خط‌های بعدی ۲ تا ۱۰ نکتهٔ کامل (هرکدام ۱۵ تا ۱۸۰ حرف) را بنویسید. ویرایش شما به‌عنوان متن کاربر ثبت می‌شود و نیاز به تأیید مجدد دارد.',reply_markup:{force_reply:true,selective:true}});if(!sent.result?.ok||!sent.result.result?.message_id)throw Error('edit_prompt_failed');const s=await db.from('infographic_studio_jobs').update({edit_message_id:sent.result.result.message_id,edit_until:new Date(Date.now()+15*60000).toISOString()}).eq('id',id).eq('actor_id',actor);if(s.error)throw Error('edit_prompt_failed');return true;}
  if(action==='approve'){await show((await call('approve',id)).job);return true;}
  if(['qread','qweb','qdesign'].includes(action)){const kind=action.slice(1),r=await call('quote',id,kind);if(r.cached){await show(r.job);return true;}const label={read:'خواندن بنر/تمام اسلایدها',web:'تحقیق تکمیلی وب با مدل اقتصادی و حداکثر دو جست‌وجو',design:'طراحی یک اینفوگرافیک'}[kind];await send('💰 استعلام '+label+'\nسقف مجاز برآورد سامانه برای این مرحله: $'+Number(r.cap_usd).toFixed(2)+'\nمبلغ جدید و جدا از مراحل قبلی است؛ هزینهٔ واقعیِ برآوردشده از مصرف ثبت می‌شود و صورتحساب رسمی سرویس نیست. بودجهٔ همین حساب هنگام اجرا بررسی می‌شود.\nاین تأیید تا ۱۵ دقیقه و فقط برای همین محتوا معتبر است؛ یک‌بار مصرف و بدون تکرار خودکار.\n'+(kind==='web'?'بدون تأیید، هیچ درخواست جست‌وجوی وب ارسال نمی‌شود.':'هیچ انتشار کانالی انجام نمی‌شود.'),[[{text:'✅ تأیید هزینه و شروع '+({read:'خواندن',web:'تحقیق وب',design:'طراحی'}[kind]),callback_data:'igf:run:'+r.ticket}],[{text:'↩️ بازگشت بدون هزینه',callback_data:'igf:status:'+id}]]);return true;}
  if(action==='run'){await send('درخواست تأییدشده در حال بررسی و اجراست؛ نتیجه در همین گفتگو می‌آید. کلیک تکراری کار پولی تازه ایجاد نمی‌کند.');const task=(async()=>{try{const r=await call('run',id);await show(r.job);}catch(e){await send(igErrors[e.message]||'دریافت نتیجه قطعی نشد؛ دوباره تولید نکنید. از وضعیت درخواست بررسی کنید.')}})();schedule(task);return true;}
  throw Error('invalid_action');
 }catch(e){await send(igErrors[e.message]||(/album_over_10|album_receiving|album_images_only/.test(e.message)?Object.entries(igErrors).find(([k])=>e.message.includes(k))?.[1]:'')||'خواندن یا ثبت مرحله انجام نشد؛ تغییری را موفق فرض نکنید. '+String(e.message).slice(0,100),[[igHome]]);return true;}
}
