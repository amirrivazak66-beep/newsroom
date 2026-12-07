export function wirePrivateImagePilotWebhook(original){
 let s=original;
 const one=(a,b)=>{if(s.split(a).length!==2)throw Error("webhook_anchor_changed");s=s.replace(a,b);};
 one("handleInstagramProduction({db,telegram,answerCallback,update,staffIds:adminIds,botToken", "handleInstagramProduction({db,telegram,answerCallback,update,staffIds:adminIds,ownerIds,botToken");
 one("async function handleInstagramProduction({db,telegram,answerCallback,update,staffIds,botToken", "async function handleInstagramProduction({db,telegram,answerCallback,update,staffIds,ownerIds=[],botToken");
 const report=" const report=async job=>{";
 one(report,` const imagePilotOwner=ownerIds.map(String).includes(actor);
 const canOfferImage=job=>imagePilotOwner&&job?.state==='review'&&job.output_count===1&&job.input_snapshot?.media?.length===1&&job.input_snapshot.media[0]?.type==='photo'&&!!job.copy?.persian_localization?.slideText?.[0];
 const imageRow=job=>canOfferImage(job)?[[{text:'🎨 طراحی تصویری با قواعد ثابت',callback_data:'igp:ai_quote:'+job.id}]]:[];
`+report);
 one("await send(preview+focused+'\\nخبر منتشر نشده است.',[status,back]);return;", "await send(preview+focused+'\\nخبر منتشر نشده است.',[...imageRow(job),status,back]);return;");
 one("callback_data:'igp:render:'+job.id}],back]);return;", "callback_data:'igp:render:'+job.id}],...imageRow(job),back]);return;");
 const anchor="  if(action==='status'){await report((await rpc('status',id)).job);return true;}";
 one(anchor,`  if(action==='ai_quote'||action==='ai_go'){
   if(!imagePilotOwner){await send('این آزمون تصویری فقط در گفت‌وگوی خصوصی مدیر فعال است.');return true;}
   if(action==='ai_quote'){
    const r=await call({actor:Number(actor),action:'ai_art_quote',id});
    if(r?.resume){await send('تصویر از قبل ساخته شده است. می‌توانید تحویل همین فایل را بدون هزینه ادامه دهید.',[[{text:'ادامهٔ تحویل بدون هزینه',callback_data:'igp:ai_go:'+id+':'+r.resume.token}]]);return true;}
    if(!r?.quote){await send('استعلام طراحی آماده نشد: '+(r?.error??'image_quote_unavailable')+'. هیچ ساخت پولی شروع نشده است.');return true;}
    const amount=n=>new Intl.NumberFormat('fa-IR').format(n);
    await send('برآورد یک طرح: '+amount(r.quote.estimatedToman)+' تومان. رزرو داخلی این درخواست: '+amount(r.quote.authorizedToman)+' تومان؛ هزینهٔ نهایی بر اساس مصرف سرویس است. قواعد ثابت روی تصویر مرجع اعمال می‌شوند. خروجی پیش‌نمایش خصوصی است و خبر منتشر نمی‌شود.',[[{text:'✅ تأیید هزینه و ساخت یک طرح',callback_data:'igp:ai_go:'+id+':'+r.quote.token}],[{text:'برگشت',callback_data:'igp:status:'+id}]]);return true;
   }
   if(!/^[a-f0-9]{12}$/u.test(parts[3]??'')){await send('استعلام معتبر نیست؛ دوباره هزینه را ببینید.');return true;}
   await send('درخواست طراحی تصویری ثبت شد. در صورت آماده‌شدن، فایل در همین گفت‌وگو می‌رسد؛ انتشار جداست.');
   waitUntil(call({actor:Number(actor),action:'ai_art_run',id,token:parts[3]}).then(r=>r?.delivered?(r.story_ready===false?send('پوستر تحویل شد. نسخهٔ استوری آماده نشد؛ برای خود پوستر دوباره هزینه نکنید.'):undefined):send('تحویل کامل نشد. ساخت پولی تکرار نمی‌شود. کد: '+(r?.error??'image_outcome_unknown_do_not_retry'),[[{text:'بررسی ادامهٔ تحویل',callback_data:'igp:ai_quote:'+id}]])).catch(()=>send('وضعیت ساخت نامشخص است؛ دوباره هزینه را تأیید نکنید تا نتیجه بررسی شود.')));
   return true;
  }
`+anchor);

 return wireRevisionWebhook(s);
}

export function wireRevisionWebhook(source){
 let s=source;
 const one=(a,b)=>{if(s.split(a).length!==2)throw Error("webhook_anchor_changed");s=s.replace(a,b);};
 one("async function handleInstagramProduction({db,telegram,answerCallback,update,staffIds,ownerIds=[],botToken,waitUntil,deliverPreview,request}){\n","async function handleInstagramProduction({db,telegram,answerCallback,update,staffIds,ownerIds=[],botToken,waitUntil,deliverPreview,request}){\n const msg=update.message, reply=msg?.reply_to_message;\n const editJob=reply?.from?.is_bot&&String(reply.from.id)===String(botToken??\"\").split(\":\")[0]?\n   String(reply.text??\"\").match(/^درخواست بازطراحی رادین\\n([a-f0-9-]{36})\\n/u)?.[1]:null;\n if(editJob&&msg.chat?.type===\"private\"&&String(msg.chat.id)===String(msg.from?.id)&&ownerIds.map(String).includes(String(msg.from?.id))){\n  const direction=String(msg.text??\"\").trim(), actor=Number(msg.from.id), chat_id=msg.chat.id;\n  if(!direction||direction.length>800){await telegram(\"sendMessage\",{chat_id,text:\"برای بازطراحی، یک توضیح متنی حداکثر ۸۰۰ کاراکتر در پاسخ به همان پیام بفرست.\"});return true;}\n  const sendReq=request|| (async body=>{const r=await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/radin-instagram-production',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'x-radin-telegram-secret':Deno.env.get('TELEGRAM_WEBHOOK_SECRET')},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});return r.json();});\n  const result=await sendReq({actor,id:editJob,action:\"ai_art_revise_quote\",event:msg.message_id,direction}).catch(()=>null);\n  if(!result?.quote||!result.id){await telegram(\"sendMessage\",{chat_id,text:\"استعلام بازطراحی آماده نشد؛ هیچ هزینه‌ای کسر نشده است. \"+(result?.error??\"\")});return true;}\n  const amount=n=>new Intl.NumberFormat(\"fa-IR\").format(n);\n  await telegram(\"sendMessage\",{chat_id,text:\"دستور بازطراحی ثبت شد. برآورد: \"+amount(result.quote.estimatedToman)+\" تومان؛ رزرو داخلی: \"+amount(result.quote.authorizedToman)+\" تومان. تا تأیید شما طراحی جدید شروع نمی‌شود و خبر منتشر نمی‌شود.\",reply_markup:{inline_keyboard:[[{text:\"تأیید هزینه و بازطراحی\",callback_data:\"igp:ai_go:\"+result.id+\":\"+result.quote.token}]]}});\n  return true;\n }\n");
 one("  if(action==='ai_quote'||action==='ai_go'){","  if(action==='ai_edit'){\n   if(!imagePilotOwner)throw Error('owner_required');\n   const found=(await rpc('status',id)).job;\n   if(found?.state!=='ready'){await send('بازطراحی فقط از پیش‌نمایش آماده و قبل از انتخاب برای انتشار ممکن است.');return true;}\n   await telegram('sendMessage',{chat_id:chat.id,text:'درخواست بازطراحی رادین\\n'+id+'\\nدر پاسخ بنویس کدام بخش گرافیک یا کدام عبارت داخل تصویر عوض شود. تا استعلام و تأیید، هزینه‌ای ندارد.',reply_markup:{force_reply:true,input_field_placeholder:'تغییر مورد نظر در تصویر و نوشته'}});\n   return true;\n  }\n  if(action==='ai_quote'||action==='ai_go'){");
 return s;
}
