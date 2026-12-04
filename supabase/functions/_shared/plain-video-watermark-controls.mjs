export async function handlePlainVideoWatermark({db,telegram,answerCallback,update,ownerIds}){
 const cb=update.callback_query,m=update.message??update.edited_message,actor=String(cb?.from?.id??m?.from?.id??''),chat=cb?.message?.chat??m?.chat,data=String(cb?.data||''),text=String(m?.text||'').trim();
 if(!data.startsWith('wmv:')&&!/^\/video_watermark(?:@\w+)?$/.test(text)&&text!=='🏷 واترمارک ویدیوی بدون زیرنویس')return false;
 const owner=ownerIds.map(String).includes(actor)&&chat?.type==='private'&&String(chat.id)===actor;
 if(!owner){if(cb)await answerCallback(String(cb.id),'این تنظیم فقط در اختیار مدیر است.');else if(chat)await telegram('sendMessage',{chat_id:chat.id,text:'این تنظیم فقط در اختیار مدیر در گفت‌وگوی خصوصی است.'});return true;}
 if(cb)await answerCallback(String(cb.id));
 const send=text=>telegram('sendMessage',{chat_id:chat.id,text});
 try{
  if(data.startsWith('wmv:set:')){const match=data.match(/^wmv:set:([1-9][0-9]{0,15}):([01])$/);if(!match||!Number.isSafeInteger(Number(match[1])))throw Error('invalid');const r=await db.rpc('set_plain_video_watermark',{p_actor:Number(actor),p_owner:true,p_target:Number(match[1]),p_enabled:match[2]==='1'});if(r.error||!r.data?.ok)throw Error('unavailable');}
  else if(data&&data!=='wmv:open')throw Error('invalid');
  const [a,p]=await Promise.all([db.from('telegram_assistants').select('telegram_user_id').eq('active',true),db.from('plain_video_watermark_preferences').select('actor_id,enabled')]);if(a.error||p.error)throw Error('unavailable');
  const actors=[actor,...a.data.map(r=>String(r.telegram_user_id)).filter(id=>id!==actor)],states=new Map(p.data.map(r=>[String(r.actor_id),r.enabled===true]));
  const rows=actors.map(id=>[{text:(id===actor?'مدیر — حساب من': 'دستیار '+id)+' | '+(states.get(id)?'روشن ✅ — خاموش شود':'خاموش ⏸ — روشن شود'),callback_data:'wmv:set:'+id+':'+(states.get(id)?'0':'1')}]);rows.push([{text:'🔄 تازه‌سازی',callback_data:'wmv:open'}]);
  await telegram('sendMessage',{chat_id:chat.id,text:'🏷 واترمارک ویدیوی بدون زیرنویس\nپیش‌فرض همهٔ حساب‌ها: خاموش. هر دکمه فقط تنظیم همان حساب را تغییر می‌دهد؛ دستیار اجازهٔ تغییر ندارد.\nاین تنظیم مربوط به ویدیوهای تلگرامیِ بدون زیرنویس است. لوگوی ویدیوهای زیرنویس‌دار و قوانین کاور تغییر نمی‌کند.\nروشن‌کردن برای پردازش‌های بعدی از سهمیهٔ Cloudinary مصرف می‌کند؛ فایل‌های قبلی خودکار تغییر نمی‌کنند.',reply_markup:{inline_keyboard:rows}});return true;
 }catch{await send('خواندن یا ذخیرهٔ تنظیم انجام نشد؛ تغییر را موفق فرض نکنید. دوباره تلاش کنید.');return true;}
}
