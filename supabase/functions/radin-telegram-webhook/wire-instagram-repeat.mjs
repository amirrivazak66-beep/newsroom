export function wireInstagramRepeat(source){
 const pick=source.indexOf("async function handleInstagramBot(");
 if(pick<0)throw Error("instagram_bot_missing");
 let tail=source.slice(pick);
 const one=(a,b)=>{if(tail.split(a).length!==2)throw Error("instagram_repeat_anchor_changed");tail=tail.replace(a,b);};
 const at=" if(command==='/support_errors'||data==='ig:errors'){";
 one(at,` const repeat=data.match(/^ig:again:(yes|no):([a-f0-9-]{36})$/i);
 if(repeat&&cb){
  if(!cb.message?.from?.is_bot||String(cb.message.from.id)!==String(botToken??"").split(":")[0]){await answerCallback(String(cb.id),'درخواست معتبر نیست.');return true;}
  await answerCallback(String(cb.id));
  const result=await db.rpc('decide_instagram_repeat',{p_actor:Number(actor),p_prompt:cb.message.message_id,p_source:repeat[2],p_choice:repeat[1]});
  const r=result.data;
  if(result.error||r?.error){await send('ثبت انتخاب انجام نشد. هیچ تولید یا انتشاری شروع نشد.');return true;}
  if(r?.status==='already_decided'){await send('انتخاب این پیام از قبل ثبت شده است.');return true;}
  // The DB records the first click even if Telegram cannot remove the keyboard.
  try{await telegram('editMessageReplyMarkup',{chat_id:chat.id,message_id:cb.message.message_id,reply_markup:{inline_keyboard:[]}});}catch{}
  if(r?.status==='cancelled'){if(!r.replayed)await send('تولید دوباره لغو شد؛ چیزی تغییر نکرد.');return true;}
  if(r?.status==='draft'&&r.item_id){
   await send(r.poster_id?'پیش‌نویس تازه آماده است؛ ترجمهٔ ذخیره‌شده دوباره خوانده نمی‌شود.':'پیش‌نویس تازه از رسانهٔ قبلی آماده است. هنوز هزینه‌ای برای تولید و انتشار ثبت نشده.',r.poster_id?{reply_markup:{inline_keyboard:[[{text:'ادامه با ترجمهٔ ذخیره‌شده',callback_data:'igp:status:'+r.poster_id}]]}}:{});
   await offerInstagramMode(db,telegram,r.item_id,actor);return true;
  }
  await send('رسانهٔ کاملِ درخواست قبلی هنوز در دسترس نیست. از وضعیت دریافت همان درخواست بررسی کن؛ تولید پولی خودکار شروع نشد.',{reply_markup:{inline_keyboard:[[{text:'وضعیت دریافت قبلی',callback_data:'ig:refresh:'+repeat[2]}]]}});
  return true;
 }
`+at);
 const mark="  await send('لینک ثبت شد. تا دریافت کامل رسانه‌ها";
 one(mark,`  if(job.existing===true){
   await send('این لینک قبلاً ارسال شده. دوباره محتوا تولید شود؟',{reply_markup:{inline_keyboard:[[{text:'بله',callback_data:'ig:again:yes:'+job.id},{text:'خیر',callback_data:'ig:again:no:'+job.id}]]}});
   return true;
  }
`+mark);
 return source.slice(0,pick)+tail;
}