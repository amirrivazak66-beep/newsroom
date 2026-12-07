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
   waitUntil(call({actor:Number(actor),action:'ai_art_run',id,token:parts[3]}).then(r=>r?.delivered?(r.story_ready===false?send('پوستر تحویل شد. نسخهٔ استوری آماده نشد؛ برای خود پوستر دوباره هزینه نکنید.'):undefined):send('طراحی کامل نشد. تلاش پولی خودکار تکرار نمی‌شود. کد: '+(r?.error??'image_outcome_unknown_do_not_retry'))).catch(()=>send('وضعیت ساخت نامشخص است؛ دوباره هزینه را تأیید نکنید تا نتیجه بررسی شود.')));
   return true;
  }
`+anchor);
 return s;
}
