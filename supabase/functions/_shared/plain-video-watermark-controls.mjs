export async function handlePlainVideoWatermark({db,telegram,answerCallback,update,ownerIds}){
 const cb=update.callback_query,m=update.message??update.edited_message,actor=String(cb?.from?.id??m?.from?.id??''),chat=cb?.message?.chat??m?.chat,data=String(cb?.data||''),text=String(m?.text||'').trim();
 if(!data.startsWith('wmv:')&&!data.startsWith('psv:')&&!/^\/(?:video_watermark|persian_subtitles)(?:@\w+)?$/.test(text)&&!['🏷 واترمارک ویدیوی بدون زیرنویس','🏷 لوگو و واترمارک ویدیوهای فورواردی تلگرام','📝 فعال‌سازی زیرنویس ویدیوهای زبان فارسی'].includes(text))return false;
 const persian=data.startsWith('psv:')||/^\/persian_subtitles(?:@\w+)?$/.test(text)||text==='📝 فعال‌سازی زیرنویس ویدیوهای زبان فارسی';
 const owner=ownerIds.map(String).includes(actor)&&chat?.type==='private'&&String(chat.id)===actor;
 if(!owner){if(cb)await answerCallback(String(cb.id),'این تنظیم فقط در اختیار مدیر است.');else if(chat)await telegram('sendMessage',{chat_id:chat.id,text:'این تنظیم فقط در اختیار مدیر در گفت‌وگوی خصوصی است.'});return true;}
 if(cb)await answerCallback(String(cb.id));
 const send=text=>telegram('sendMessage',{chat_id:chat.id,text});
 const prefix=persian?'psv':'wmv',table=persian?'persian_subtitle_permissions':'plain_video_watermark_preferences';
 try{
  if(data.startsWith(prefix+':set:')){const match=data.match(/^(?:wmv|psv):set:([1-9][0-9]{0,15}):([01])$/);if(!match||!Number.isSafeInteger(Number(match[1])))throw Error('invalid');const r=await db.rpc(persian?'set_persian_subtitle_permission':'set_plain_video_watermark',{p_actor:Number(actor),p_owner:true,p_target:Number(match[1]),p_enabled:match[2]==='1'});if(r.error||!r.data?.ok)throw Error('unavailable');}
  else if(data&&data!==prefix+':open')throw Error('invalid');
  const [a,p]=await Promise.all([db.from('telegram_assistants').select('telegram_user_id').eq('active',true),db.from(table).select('actor_id,enabled')]);if(a.error||p.error)throw Error('unavailable');
  const actors=[actor,...a.data.map(r=>String(r.telegram_user_id)).filter(id=>id!==actor)],states=new Map(p.data.map(r=>[String(r.actor_id),r.enabled===true]));
  if(persian&&!states.has(actor))states.set(actor,true);
 const rows=actors.map(id=>[{text:(id===actor?'مدیر — حساب من': 'دستیار '+id)+' | '+(states.get(id)?'روشن ✅ — خاموش شود':'خاموش ⏸ — روشن شود'),callback_data:prefix+':set:'+id+':'+(states.get(id)?'0':'1')}]);rows.push([{text:'🔄 تازه‌سازی',callback_data:prefix+':open'}],[{text:persian?'🏷 تنظیم لوگوی ویدیوهای تلگرام':'📝 تنظیم مجوز زیرنویس فارسی',callback_data:persian?'wmv:open':'psv:open'}]);
  await telegram('sendMessage',{chat_id:chat.id,text:persian?'📝 فعال‌سازی زیرنویس ویدیوهای زبان فارسی\nاین دکمه فقط اجازهٔ ساخت زیرنویس برای گفتار فارسی را کنترل می‌کند؛ لوگو را روشن نمی‌کند و دسترسی ترجمهٔ ویدیوهای انگلیسی اینستاگرام را تغییر نمی‌دهد.\nپیش‌فرض: مدیر روشن، دستیارها خاموش. مدیر می‌تواند هر حساب را مستقل روشن یا خاموش کند.\nپس از فعال‌سازی، کاربر باید ویدیو را از مسیر زیرنویس و تأیید هزینه شروع کند؛ این دکمه خودش ویدیو نمی‌سازد. هزینهٔ رونویسی/پردازش و سهمیهٔ مشترک روزانه برقرار است.\nدسترسی برای پردازش‌های بعدی بررسی می‌شود؛ خروجی‌های قبلی حذف نمی‌شوند.':'🏷 لوگو و واترمارک ویدیوهای فورواردی تلگرام\nپیش‌فرض همهٔ حساب‌ها: خاموش. هر دکمه فقط تنظیم همان حساب را تغییر می‌دهد؛ دستیار اجازهٔ تغییر ندارد.\nاین تنظیم مربوط به ویدیوهای تلگرامیِ بدون زیرنویس است. لوگوی ویدیوهای زیرنویس‌دار و قوانین کاور تغییر نمی‌کند.\nروشن‌کردن برای پردازش‌های بعدی از سهمیهٔ Cloudinary مصرف می‌کند؛ فایل‌های قبلی خودکار تغییر نمی‌کنند.',reply_markup:{inline_keyboard:rows}});return true;
 }catch{await send('خواندن یا ذخیرهٔ تنظیم انجام نشد؛ تغییر را موفق فرض نکنید. دوباره تلاش کنید.');return true;}
}
