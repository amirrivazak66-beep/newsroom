export async function canManageEconomicTemplate(db,actor,owners=[]){
 const id=String(actor||'');if(owners.map(String).includes(id))return true;
 if(!/^[1-9][0-9]{0,15}$/.test(id))return false;
 const {data,error}=await db.from('telegram_assistants').select('active,can_manage_economic_template').eq('telegram_user_id',id).eq('active',true).maybeSingle();
 if(error)throw Error('economic_template_permission_unavailable');return data?.active===true&&data?.can_manage_economic_template===true;
}
export async function handleEconomicTemplateAccess({db,telegram,answerCallback,update,ownerIds=[]}){
 const cb=update.callback_query,m=update.message??update.edited_message,chat=cb?.message?.chat??m?.chat,actor=String(cb?.from?.id??m?.from?.id??''),data=String(cb?.data||''),text=String(m?.text||'').trim();
 if(text.split(/\s/)[0].split('@')[0]!=='/template_access'&&text!=='🔐 دسترسی قالب اقتصادی'&&!data.startsWith('ect:access:'))return false;
 const send=(text,extra={})=>telegram('sendMessage',{chat_id:chat.id,text,...extra});
 if(chat?.type!=='private'||String(chat.id)!==actor||!ownerIds.map(String).includes(actor)){if(cb)await answerCallback(String(cb.id),'مدیریت این دسترسی فقط در اختیار مدیر اصلی و در گفت‌وگوی خصوصی است.');else if(chat)await send('اعطا یا لغو دسترسی قالب مشترک فقط در اختیار مدیر اصلی است.');return true;}
 if(cb){
  const match=data.match(/^ect:access:set:([1-9][0-9]{0,15}):([01])$/);
  if(!match){await answerCallback(String(cb.id),'گزینهٔ دسترسی معتبر نیست.');return true;}
  if(ownerIds.map(String).includes(match[1])||!Number.isSafeInteger(Number(match[1]))){await answerCallback(String(cb.id),'دسترسی مدیر اصلی قابل تغییر نیست.');return true;}
  const {data:result,error}=await db.rpc('set_economic_template_access',{p_actor:Number(actor),p_target:Number(match[1]),p_allow:match[2]==='1',p_owner:true});
  if(error||!result?.updated){await answerCallback(String(cb.id),'دستیار فعال پیدا نشد یا ذخیرهٔ دسترسی انجام نشد.');return true;}
  await answerCallback(String(cb.id),match[2]==='1'?'دسترسی تغییر قالب اعطا شد.':'دسترسی تغییر قالب لغو شد؛ پیش‌نویس‌های آن دستیار بسته شدند.');
 }
 const {data:rows,error}=await db.from('telegram_assistants').select('telegram_user_id,can_manage_economic_template').eq('active',true).order('created_at',{ascending:true}).limit(50);
 if(error){await send('فهرست دسترسی‌ها خوانده نشد؛ تغییری خودکار اعمال نمی‌شود.');return true;}
 const keyboard=(rows||[]).filter(r=>!ownerIds.map(String).includes(String(r.telegram_user_id))).map(r=>[{text:(r.can_manage_economic_template?'✅ مجاز — لغو دسترسی ':'🔒 غیرمجاز — اعطای دسترسی ')+r.telegram_user_id,callback_data:'ect:access:set:'+r.telegram_user_id+':'+(r.can_manage_economic_template?'0':'1')}]);
 await send('🔐 دسترسی مدیریت قالب اقتصادی مشترک\nمدیر اصلی همیشه مجاز است. دستیارها به‌صورت پیش‌فرض اجازهٔ ثبت یا تغییر قالب ندارند. با دکمهٔ هر دستیار دسترسی را تعیین کنید.\nاین مجوز فقط برای ثبت نمونه و تغییر قالب مشترک است؛ تولید پوستر اقتصادی با قالب فعال برقرار می‌ماند.'+(keyboard.length?'':'\nدستیار فعالی ثبت نشده است.'),keyboard.length?{reply_markup:{inline_keyboard:keyboard}}:{});return true;
}
