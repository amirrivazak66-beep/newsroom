// Server-side only. No cached authorization: revocation applies on the next update.
export function assistantId(value){
 const id=String(value||'').trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
 return /^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id))?id:null;
}
export async function activeAssistantIds(db){
 const {data,error}=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);
 if(error)throw new Error('assistant_access_lookup_failed');
 return (data||[]).map(row=>assistantId(row.telegram_user_id)).filter(Boolean);
}
export function assistantCallbackAllowed(data){
 return /^(?:ig:|igp:|ect:|pstyle:|tcover:|processnews:|designposter:|insta:export:|regenerate:|edit:|publish:|reject:|approve:|botqueue:|botactivity:|infopub:)/.test(data);
}
export async function assistantDigest(secret,value){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
}
export function assistantOtp(){
 const bytes=new Uint32Array(1);do{crypto.getRandomValues(bytes);}while(bytes[0]>=4294000000);
 return String(bytes[0]%1000000).padStart(6,'0');
}
export async function handleAssistantFlow({db,telegram,answerCallback,update,ownerIds,invitationSecret}){
 const callback=update.callback_query,message=update.message??update.edited_message;
 const actor=String(callback?.from?.id??message?.from?.id??''),chat=callback?.message?.chat??message?.chat;
 const text=String(message?.text||'').trim(),data=String(callback?.data||'');
 const command=text.split(/\s+/,1)[0].split('@')[0];
 const invite=text.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+assistant_([a-f0-9]{32})$/);
 const digits=text.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
 const code=/^[0-9]{6}$/.test(digits);
 const management=data.startsWith('assistants:')||['/assistants','/assistant_add','/assistant_remove'].includes(command)||text==='👥 مدیریت دستیارها';
 if(!management&&!invite&&!code)return false;
 const send=(body)=>telegram('sendMessage',{chat_id:chat?.id,...body});
 if(chat?.type!=='private'||String(chat?.id)!==actor||!assistantId(actor)){
  if(callback)await answerCallback(String(callback.id),'این عملیات فقط در گفت‌وگوی خصوصی با ربات انجام می‌شود.');
  return true;
 }
 const error=async()=>{await send({text:'بررسی دعوت انجام نشد؛ کمی بعد دوباره تلاش کنید.'});return true;};
 if(invite){
  if(ownerIds.includes(actor)){await send({text:'حساب ادمین اصلی نیازی به دعوت دستیار ندارد.'});return true;}
  if(!invitationSecret)return error();
  const hash=await assistantDigest(invitationSecret,'invite:'+invite[1]);
  const otp=assistantOtp();
  const otpHash=await assistantDigest(invitationSecret,'otp:'+hash+':'+actor+':'+otp);
  const {data:bound,error:bindError}=await db.rpc('bind_assistant_invitation',{p_token_hash:hash,p_candidate:Number(actor),p_otp_hash:otpHash});
  if(bindError)return error();
  if(bound?.status==='already_pending'){await send({text:'درخواست شما ثبت شده است؛ کد را از ادمین دعوت‌کننده بگیرید و همین‌جا وارد کنید. بازکردن دوبارهٔ لینک کد جدید نمی‌سازد.'});return true;}
  if(bound?.status!=='pending'){await send({text:'این دعوت معتبر نیست، منقضی شده یا قبلاً استفاده شده است. از ادمین لینک تازه بگیرید.'});return true;}
  // Codes are sent ONLY to the owner who created this invitation; never logged or persisted in plaintext.
  const name=String(message.from?.first_name||'').slice(0,80),username=String(message.from?.username||'').replace(/[^A-Za-z0-9_]/g,'');
  let delivered=false;
  try{const result=await telegram('sendMessage',{chat_id:bound.owner_id,text:'🔐 درخواست دسترسی دستیار\nنام نمایشی: '+name+'\nشناسه: '+actor+(username?'\nنام کاربری: @'+username:'')+'\n\nکد یک‌بارمصرف: '+otp+'\n\nفقط اگر این شخص همان دستیار موردنظر شماست، کد را به او بدهید. نام نمایشی به‌تنهایی ملاک شناسایی نیست.\nاعتبار تا: '+new Intl.DateTimeFormat('fa-IR',{timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(bound.expires_at))+'\nاین کد ورود حساب تلگرام نیست.',reply_markup:{inline_keyboard:[[{text:'رد درخواست و لغو دعوت',callback_data:'assistants:cancel:'+bound.id}]]}});delivered=result.response.ok&&result.result?.ok===true;}catch{}
  if(!delivered){await db.from('telegram_assistant_invitations').update({status:'cancelled'}).eq('id',bound.id).eq('status','pending');await send({text:'ارسال کد به ادمین انجام نشد؛ دسترسی فعال نشده است. از ادمین دعوت تازه بگیرید.'});return true;}
  await send({text:'✅ درخواست ثبت شد. کد تأیید برای ادمین دعوت‌کننده ارسال شده است؛ کد ۶ رقمی را از او بگیرید و همین‌جا بفرستید. هرگز کد ورود تلگرام را ارسال نکنید.'});return true;
 }
 if(code&&!management){
  if(!invitationSecret)return error();
  const {data:pending,error:readError}=await db.from('telegram_assistant_invitations').select('id,token_hash').eq('candidate_id',actor).eq('status','pending').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(readError)return error();
  if(!pending){await send({text:'دعوت فعال و در انتظار تأیید برای این حساب وجود ندارد. از ادمین لینک دعوت تازه بگیرید.'});return true;}
  const hash=await assistantDigest(invitationSecret,'otp:'+pending.token_hash+':'+actor+':'+digits);
  const {data:verified,error:verifyError}=await db.rpc('verify_assistant_invitation',{p_id:pending.id,p_candidate:Number(actor),p_otp_hash:hash});
  if(verifyError)return error();
  if(verified?.status==='verified'){
   await send({text:'✅ کد تأیید شد و دسترسی ادمین دستیار فعال است. اکنون /start را بزنید. تنظیمات اصلی و مدیریت دستیارها در اختیار ادمین اصلی می‌ماند.'});
   try{await telegram('sendMessage',{chat_id:verified.owner_id,text:'✅ دسترسی دستیار برای شناسهٔ '+actor+' با کد یک‌بارمصرف فعال شد.'});}catch{}
  }else await send({text:verified?.status==='wrong'?'کد نادرست است؛ '+verified.remaining+' تلاش باقی مانده است.':verified?.status==='locked'?'تعداد تلاش‌ها تمام شد؛ از ادمین دعوت تازه بگیرید.':'دعوت منقضی یا استفاده شده است؛ از ادمین دعوت تازه بگیرید.'});
  return true;
 }
 if(!ownerIds.includes(actor)){
  if(callback)await answerCallback(String(callback.id),'این بخش فقط برای ادمین اصلی فعال است.');else await send({text:'مدیریت دستیارها فقط برای ادمین اصلی فعال است.'});return true;
 }
 if(callback)await answerCallback(String(callback.id));
 const parts=data.split(':');
 // Legacy direct grants are intentionally disabled, including old inline buttons.
 if(command==='/assistant_add'||parts[1]==='confirm'){
  await send({text:'افزودن مستقیم با شناسه غیرفعال شده است؛ از «دعوت دستیار» و کد یک‌بارمصرف استفاده کنید.'});
 }else if(parts[1]==='add'||parts[1]==='invite'){
  if(!invitationSecret)return error();
  const requestKey='assistant:'+actor+':'+String(callback.id);
  const token=(await assistantDigest(invitationSecret,'link:'+requestKey)).slice(0,32);
  const hash=await assistantDigest(invitationSecret,'invite:'+token);
  const {data:created,error:createError}=await db.rpc('create_assistant_invitation',{p_owner:Number(actor),p_key:requestKey,p_token_hash:hash});
  if(createError)return error();
  if(created?.status!=='open'||Date.parse(created.expires_at)<=Date.now()){await send({text:created?.status==='rate_limited'?'سقف ایجاد دعوت در این ساعت رسیده است؛ بعداً تلاش کنید.':'این دعوت دیگر قابل استفاده نیست؛ از بخش مدیریت، دعوت جدید بسازید.'});return true;}
  const identity=await telegram('getMe',{}),bot=String(identity.result?.result?.username||'');
  if(!identity.response.ok||!identity.result?.ok||!/^\w{5,32}$/.test(bot))return error();
  await send({text:'🔗 دعوت یک‌بارمصرف دستیار\nhttps://t.me/'+bot+'?start=assistant_'+token+'\n\nاین لینک را فقط برای شخص موردنظر بفرستید. اعتبار از زمان ساخت ۱۰ دقیقه است. پس از بازکردن لینک، مشخصات متقاضی و کد برای شما ارسال می‌شود؛ کد را فقط پس از بررسی هویت به همان شخص بدهید.',disable_web_page_preview:true,reply_markup:{inline_keyboard:[[{text:'لغو این دعوت',callback_data:'assistants:cancel:'+created.id}]]}});return true;
 }else if(parts[1]==='cancel'){
  if(!/^[a-f0-9-]{36}$/.test(parts[2]||''))return true;
  const {error:cancelError}=await db.from('telegram_assistant_invitations').update({status:'cancelled'}).eq('id',parts[2]).eq('owner_id',actor).in('status',['open','pending']);
  if(cancelError)return error();await send({text:'دعوت‌های باز یا در انتظارِ انتخاب‌شده لغو شدند. دسترسیِ قبلاً فعال‌شده را از فهرست دستیارها لغو کنید.'});
 }else if(parts[1]==='revoke'||command==='/assistant_remove'){
  const target=assistantId(parts[2]||text.split(/\s+/)[1]);
  if(!target||ownerIds.includes(target)){await send({text:'شناسهٔ دستیار معتبر نیست؛ ادمین اصلی قابل حذف نیست.'});return true;}
  const {error:revokeError}=await db.rpc('revoke_assistant_access',{p_actor:Number(actor),p_target:Number(target)});
  if(revokeError)return error();
  await send({text:'✅ دسترسی دستیار لغو شد: '+target+'\nخبرهای از قبل زمان‌بندی‌شده لغو نمی‌شوند.'});
 }
 const {data:rows,error:listError}=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true).order('created_at',{ascending:true}).limit(50);
 if(listError)return error();
 const keyboard=(rows||[]).map(row=>[{text:'لغو دسترسی '+row.telegram_user_id,callback_data:'assistants:revoke:'+row.telegram_user_id}]);
 keyboard.push([{text:'🔗 دعوت دستیار',callback_data:'assistants:invite'}]);
 await send({text:'👥 مدیریت دستیارها\n'+((rows||[]).length?(rows||[]).map(row=>'• '+row.telegram_user_id).join('\n'):'هنوز دستیار فعالی ثبت نشده است.')+'\n\nبرای افزودن، «دعوت دستیار» را بزنید؛ ورود شناسهٔ عددی لازم نیست.',reply_markup:{inline_keyboard:keyboard}});return true;
}
