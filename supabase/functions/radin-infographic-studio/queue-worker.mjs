import {uploadStudioPreview} from '../_shared/infographic-studio-bot.mjs';
import {blockedNewsSource} from '../_shared/news-source-policy.mjs';
export async function publishQueuedInfographics({db,telegram,limit=3}){
 const claimed=await db.rpc('claim_infographic_queue',{p_limit:limit});if(claimed.error)throw Error('infographic_queue_unavailable');const results=[];
 for(const row of claimed.data||[]){
  const save=async fields=>{const r=await db.from('infographic_publish_queue').update({...fields,updated_at:new Date().toISOString()}).eq('id',row.id).eq('state','sending').eq('attempt_token',row.attempt_token).select('id').maybeSingle();if(r.error||!r.data)throw Error('publication_receipt_uncertain');};
  try{
   const parent=await db.from('news_items').select('source_name,source_url,review_status').eq('id',row.item_id).maybeSingle();
   if(parent.error||!parent.data||parent.data.review_status==='rejected'||blockedNewsSource({title:parent.data.source_name,url:parent.data.source_url,text:row.caption})){await save({state:'failed',last_error:'blocked_source_policy'});results.push({id:row.id,state:'failed'});continue;}
   const split=row.caption.length>1024,caption=split?row.title+'\n\nبرگرفته از محتوای ارسالی؛ ادعاها مستقلاً راستی‌آزمایی نشده‌اند.\nکپشن کامل در پیام پیوسته ارسال می‌شود.\n\n📣 @RadinNews| khabarradin.ir':row.caption;
   const photo=await uploadStudioPreview({db,telegram,job:{item_id:row.item_id,output_url:row.image_url},chatId:row.channel_id,caption});
   if(!photo.ok){const definite=['telegram_rejected','invalid_image_path','image_download_failed','invalid_image'].includes(photo.reason);await save({state:definite?'failed':'unknown',last_error:photo.reason});results.push({id:row.id,state:definite?'failed':'unknown'});continue;}
   await save({photo_message_id:photo.messageId});
   if(split){
    let sent;try{sent=await telegram('sendMessage',{chat_id:row.channel_id,text:row.caption,disable_web_page_preview:true,reply_parameters:{message_id:photo.messageId,allow_sending_without_reply:false}});}catch{await save({state:'unknown',last_error:'caption_delivery_uncertain'});results.push({id:row.id,state:'unknown'});continue;}
    const id=sent.result?.result?.message_id;if(!sent.response?.ok||sent.result?.ok!==true||!Number.isSafeInteger(id)){await save({state:'unknown',last_error:'photo_sent_caption_not_confirmed'});results.push({id:row.id,state:'unknown'});continue;}
    await save({state:'sent',caption_message_id:id,last_error:null});
   }else await save({state:'sent',last_error:null});
   results.push({id:row.id,state:'sent'});
  }catch{try{await save({state:'unknown',last_error:'publication_receipt_uncertain'});}catch{}results.push({id:row.id,state:'unknown'});}
 }
 return results;
}
export async function handleInfographicQueueWorker(req,{db,botToken}){
 const json=(body,status=200)=>Response.json(body,{status});const secret=req.headers.get('x-radin-cron-secret');if(!secret)return json({error:'Unauthorized'},401);
 const auth=await db.rpc('verify_radin_cron_secret',{candidate:secret});if(auth.error||auth.data!==true)return json({error:'Unauthorized'},401);
 let body;try{const raw=await req.text();if(raw.length>1000)return json({error:'request_too_large'},413);body=JSON.parse(raw);}catch{return json({error:'invalid_json'},400);}
 if(body.action!=='publish_queued_infographics'||!botToken)return json({error:'invalid_action'},400);
 const telegram=async(method,body)=>{const multipart=body instanceof FormData,response=await fetch('https://api.telegram.org/bot'+botToken+'/'+method,{method:'POST',headers:multipart?undefined:{'content-type':'application/json'},body:multipart?body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});return {response,result:await response.json().catch(()=>({}))};};
 try{const results=await publishQueuedInfographics({db,telegram,limit:2});return json({ok:results.every(r=>r.state==='sent'),results});}catch{return json({error:'infographic_queue_unavailable'},503);}
}
