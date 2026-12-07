import {videoPersianMarkup} from './video-persian-bot.mjs';
import {prepareInstagramVideo} from './instagram-audio.mjs';
import {instagramUrl,instagramCdnUrl,cleanInstagramCaption} from './instagram-media.mjs';
import {apifyInstagramStart,apifyInstagramPoll} from './instagram-provider.mjs';
import {publicSourceFetch,limitedBody} from './public-fetch.ts';
import {blockedNewsSource} from './news-source-policy.mjs';
const igUuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(v));
const igRefresh=id=>({inline_keyboard:[[{text:'🔄 وضعیت دریافت اینستاگرام',callback_data:'ig:refresh:'+id}]]});
const igMode=id=>({inline_keyboard:[[{text:'📤 اصل رسانه و کپشن — بدون تغییر گرافیکی',callback_data:'igp:direct:'+id}],[{text:'🏷 واترمارک با تأیید جانمایی',callback_data:'igp:watermark:'+id}],[{text:'🎨 بازتولید پوستر از تصویر و کپشن',callback_data:'igp:design:'+id}]]});
export async function instagramSignedImage(db,item){
 if(!item.instagram_import_id)return null;
 const {data:job,error}=await db.from('instagram_import_jobs').select('id,actor_id,media').eq('id',item.instagram_import_id).eq('item_id',item.id).maybeSingle();
 if(error||!job)throw Error('instagram_source_unavailable');
 const m=job.media?.[Number(item.instagram_selected_index||0)],path=m?.type==='photo'?m.storage_path:m?.thumbnail_path;
 if(!path||!String(path).startsWith('ig/'+job.actor_id+'/'+job.id+'/'))throw Error('instagram_poster_image_required');
 const signed=await db.storage.from('instagram-imports').createSignedUrl(path,3600);if(signed.error||!signed.data?.signedUrl)throw Error('instagram_source_unavailable');return signed.data.signedUrl;
}
export async function offerInstagramMode(db,telegram,itemId,chatId){
 const {data:item,error}=await db.from('news_items').select('id,title,telegram_chat_id,published,review_status,instagram_media').eq('id',itemId).eq('telegram_chat_id',chatId).maybeSingle();
 if(error||!item||item.published||item.review_status==='rejected'){await telegram('sendMessage',{chat_id:chatId,text:'این خبر دیگر قابل آماده‌سازی نیست، قبلاً منتشر شده یا خواندن آن انجام نشد.'});return false;}
 const hasImage=item.instagram_media.some(m=>m.type==='photo'||m.thumbnail_path);
 await telegram('sendMessage',{chat_id:chatId,text:'📥 دریافت اینستاگرام کامل شد\n'+item.title+'\nتعداد رسانه: '+item.instagram_media.length+'\nروش ادامه را انتخاب کنید. تا انتخاب شما تولید یا انتشار انجام نمی‌شود.'+(!hasImage?'\nاین ویدیو عکسِ کاور ندارد؛ اصل ویدیو و مسیر زیرنویس در دسترس‌اند.':''),reply_markup:{inline_keyboard:[...igMode(itemId).inline_keyboard.filter(row=>hasImage||!row.some(button=>button.callback_data?.startsWith('igp:design:'))),...(item.instagram_media.some(m=>m.type==='video')?[[videoPersianMarkup(itemId)]]:[])]}});
}
function instagramImportAdvice(code){
 if(code==='instagram_content_unavailable')return 'این پست از لینک در دسترس ربات نیست. اگر اجازهٔ استفاده دارید، خودِ عکس یا ویدیو را همراه کپشن به ربات بفرستید.';
 if(code==='instagram_media_link_unavailable')return 'لینک مستقیم رسانه از کار افتاده یا منقضی شده. به‌جای درخواست پولیِ دوباره، فایل اصلی و کپشن را به ربات بفرستید.';
 if(code==='instagram_media_download_busy')return 'سرور رسانه موقتاً پاسخ نداده است. فایل اصلی و کپشن را می‌توانید مستقیم بفرستید.';
 if(code==='instagram_album_bytes_limit'||code==='instagram_media_size_limit')return 'حجم پست برای دریافت فعلی زیاد است. نسخهٔ سبک‌تر فایل و کپشن را مستقیم بفرستید.';
 if(code==='instagram_media_format_invalid'||code==='instagram_media_type_mismatch')return 'فرمت رسانه قابل خواندن نیست. نسخهٔ MP4، JPEG یا PNG و کپشن را مستقیم بفرستید.';
 if(code==='instagram_materialize_failed')return 'رسانه دریافت شد، اما ثبت پیش‌نویس کامل نشد. برای جلوگیری از هزینهٔ تکراری، دریافت تازه آغاز نمی‌شود.';
 if(code==='instagram_private_preview_uncertain')return 'نتیجهٔ تحویل خصوصی نامشخص است. ربات برای جلوگیری از ارسال دوباره، همان فایل را خودکار نمی‌فرستد.';
 return 'دریافت کامل نشد.';
}
function instagramMediaStatus(status,redirected){
 if(redirected)return 'instagram_media_download_failed';
 if(status===404||status===410||status===401||status===403)return 'instagram_media_link_unavailable';
 if(status===429||status>=500)return 'instagram_media_download_busy';
 if(status<200||status>=300)return 'instagram_media_download_failed';
 return null;
}
async function igStoreMedia(db,job,media,index,telegram,botToken,remaining){
 const download=async(url,limit)=>{const checked=instagramCdnUrl(url);const response=await publicSourceFetch(checked,{redirect:'error',signal:AbortSignal.timeout(20000)});
  const statusError=instagramMediaStatus(response.status,response.redirected);if(statusError)throw Error(statusError);
  const bytes=await limitedBody(response,limit).catch(e=>{if(/large|limit/i.test(String(e?.message||'')))throw Error('instagram_media_size_limit');throw e;});
  let mime,ext;if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';ext='jpg';}else if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)){mime='image/png';ext='png';}else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'){mime='image/webp';ext='webp';}else if(String.fromCharCode(...bytes.slice(4,8))==='ftyp'){mime='video/mp4';ext='mp4';}else throw Error('instagram_media_format_invalid');
  return {bytes,mime,ext};};
 const file=await download(media.url,Math.min(remaining,media.type==='video'?40*1024*1024:8*1024*1024));
 if((media.type==='video')!==(file.mime==='video/mp4'))throw Error('instagram_media_type_mismatch');
 let audioInfo=null;if(media.type==='video'){audioInfo=await prepareInstagramVideo(db,job,media,index,file.bytes);file.bytes=audioInfo.bytes;}
 const storagePath='ig/'+job.actor_id+'/'+job.id+'/'+index+'.'+file.ext;
 const saved=await db.storage.from('instagram-imports').upload(storagePath,file.bytes,{contentType:file.mime,upsert:true});if(saved.error)throw Error('instagram_media_storage_failed');
 let thumb=null,thumbBytes=0;
 if(media.type==='video'&&media.thumbnail&&remaining>file.bytes.length+100){
  try{
   const image=await download(media.thumbnail,Math.min(5*1024*1024,remaining-file.bytes.length));
   if(image.mime!=='video/mp4'){
    const path='ig/'+job.actor_id+'/'+job.id+'/'+index+'-thumb.'+image.ext;
    const r=await db.storage.from('instagram-imports').upload(path,image.bytes,{contentType:image.mime,upsert:true});
    if(!r.error){thumb=path;thumbBytes=image.bytes.length;}
   }
  }catch{ /* an unavailable optional cover cannot discard a valid video */ }
 }
 const form=new FormData();form.append('chat_id',String(job.actor_id));form.append('caption','اسلاید '+(index+1)+' از '+job.post.media.length+' — پیش‌نمایش خصوصی؛ منتشر نشده');form.append(media.type,new Blob([file.bytes],{type:file.mime}),index+'.'+file.ext);
 let response,result;
 try{response=await fetch('https://api.telegram.org/bot'+botToken+'/'+(media.type==='video'?'sendVideo':'sendPhoto'),{method:'POST',body:form,signal:AbortSignal.timeout(20000)});result=await response.json();}catch{throw Error('instagram_private_preview_uncertain');}
 const fileId=media.type==='video'?result.result?.video?.file_id:result.result?.photo?.at(-1)?.file_id;
 if(!response.ok||result?.ok!==true||!fileId)throw Error(response.status>=400&&response.status<500&&result?.ok===false?'instagram_private_preview_failed':'instagram_private_preview_uncertain');

 return {index,type:media.type,file_id:fileId,storage_path:storagePath,thumbnail_path:thumb,bytes:file.bytes.length+thumbBytes,...(audioInfo?{audio_status:audioInfo.audio_status}:{})};
}
export async function processInstagramImport({db,jobId,telegram,botToken,providerKey}){
 const deadline=Date.now()+110000;
 const send=(chat,text,markup)=>telegram('sendMessage',{chat_id:chat,text,...(markup?{reply_markup:markup}:{})});let job;
 try{
  const {data:settings,error:configError}=await db.from('instagram_import_settings').select('*').eq('id',true).single();if(configError||!settings?.enabled||!providerKey)return;
  const read=await db.from('instagram_import_jobs').select('*').eq('id',jobId).maybeSingle();job=read.data;if(read.error||!job||!['queued','submitted','ready'].includes(job.state))return;
  if(job.state==='queued'){
   const claimed=await db.from('instagram_import_jobs').update({state:'submitting',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','queued').select('id').maybeSingle();if(claimed.error||!claimed.data)return;
   const runId=await apifyInstagramStart(job.source_url,providerKey,Number(settings.max_charge_usd));
   const saved=await db.from('instagram_import_jobs').update({state:'submitted',run_id:runId}).eq('id',job.id).eq('state','submitting');if(saved.error)throw Error('instagram_run_receipt_uncertain');job={...job,state:'submitted',run_id:runId};
  }
  if(job.state==='submitted'&&!job.post){
   const polled=await apifyInstagramPoll(job.run_id,job.source_url,providerKey);
   if(polled.state==='pending')return; // The gated scheduler polls the same run; it never submits a new paid request.
   if(polled.state==='failed'){await db.from('instagram_import_jobs').update({provider_cost_usd:polled.cost}).eq('id',job.id);throw Error('instagram_provider_run_failed');}
   const saved=await db.from('instagram_import_jobs').update({post:polled.post,provider_cost_usd:polled.cost}).eq('id',job.id).eq('state','submitted');if(saved.error)throw Error('instagram_post_save_failed');job.post=polled.post;
  }
  if(job.state==='submitted'){
   const claimed=await db.from('instagram_import_jobs').update({state:'processing',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','submitted').select('id').maybeSingle();if(claimed.error||!claimed.data)return;
   const media=job.media||[];let total=media.reduce((s,m)=>s+Number(m.bytes||0),0);const until=deadline-60000;
   for(let i=media.length;i<job.post.media.length;i++){
    if(Date.now()>until){await db.from('instagram_import_jobs').update({state:'submitted',media}).eq('id',job.id).eq('state','processing');await send(job.actor_id,'بخشی از رسانه‌ها دریافت شد؛ برای ادامهٔ همان دریافت «وضعیت» را بزنید.',igRefresh(job.id));return;}
    const stored=await igStoreMedia(db,job,job.post.media[i],i,telegram,botToken,80*1024*1024-total);total+=stored.bytes;if(total>80*1024*1024)throw Error('instagram_album_bytes_limit');media.push(stored);
    const saved=await db.from('instagram_import_jobs').update({media}).eq('id',job.id).eq('state','processing');if(saved.error)throw Error('instagram_media_progress_uncertain');
   }
   const caption=cleanInstagramCaption(job.manual_caption||job.post.caption);
   const state=caption.length>=12?'ready':'awaiting_caption';const saved=await db.from('instagram_import_jobs').update({state,media}).eq('id',job.id).eq('state','processing');if(saved.error)throw Error('instagram_manifest_save_failed');job={...job,state,media};
   if(state==='awaiting_caption'){const prompt=await send(job.actor_id,'این محتوا کپشن کافی ندارد. متن خبر را در پاسخ به همین پیام بفرستید؛ متن یا ادعای تازه‌ای خودکار ساخته نمی‌شود.',{force_reply:true,selective:true});if(prompt.result?.ok)await db.from('instagram_import_jobs').update({caption_prompt_message_id:prompt.result.result.message_id}).eq('id',job.id);return;}
  }
  if(job.state==='ready'){
   const text=cleanInstagramCaption(job.manual_caption||job.post.caption);if(blockedNewsSource({title:job.post.username,text}))throw Error('blocked_source_policy');
   const first=job.media.find(m=>m.type==='photo'||m.thumbnail_path);let coverUrl=null;
   if(first){const signed=await db.storage.from('instagram-imports').createSignedUrl(first.thumbnail_path||first.storage_path,3600);if(signed.error||!signed.data?.signedUrl)throw Error('instagram_source_unavailable');coverUrl=signed.data.signedUrl;}
   const title=text.split(/\n/)[0].slice(0,160);const {data:itemId,error}=await db.rpc('materialize_instagram_import',{p_job:job.id,p_title:title,p_body:text,p_image:coverUrl});if(error||!itemId)throw Error('instagram_materialize_failed');await offerInstagramMode(db,telegram,itemId,job.actor_id);
  }
 }catch(e){if(!job)return;const code=String(e?.message||'instagram_import_failed');const uncertain=job.state==='queued'&&!/provider_rejected|not_configured/.test(code)||/uncertain/.test(code);await db.from('instagram_import_jobs').update({state:uncertain?'unknown':'failed',error_code:/^[a-z_]+$/.test(code)?code:'instagram_import_failed'}).eq('id',job.id).neq('state','complete');await send(job.actor_id,code.startsWith('instagram_audio_')?'دریافت صدا کامل نشد؛ برای جلوگیری از تحویل ویدیوی بی‌صدا، پردازش متوقف شد. خبر منتشر نشده است.':code==='blocked_source_policy'?'این محتوا به منبع ممنوع منتسب است و وارد صف نشد.':instagramImportAdvice(code)+' خبر منتشر نشده و دریافت پولی خودکار تکرار نمی‌شود.',igRefresh(job.id));}
}
