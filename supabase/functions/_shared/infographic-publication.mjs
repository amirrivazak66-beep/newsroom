import {blockedNewsSource,blockedNewsResearch,MAX_NEWS_SOURCE_URL_LENGTH} from "./news-source-policy.mjs";
export function researchPublicationCaption(item,channel,research){
 if(blockedNewsResearch(research))throw new Error("blocked_source_policy");
 const esc=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 if(!Array.isArray(research?.points)||research.points.length<2||research.points.length>3||!Array.isArray(research?.sources))throw new Error('invalid_infographic_research');
 const sources=research.sources.filter(s=>{try{const u=new URL(s.url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.href.length<=MAX_NEWS_SOURCE_URL_LENGTH&&!/^[\d.]+$|:/.test(u.hostname)&&u.hostname.includes('.');}catch{return false;}});
 const points=research.points.map(p=>({text:String(p.text||''),source_urls:p.source_urls}));
 if(points.some(p=>p.text.length<25||p.text.length>170||!/^زمینه\s*[:：]/.test(p.text)||!Array.isArray(p.source_urls)||!p.source_urls.length||p.source_urls.some(url=>!sources.some(s=>s.url===url))))throw new Error('invalid_infographic_research');
 const picked=[...new Set(points.map(p=>p.source_urls[0]))];
 if(new Set(picked.map(url=>new URL(url).hostname.replace(/^www\./,''))).size<2){const other=sources.find(s=>!picked.some(url=>new URL(url).hostname===new URL(s.url).hostname));if(other)picked.push(other.url);}
 if(picked.length<2)throw new Error('invalid_infographic_research');
 const title=String(item.original_title||item.title||'').slice(0,120);
 return '<b>گزارش ارسالی: '+esc(title)+'</b>\n\nاطلاعات زمینه‌ای؛ این بخش تأیید مستقل ادعای کپشن نیست.\n\n'+points.map(p=>esc(p.text)).join('\n\n')+'\n\nمنابع: '+picked.slice(0,4).map(url=>'<a href="'+esc(url)+'">'+esc(new URL(url).hostname.replace(/^www\./,'').slice(0,35))+'</a>').join(' • ')+'\n\n'+(channel.toLowerCase()==='@radinnews'?'📣 @RadinNews| khabarradin.ir':'📣 '+esc(channel));
}
export function infographicPublicationUrl(value,projectUrl){
 const u=new URL(String(value));if(u.protocol!=='https:'||u.origin!==new URL(projectUrl).origin||!/^\/storage\/v1\/object\/public\/radin-graphics\/infographics\/[a-f0-9-]+\.jpg$/.test(u.pathname)||u.search||u.hash||u.username||u.password)throw new Error('invalid_infographic_asset');return u.href;
}
export async function prepareInfographicPublication({db,itemId,imageUrl,projectUrl,actorId,captionBuilder,research=null}){
 const url=infographicPublicationUrl(imageUrl,projectUrl);
 if(!new URL(url).pathname.split("/").at(-1).startsWith(itemId+"-"))throw new Error("infographic_item_asset_mismatch");
 const {data:item,error:readError}=await db.from('news_items').select('id,title,rewritten_title,original_summary,summary,rewritten_text,category,source_name,source_url,source_type,pub_date,telegram_caption_edited,telegram_translation_language,review_status').eq('id',itemId).maybeSingle();
 const {data:settings,error:settingError}=await db.from('bot_settings').select('channel_username').eq('id','main').maybeSingle();
 if(readError||settingError||!item||item.review_status==='rejected'||!/^(@[A-Za-z0-9_]{5,32}|-100[0-9]+)$/.test(settings?.channel_username||''))throw new Error('infographic_publication_not_configured');
 if(blockedNewsSource({url:item.source_url,title:item.source_name}))throw new Error('blocked_source_policy');
 const caption=research?researchPublicationCaption(item,settings.channel_username,research):captionBuilder(item,settings.channel_username);
 if(blockedNewsSource({text:caption}))throw new Error("blocked_source_policy");
 const {data,error}=await db.rpc('register_infographic_publication',{p_item:itemId,p_image:url,p_caption:caption,p_channel:settings.channel_username,p_actor:Number(actorId)});
 if(error||!data?.id)throw new Error('infographic_snapshot_failed');return data;
}
export function infographicReplyCaption(caption,title,channel,messageId){
 const esc=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 if(!/^(@[A-Za-z0-9_]{5,32}|-100[0-9]+)$/.test(channel)||!Number.isSafeInteger(messageId)||messageId<=0)throw new Error('invalid_original_receipt');
 const link=channel.startsWith('@')?'https://t.me/'+channel.slice(1)+'/'+messageId:'https://t.me/c/'+channel.slice(4)+'/'+messageId;
 const heading='<b>📊 اینفوگرافیک تکمیلی</b>\n<a href="'+link+'">خبر اصلی: '+esc(String(title||'مشاهده خبر').slice(0,120))+'</a>\n\n';
 const result=heading+caption;
 const visible=result.replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,'x');
 if(visible.length>1024)throw new Error('reply_caption_too_long');
 return result;
}
export async function publishInfographic({db,telegram,publicationId,projectUrl}){
 const {data:rows,error}=await db.rpc('claim_infographic_publication',{p_id:publicationId});
 if(error)return {status:'failed',message:'ثبت درخواست انتشار انجام نشد؛ دوباره تلاش کنید.'};
 const row=rows?.[0];
 if(!row){const {data:existing}=await db.from('telegram_infographic_publications').select('state,last_error').eq('id',publicationId).maybeSingle();return {status:existing?.last_error==='blocked_source_policy'?'blocked':existing?.state||'missing',message:existing?.last_error==='blocked_source_policy'?'این خروجی از منبع ممنوع استفاده کرده است؛ اینفوگرافیک را با منابع مجاز دوباره بسازید.':existing?.state==='sent'?'این اینفوگرافیک قبلاً در کانال منتشر شده است.':existing?'ارسال در حال انجام است یا نتیجهٔ آن نامشخص است؛ پیش از تلاش دوباره کانال را بررسی کنید.':'این فایل برای انتشار ثبت نشده است.'};}
 const save=fields=>db.from('telegram_infographic_publications').update({...fields,updated_at:new Date().toISOString()}).eq('id',row.id).eq('state','sending').eq('attempt_token',row.attempt_token);
 if(blockedNewsSource({text:row.caption})){await save({state:'failed',last_error:'blocked_source_policy'});return {status:'blocked',message:'انتشار انجام نشد؛ این خروجی از منبع ممنوع استفاده کرده است. اینفوگرافیک را دوباره بسازید.'};}
 const {data:item,error:reviewError}=await db.from('news_items').select('review_status,source_name,source_url,published,title,rewritten_title').eq('id',row.item_id).maybeSingle();
 if(reviewError||!item||item.review_status==='rejected'){await save({state:'failed',last_error:'story_unavailable'});return {status:'failed',message:'خبر رد شده یا امکان بررسی وضعیت آن وجود ندارد؛ انتشار انجام نشد.'};}
 if(blockedNewsSource({url:item.source_url,title:item.source_name})){await save({state:'failed',last_error:'blocked_source_policy'});return {status:'blocked',message:'انتشار انجام نشد؛ منبع اصلی این خبر در فهرست ممنوع است.'};}
 const {data:receipts,error:receiptError}=await db.from('publication_attempts').select('destination,telegram_message_id,finished_at').eq('item_id',row.item_id).eq('state','sent').order('finished_at',{ascending:false}).limit(50);
 const parent=!receiptError&&item.published&&receipts?.find(r=>String(r.destination||'').trim().toLowerCase()===String(row.channel_id).trim().toLowerCase()&&Number.isSafeInteger(Number(r.telegram_message_id))&&Number(r.telegram_message_id)>0);
 if(!parent){await save({state:'failed',last_error:'original_news_not_published'});return {status:'failed',message:'ابتدا خبر اصلی را در همین کانال منتشر کنید؛ سپس انتشار اینفوگرافیک را بزنید تا به همان خبر ریپلای شود.'};}
 const parentId=Number(parent.telegram_message_id);
 let caption;
 try{infographicPublicationUrl(row.image_url,projectUrl);caption=infographicReplyCaption(row.caption,item.rewritten_title||item.title,row.channel_id,parentId);}
 catch{await save({state:'failed',last_error:'invalid_reply_caption_or_asset'});return {status:'failed',message:'کپشن تکمیلی یا فایل معتبر نیست؛ اینفوگرافیک را دوباره آماده کنید. متن به‌صورت ناقص ارسال نشد.'};}
 let sent;
 try{sent=await telegram('sendPhoto',{chat_id:row.channel_id,photo:row.image_url,caption,parse_mode:'HTML',reply_parameters:{message_id:parentId,allow_sending_without_reply:false}});} 
 catch{await save({state:'unknown',last_error:'transport_or_validation_error'});return {status:'unknown',message:'نتیجهٔ ارسال مشخص نشد. برای جلوگیری از تکرار، ابتدا کانال را بررسی کنید.'};}
 const messageId=sent.result?.result?.message_id;
 if(sent.response.ok&&sent.result?.ok===true&&messageId){
  const saved=await save({state:'sent',telegram_message_id:messageId,caption});
  if(saved.error)return {status:'unknown',message:'تلگرام ارسال را تأیید کرد، اما ثبت رسید کامل نشد؛ دوباره انتشار نزنید و کانال را بررسی کنید.'};
  return {status:'sent',message:'✅ اینفوگرافیک در پاسخ به خبر اصلی، همراه کپشن در '+row.channel_id+' منتشر شد.'};
 }
 const definite=sent.result?.ok===false&&sent.response.status>=400&&sent.response.status<500;
 await save({state:definite?'failed':'unknown',last_error:definite?'telegram_rejected':'telegram_result_unknown'});
 return {status:definite?'failed':'unknown',message:definite?'تلگرام ارسال را رد کرد؛ وجود پیام خبر اصلی و دسترسی ربات به کانال را بررسی کنید. اینفوگرافیک جداگانه ارسال نشد.':'نتیجهٔ ارسال نامشخص است؛ ابتدا کانال را بررسی کنید.'};
}
