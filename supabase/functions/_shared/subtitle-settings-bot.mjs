import {withTomanDisplay} from './toman-display.mjs';
import {SUBTITLE_CHOICES,subtitleChoiceLabel,subtitleChoiceValue,subtitleChoicesMenu,subtitleSettingsSummary} from './subtitle-settings-ui.mjs';
import {SUBTITLE_STYLE_DEFAULT,subtitleStyle,subtitleEditedContent} from './subtitle-style.mjs';
export async function handleSubtitleSettings({db,telegram,answerCallback,update,actor,chat,ownerIds}){
 telegram=withTomanDisplay(db,telegram);
 if(chat?.type!=='private'||String(chat.id)!==String(actor))return false;
 const cb=update.callback_query,m=update.message,text=String(m?.text||'').trim(),data=String(cb?.data||''),owner=ownerIds.map(String).includes(String(actor));
 const menu=text==='🎨 تنظیمات زیرنویس'||/^\/subtitles(?:@\w+)?$/.test(text),callback=data.startsWith('ig:ss:');
 let prompt=null;if(!menu&&!callback&&m?.reply_to_message?.message_id){const r=await db.from('subtitle_edit_prompts').select('*').eq('actor_id',actor).eq('chat_id',chat.id).eq('prompt_id',m.reply_to_message.message_id).maybeSingle();prompt=r.data;}
 if(!menu&&!callback&&(!prompt||Date.parse(prompt.expires_at)<Date.now())){if(prompt||String(m?.reply_to_message?.text||'').startsWith('🎨 ویرایش زیرنویس')){await telegram('sendMessage',{chat_id:chat.id,text:'مهلت این پیام تمام شده یا با ویرایش جدید جایگزین شده است؛ دوباره از تنظیمات زیرنویس وارد شوید.'});return true;}return false;}
 const send=(text,extra={})=>telegram('sendMessage',{chat_id:chat.id,text,...extra});if(cb)await answerCallback(String(cb.id));
 const token=data.split(':'),action=prompt?'reply':token[2],scope=prompt?(prompt.job_id||'g'):token[3],expected=prompt?prompt.revision:Number(token[4]);
 if(menu||action==='list'){
  const r=await db.from('video_persian_jobs').select('id,state,translation,created_at').eq('actor_id',actor).in('state',['confirm','review']).order('created_at',{ascending:false}).limit(12);
  const rows=(r.data||[]).map((j,i)=>[{text:(i+1)+' — '+(j.translation?.headline_fa||'ویدیوی منتظر شروع').slice(0,40),callback_data:'ig:ss:open:'+j.id}]);if(owner)rows.unshift([{text:'⚙️ پیش‌فرض مشترک (فقط ویدیوهای بعدی)',callback_data:'ig:ss:open:g'}]);
  await send('🎨 تنظیمات زیرنویس\nویدیوی پیش از تأیید نهایی را انتخاب کنید. تنظیمات مشترک را فقط مدیر تغییر می‌دهد؛ دستیار برای ویدیوی خودش تنظیمات مستقل دارد.\nویدیوهای منتشرشده یا در حال پردازش قابل ویرایش نیستند.'+(r.error?'\nدریافت فهرست انجام نشد.':''),rows.length?{reply_markup:{inline_keyboard:rows}}:{});return true;
 }
 if(scope!=='g'&&!/^[a-f0-9-]{36}$/i.test(scope||'')){await send('گزینه معتبر نیست.');return true;}
 if(scope==='g'&&!owner){await send('پیش‌فرض مشترک فقط در دسترس مدیر است.');return true;}
 const read=scope==='g'?await db.from('subtitle_style_defaults').select('*').eq('id',true).maybeSingle():await db.from('video_persian_jobs').select('*').eq('id',scope).eq('actor_id',actor).maybeSingle();const job=read.data;
 if(read.error||!job||scope!=='g'&&!['confirm','review'].includes(job.state)){await send('این درخواست برای ویرایش در دسترس نیست؛ فقط قبل از تأیید نهایی و خارج از پردازش می‌توان تنظیم کرد.');return true;}
 let style=subtitleStyle(job.subtitle_style||job.style||{}),edits=job.subtitle_edits||{},revision=scope==='g'?job.revision:job.style_revision;
 const show=async(note='')=>{
  const button=(label,a)=>({text:label,callback_data:'ig:ss:'+a+':'+scope+':'+revision});
  const rows=[[button('🎨 انتخاب قالب اختصاصی زیرنویس','q')],[button('حرکت: '+subtitleChoiceLabel('a',style),'a')],[button('رنگ متن: '+subtitleChoiceLabel('c',style),'c'),button('رنگ زمینه: '+subtitleChoiceLabel('b',style),'b')],[button('شدت زمینه: '+subtitleChoiceLabel('o',style),'o'),button('اندازه: '+subtitleChoiceLabel('z',style),'z')],[button('فونت: وزیرمتن '+(style.font==='bold'?'ضخیم':'معمولی'),'f'),button('محل: '+(style.position==='bottom'?'پایین':'وسط'),'p')],[button('✏️ رنگ دلخواه متن','hex'),button('✏️ رنگ دلخواه زمینه','bg')]];
  if(scope!=='g'&&job.translation){rows.push([button('📝 نمایش خطوط و زمان‌ها','lines')],[button('✏️ اصلاح متن یک خط','text'),button('⏱ اصلاح زمان یک خط','time')]);}
  rows.push([button('↩️ بازگشت به پیش‌فرض','reset')]);
  if(scope!=='g')rows.push(job.state==='confirm'?[{text:'✅ شروع ترجمه با سقف $'+(job.max_duration_seconds===180?'0.03':'0.02'),callback_data:'ig:fa:confirm:'+scope}]:[button('🎬 ساخت پیش‌نمایش تغییرات','preview')]);
  if(scope!=='g'&&job.state==='review'&&revision===job.rendered_style_revision)rows.push([{text:'✅ تأیید ترجمه و انتخاب کاور',callback_data:'ig:fa:apply:'+scope}]);
  rows.push([{text:'📋 ویدیوها و تنظیمات',callback_data:'ig:ss:list:g'}]);
  await send((note?note+'\n\n':'')+'🎨 ظاهر زیرنویس'+(scope==='g'?' — پیش‌فرض مشترک':' — همین ویدیو')+'\n\n'+subtitleSettingsSummary(style)+'\n\nبرای دیدن گزینه‌ها، دکمهٔ مربوط را بزنید؛ سپس گزینهٔ دلخواه را انتخاب کنید. علامت ✓ انتخاب فعلی را نشان می‌دهد.\nدو خط با فاصلهٔ امن از لوگوی بالا حفظ می‌شود. تغییرات پیش از تأیید نهایی اعمال می‌شوند؛ پیش‌نمایش مجدد سهمیهٔ Cloudinary مصرف می‌کند و گفتار/ترجمه دوباره با AI تولید نمی‌شود.',{reply_markup:{inline_keyboard:rows}});
 };
 const nextRows=()=>scope==='g'?[]:job.state==='confirm'?[[{text:'✅ تأیید و شروع ترجمه — سقف $'+(job.max_duration_seconds===180?'0.03':'0.02'),callback_data:'ig:fa:confirm:'+scope}]]:[[{text:'🎬 ساخت پیش‌نمایش جدید با این تنظیمات',callback_data:'ig:ss:preview:'+scope+':'+revision}],...(revision===job.rendered_style_revision?[[{text:'✅ تأیید ترجمه و انتخاب کاور',callback_data:'ig:fa:apply:'+scope}]]:[])];
 const showChoices=async(category,note='',selected=false)=>{
  const panel=subtitleChoicesMenu(category,style,scope,revision);panel.reply_markup.inline_keyboard.splice(-1,0,...nextRows());
  const samples=SUBTITLE_CHOICES.q.values.map(([key,label])=>({type:'photo',media:'https://amirrivazak66-beep.github.io/newsroom/assets/subtitle-presets-reference-v3/'+key+'.jpg',caption:'نمونهٔ قالب '+label+' — زمینهٔ کاملاً مات؛ نمایش ثابت و خوانا بدون محوشدن.'}));
  if(category==='q'){
   try{
    const r=selected?await telegram('sendPhoto',{chat_id:chat.id,photo:samples.find(x=>x.media.endsWith('/'+(style.theme||'plain')+'.jpg')).media,caption:(note+'\n\n'+panel.text).slice(0,1000),reply_markup:panel.reply_markup}):await telegram('sendMediaGroup',{chat_id:chat.id,media:samples.filter(x=>!x.media.endsWith('/plain.jpg'))});
    if(r?.result?.ok!==true||r?.response?.ok===false)throw Error('sample_unavailable');
    if(selected)return;
   }catch{note=(note?note+'\n':'')+'نمونهٔ تصویری فعلاً دریافت نشد؛ برای دیدن آن دوباره دکمهٔ انتخاب قالب را بزنید.';}
  }
  await send((note?note+'\n\n':'')+panel.text,{reply_markup:panel.reply_markup});
 };
 if(action==='open'){await show();return true;}
 if(!Number.isInteger(expected)||expected!==revision){await show('این دکمه قدیمی است؛ تنظیمات جدید را استفاده کنید.');return true;}
 if(Object.hasOwn(SUBTITLE_CHOICES,action)){await showChoices(action);return true;}
 if(['hex','bg','text','time'].includes(action)){
  if(scope==='g'&&['text','time'].includes(action)){await send('متن و زمان فقط برای ویدیوی انتخاب‌شده قابل تغییر است.');return true;}
  const kind={hex:'color',bg:'background',text:'line',time:'time'}[action];if(['line','time'].includes(kind)&&!job.translation){await send('ابتدا ترجمه باید آماده شود.');return true;}
  const msg=await send('🎨 ویرایش زیرنویس\n'+(kind==='line'?'در پاسخ همین پیام بنویسید: شماره خط | متن فارسی جدید\nمثال: 3 | استخوان به آن رشد می‌کند.':kind==='time'?'در پاسخ همین پیام بنویسید: شماره خط | شروع به ثانیه | پایان به ثانیه\nمثال: 3 | 10.2 | 14.5\nزمان باید داخل ویدیو و بدون هم‌پوشانی با خطوط کناری باشد.':'در پاسخ همین پیام کد رنگ شش‌رقمی وارد کنید؛ مثلاً #FFFFFF'),{reply_markup:{force_reply:true,selective:true}});
  const id=msg.result?.result?.message_id||msg.result?.message_id;if(!id){await send('دریافت پیام ویرایش ممکن نشد.');return true;}
  await db.from('subtitle_edit_prompts').upsert({actor_id:Number(actor),chat_id:Number(chat.id),prompt_id:id,job_id:scope==='g'?null:scope,revision,kind,expires_at:new Date(Date.now()+600000).toISOString()},{onConflict:'actor_id'});return true;
 }
 if(action==='lines'){
  try{const c=subtitleEditedContent({...job,subtitle_edits:edits});let chunk='📝 خطوط و زمان‌ها (ثانیه)\n';for(let i=0;i<c.lines.length;i++){const row=(i+1)+' | '+c.segments[i].start+' → '+c.segments[i].end+' | '+c.lines[i]+'\n';if(chunk.length+row.length>3500){await send(chunk);chunk='';}chunk+=row;}if(chunk)await send(chunk);}catch{await send('خطوط آماده نیستند.');}return true;
 }
 try{
  if(action==='reply'){
   if(['color','background'].includes(prompt.kind)){if(!/^#[0-9a-f]{6}$/i.test(text))throw Error();style[prompt.kind]=text.toUpperCase();}
   else{const c=subtitleEditedContent(job),parts=text.split('|').map(s=>s.trim()),i=Number(parts[0])-1;if(!Number.isInteger(i)||i<0||i>=c.lines.length)throw Error();edits={lines:[...c.lines],segments:c.segments.map(s=>({start:s.start,end:s.end}))};if(prompt.kind==='line'){if(parts.length!==2)throw Error();edits.lines[i]=parts[1];}else{if(parts.length!==3||!parts[1]||!parts[2])throw Error();edits.segments[i]={start:Number(parts[1]),end:Number(parts[2])};}subtitleEditedContent({...job,subtitle_edits:edits});}
  }else if(action==='set'){const choice=subtitleChoiceValue(token[5],token[6]);if(choice.patch)style={...choice.patch};else style[choice.key]=choice.value;}else if(action==='reset'){const d=await db.from('subtitle_style_defaults').select('style').eq('id',true).maybeSingle();if(d.error)throw Error();style=scope==='g'?{...SUBTITLE_STYLE_DEFAULT}:subtitleStyle(d.data?.style||{});edits={};}else if(action!=='preview')throw Error();
  style=subtitleStyle(style);if(scope!=='g'&&job.translation)subtitleEditedContent({...job,subtitle_edits:edits});
 }catch{await show('مقدار معتبر نیست؛ کد رنگ، شماره خط یا زمان را بررسی کنید.');return true;}
 const result=await db.rpc('set_subtitle_draft',{p_actor:Number(actor),p_job:scope==='g'?null:scope,p_revision:revision,p_style:style,p_edits:edits,p_preview:action==='preview',p_owner:owner});
 if(result.error||!result.data?.ok){await show(result.data?.error==='preview_limit'?'سقف ۱۰ پیش‌نمایش در ۲۴ ساعت رسیده است.':'ثبت انجام نشد؛ خبر یا تنظیمات تغییر کرده یا خبر قفل است.');return true;}
 // Retain the prompt receipt until replaced, so repeated replies cannot fall through as new news.
 revision=result.data.revision;
 if(action==='preview'){if(result.data.cached){await send('پیش‌نمایش فعلی همین تنظیمات را دارد؛ از وضعیت ترجمه آن را تأیید کنید.',{reply_markup:{inline_keyboard:[[{text:'🔄 وضعیت ترجمه',callback_data:'ig:fa:status:'+scope}]]}});}else await send('تغییرات برای ساخت پیش‌نمایش در صف قرار گرفت؛ فقط پردازش تصویر انجام می‌شود، استخراج گفتار و ترجمه تکرار نمی‌شود.',{reply_markup:{inline_keyboard:[[{text:'🔄 وضعیت پیش‌نمایش و دکمهٔ تأیید',callback_data:'ig:fa:status:'+scope}]]}});return true;}
 if(action==='set'){await showChoices(token[5],'✅ '+(scope==='g'?'انتخاب برای درخواست‌های بعدی ذخیره شد.':job.state==='confirm'?'قالب ذخیره شد؛ از دکمهٔ همین پیام ترجمه را شروع کنید.':'انتخاب ذخیره شد؛ از دکمهٔ همین پیام پیش‌نمایش جدید بسازید.'),true);return true;}
 await show(scope==='g'?'پیش‌فرض مشترک برای درخواست‌های بعدی ذخیره شد.':'تنظیمات ذخیره شد؛ برای اعمال روی خروجی، پیش‌نمایش جدید بسازید.');return true;
}
